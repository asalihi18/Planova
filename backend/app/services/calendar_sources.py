"""Fachlogik für importierte Kalender: anlegen, abgleichen, Kurse zuordnen."""
import re
import time
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.errors import InvalidReferenceError, NotFoundError
from app.models import CalendarSource, Course, Event
from app.repositories.calendar_sources import CalendarSourceRepository
from app.schemas.calendar_sources import SourceCreate, SourceOut, SourceUpdate, TitleCourse, TitleOut
from app.services.ics import IcsCalendar, IcsError, IcsEvent, parse_ics
from app.services.ics_fetch import clean_url
from app.services.tasks import DEFAULT_TZ

MAX_SOURCES = 10
MAX_TITLES = 200
FRESH = timedelta(hours=3)            # so lange gilt ein gelungener Abgleich als aktuell
RETRY = timedelta(minutes=30)         # nach einem Fehler früher wieder versuchen
REFRESH_SECONDS = 40                  # Zeit für alle Kalender zusammen, der Rest folgt beim nächsten Mal

FIELDS = ("title", "description", "location", "starts_at", "ends_at", "all_day")


class CalendarSourceService:
    def __init__(self, repo: CalendarSourceRepository, now: datetime, fetch: Callable[[str], str]):
        self.repo = repo
        self.now = now
        self.fetch = fetch

    # ---------- Lesen ----------

    def list(self) -> list[SourceOut]:
        counts = self.repo.upcoming(self.now)
        return [self._out(s, counts.get(s.id, 0)) for s in self.repo.all()]

    def _one(self, source: CalendarSource) -> SourceOut:
        return self._out(source, self.repo.upcoming(self.now).get(source.id, 0))

    def _out(self, s: CalendarSource, upcoming: int) -> SourceOut:
        return SourceOut(
            id=s.id, name=s.name, kind="link" if s.url else "file", host=urlsplit(s.url).hostname if s.url else None,
            color=s.color, category=s.category, enabled=s.enabled, last_synced_at=s.last_synced_at,
            last_error=s.last_error, due=self._due(s), upcoming=upcoming,
        )

    def _due(self, s: CalendarSource) -> bool:
        if s.url is None or not s.enabled:
            return False
        return s.checked_at is None or s.checked_at <= self.now - (RETRY if s.last_error else FRESH)

    def _get(self, source_id: uuid.UUID) -> CalendarSource:
        source = self.repo.get(source_id)
        if source is None:
            raise NotFoundError("Kalender")
        return source

    # ---------- Anlegen, ändern, löschen ----------

    def create(self, data: SourceCreate) -> SourceOut:
        sources = self.repo.all()
        if len(sources) >= MAX_SOURCES:
            raise InvalidReferenceError("_", f"Höchstens {MAX_SOURCES} Kalender")
        url = None
        if data.url is not None:
            url = self._clean(data.url)
            if any(s.url == url for s in sources):
                raise InvalidReferenceError("url", "Diesen Kalender hast du schon")
        calendar = self._load(url) if url else self._parse(data.ics, "ics")
        source = CalendarSource(
            name=data.name or calendar.name or (urlsplit(url).hostname[:80] if url else "Importierter Kalender"),
            url=url, color=data.color, category=data.category, enabled=True, title_settings={},
        )
        self.repo.add(source)
        self.repo.flush()
        self._apply(source, calendar)
        self.repo.commit()
        return self._one(source)

    def update(self, source_id: uuid.UUID, data: SourceUpdate) -> SourceOut:
        changes = data.model_dump(exclude_unset=True)
        source = self._get(source_id)
        calendar = None
        if "url" in changes:
            if source.url is None:
                raise InvalidReferenceError("url", "Dieser Kalender kommt aus einer Datei")
            changes["url"] = self._clean(changes["url"])
            if any(s.url == changes["url"] and s.id != source_id for s in self.repo.all()):
                raise InvalidReferenceError("url", "Diesen Kalender hast du schon")
            calendar = self._load(changes["url"])
        source = self._lock(source_id)
        if "category" in changes and changes["category"] != source.category:
            for event in self.repo.events(source_id):
                event.category = changes["category"]
        for field, value in changes.items():
            setattr(source, field, value)
        if calendar is not None:
            self._apply(source, calendar)
        self.repo.commit()
        return self._one(source)

    def delete(self, source_id: uuid.UUID) -> None:
        self.repo.delete(self._get(source_id))           # die Termine löscht die Datenbank mit
        self.repo.commit()

    # ---------- Abgleichen ----------

    def sync(self, source_id: uuid.UUID, ics: str | None = None) -> SourceOut:
        source = self._get(source_id)
        if source.url is None:
            if ics is None:
                raise InvalidReferenceError("ics", "Bitte die neue Datei auswählen")
            calendar = self._parse(ics, "ics")
            source = self._lock(source_id)
            self._apply(source, calendar)
            self.repo.commit()
        else:
            source = self._sync_link(source)
        return self._one(source)

    def refresh(self) -> int:
        """Gleicht alle Links ab, deren letzter Versuch länger her ist."""
        started, synced = time.monotonic(), 0
        for source in self.repo.all():
            if time.monotonic() - started > REFRESH_SECONDS:
                break
            if self._due(source):
                try:
                    synced += self._sync_link(source).last_error is None
                except NotFoundError:                    # gerade auf einem anderen Gerät gelöscht
                    continue
        return synced

    def _sync_link(self, source: CalendarSource) -> CalendarSource:
        url, source_id = source.url, source.id
        calendar, error = None, None
        try:
            calendar = self._read(url)
        except IcsError as exc:
            error = str(exc)
        source = self._lock(source_id)
        if source.url == url:                            # sonst gilt schon ein neuer Link
            if calendar is not None:
                self._apply(source, calendar)
            else:
                source.checked_at, source.last_error = self.now, error
        self.repo.commit()
        return source

    def _lock(self, source_id: uuid.UUID) -> CalendarSource:
        source = self.repo.lock(source_id)
        if source is None:
            raise NotFoundError("Kalender")
        return source

    def _apply(self, source: CalendarSource, calendar: IcsCalendar) -> None:
        """Bringt die gespeicherten Termine auf den Stand des Kalenders."""
        old = {e.external_uid: e for e in self.repo.events(source.id)}
        new = {e.uid: e for e in calendar.events}
        pairs = [(old.pop(uid), new.pop(uid)) for uid in list(new) if uid in old]
        # Manche Server vergeben bei jedem Abruf neue UIDs: dann über Titel und Beginn wiederfinden,
        # damit Verknüpfungen mit Notizen erhalten bleiben
        by_content = {(e.title, e.starts_at): uid for uid, e in old.items()}
        for uid, item in list(new.items()):
            match = by_content.pop((item.title, item.starts_at), None)
            if match is not None:
                pairs.append((old.pop(match), new.pop(uid)))

        # Viele Unis liefern nur das laufende Semester. Was davor liegt, bleibt als Rückblick stehen.
        covered_from = min([self.now, *(e.starts_at for e in calendar.events)])
        for event in old.values():
            if event.starts_at >= covered_from:
                self.repo.delete(event)
        self.repo.flush()                                # erst löschen, dann einfügen

        courses = {str(c.id): c.id for c in self.repo.courses()}
        for event, item in pairs:
            retitled = event.title != item.title
            if event.external_uid != item.uid:
                event.external_uid = item.uid
            for field in FIELDS:
                if getattr(event, field) != getattr(item, field):
                    setattr(event, field, getattr(item, field))
            if retitled and item.title in source.title_settings:
                self._personalize(event, source, courses)
        for item in new.values():
            event = self._new_event(source, item)
            self._personalize(event, source, courses)
            self.repo.add(event)
        source.last_synced_at = source.checked_at = self.now
        source.last_error = None

    @staticmethod
    def _new_event(source: CalendarSource, item: IcsEvent) -> Event:
        return Event(
            source_id=source.id, external_uid=item.uid, category=source.category,
            **{field: getattr(item, field) for field in FIELDS},
        )

    @staticmethod
    def _personalize(event: Event, source: CalendarSource, courses: dict[str, uuid.UUID]) -> None:
        own = source.title_settings.get(event.title, {})
        event.course_id = courses.get(own.get("course_id"))          # gelöschte Kurse fallen weg
        event.remind_minutes_before = own.get("remind_minutes_before")

    # ---------- Laden ----------

    @staticmethod
    def _clean(url: str) -> str:
        try:
            return clean_url(url)
        except IcsError as exc:
            raise InvalidReferenceError("url", str(exc)) from None

    def _load(self, url: str) -> IcsCalendar:
        try:
            return self._read(url)
        except IcsError as exc:
            raise InvalidReferenceError("url", str(exc)) from None

    def _read(self, url: str) -> IcsCalendar:
        zone = self._zone()
        self.repo.commit()                               # gibt die Datenbank frei, solange wir warten
        return parse_ics(self.fetch(url), zone, self.now)

    def _parse(self, ics: str, field: str) -> IcsCalendar:
        try:
            return parse_ics(ics, self._zone(), self.now)
        except IcsError as exc:
            raise InvalidReferenceError(field, str(exc)) from None

    def _zone(self) -> ZoneInfo:
        try:
            return ZoneInfo(self.repo.timezone() or DEFAULT_TZ)
        except (ZoneInfoNotFoundError, ValueError):
            return ZoneInfo(DEFAULT_TZ)

    # ---------- Kurse zuordnen ----------

    def titles(self, source_id: uuid.UUID) -> list[TitleOut]:
        source = self._get(source_id)
        courses = self.repo.courses()
        ids = {str(c.id): c.id for c in courses}
        active = [c for c in courses if c.status == "active"]
        result = []
        for title, count in self.repo.titles(source_id, MAX_TITLES):
            own = source.title_settings.get(title, {})
            result.append(TitleOut(
                title=title, count=count, course_id=ids.get(own.get("course_id")),
                decided="course_id" in own, suggestion=suggest_course(title, active),
            ))
        return result

    def assign(self, source_id: uuid.UUID, items: list[TitleCourse]) -> None:
        source = self._lock(source_id)
        known = {c.id for c in self.repo.courses()}
        chosen = {i.title: i.course_id for i in items}
        if any(c is not None and c not in known for c in chosen.values()):
            raise InvalidReferenceError("course_id", "Kurs nicht gefunden")
        settings = dict(source.title_settings)
        events = self.repo.events(source_id)
        for title in {e.title for e in events} & set(chosen):
            course = chosen[title]
            settings[title] = {**settings.get(title, {}), "course_id": str(course) if course else None}
        source.title_settings = settings
        for event in events:
            if event.title in chosen and event.course_id != chosen[event.title]:
                event.course_id = chosen[event.title]
        self.repo.commit()


def _words(text: str) -> str:
    """„123.456 Datenbank-Systeme (VO)“ → „ 123 456 datenbank systeme vo “"""
    return f" {' '.join(re.findall(r'[^\W_]+', text.casefold()))} "


def suggest_course(title: str, courses: list[Course]) -> uuid.UUID | None:
    """Der Kurs, dessen Name oder Kurzname im Titel vorkommt; bei mehreren der mit dem längsten Treffer."""
    haystack = _words(title)
    best: list[tuple[int, uuid.UUID]] = []
    for course in courses:
        names = [_words(n) for n in (course.name, course.short_name) if n]
        length = max((len(n) for n in names if len(n) > 3 and n in haystack), default=0)
        if length:
            best.append((length, course.id))
    best.sort(key=lambda b: -b[0])
    if not best or (len(best) > 1 and best[0][0] == best[1][0]):
        return None                                      # lieber nichts als geraten
    return best[0][1]
