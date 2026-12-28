"""Fachlogik für den Kalender: Serien auffächern, Bezüge prüfen, Zeiten prüfen."""
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dateutil.rrule import rrulestr

from app.errors import InvalidReferenceError, NotFoundError
from app.models import Event, StudyBlock
from app.repositories.calendar import CalendarRepository
from app.schemas.calendar import (
    EventCreate,
    EventOccurrence,
    EventOut,
    EventUpdate,
    StudyBlockCreate,
    StudyBlockUpdate,
)
from app.services.tasks import DEFAULT_TZ

MAX_RANGE = timedelta(days=62)
MAX_OCCURRENCES = 1000


class CalendarService:
    def __init__(self, repo: CalendarRepository, now: datetime):
        self.repo = repo
        self.now = now
        self._zone: ZoneInfo | None = None

    def _tz(self) -> ZoneInfo:
        if self._zone is None:
            try:
                self._zone = ZoneInfo(self.repo.timezone() or DEFAULT_TZ)
            except (ZoneInfoNotFoundError, ValueError):
                self._zone = ZoneInfo(DEFAULT_TZ)
        return self._zone

    # ---------- Zeitraum ----------

    def range(self, start: datetime, end: datetime) -> dict:
        if end <= start:
            raise InvalidReferenceError("end", "Ende muss nach dem Beginn liegen")
        if end - start > MAX_RANGE:
            raise InvalidReferenceError("end", "Zeitraum höchstens 62 Tage")
        occurrences = []
        for event in self.repo.events_in(start, end):
            occurrences.extend(self._occurrences(event, start, end))
        occurrences.sort(key=lambda o: (o.starts_at, o.title))
        return {
            "start": start,
            "end": end,
            "events": occurrences,
            "study_blocks": self.repo.blocks_in(start, end),
            "deadlines": self.repo.deadlines_in(start, end),
        }

    def _occurrences(self, event: Event, start: datetime, end: datetime) -> list[EventOccurrence]:
        base = EventOut.model_validate(event).model_dump()
        if not event.recurrence_rule:
            return [EventOccurrence(**base, series_starts_at=event.starts_at)]

        # Serien in lokaler Wanduhrzeit auffächern: „jeden Montag 10:00“ bleibt 10:00,
        # auch über die Sommerzeit-Umstellung hinweg.
        tz = self._tz()
        duration = (event.ends_at - event.starts_at) if event.ends_at else timedelta(0)
        local_start = event.starts_at.astimezone(tz).replace(tzinfo=None)
        rule = rrulestr(event.recurrence_rule, dtstart=local_start)
        window_from = (start - duration).astimezone(tz).replace(tzinfo=None)
        window_to = end.astimezone(tz).replace(tzinfo=None)

        result = []
        for occ in rule.between(window_from - timedelta(seconds=1), window_to, inc=True):
            occ_start = occ.replace(tzinfo=tz)
            occ_end = occ_start + duration if event.ends_at else None
            if occ_start >= end or (occ_end or occ_start) < start:
                continue
            result.append(
                EventOccurrence(**{**base, "starts_at": occ_start, "ends_at": occ_end}, series_starts_at=event.starts_at)
            )
            if len(result) >= MAX_OCCURRENCES:
                break
        return result

    # ---------- Prüfungen ----------

    def _check_course(self, course_id: uuid.UUID | None) -> None:
        if course_id is not None and not self.repo.owns_course(course_id):
            raise InvalidReferenceError("course_id", "Kurs nicht gefunden")

    def _check_block_refs(self, block: StudyBlock) -> None:
        self._check_course(block.course_id)
        if block.topic_id is not None:
            course = self.repo.topic_course(block.topic_id)
            if course is None:
                raise InvalidReferenceError("topic_id", "Thema nicht gefunden")
            if block.course_id is None:
                block.course_id = course
            elif block.course_id != course:
                raise InvalidReferenceError("topic_id", "Thema gehört zu einem anderen Kurs")
        if block.task_id is not None and not self.repo.owns_task(block.task_id):
            raise InvalidReferenceError("task_id", "Aufgabe nicht gefunden")

    # ---------- Termine ----------

    def get_event(self, event_id: uuid.UUID) -> Event:
        event = self.repo.get_event(event_id)
        if event is None:
            raise NotFoundError("Termin")
        return event

    def create_event(self, data: EventCreate) -> Event:
        self._check_course(data.course_id)
        event = Event(**data.model_dump())
        self.repo.add(event)
        self.repo.commit()
        self.repo.refresh(event)
        return event

    def update_event(self, event_id: uuid.UUID, data: EventUpdate) -> Event:
        event = self.get_event(event_id)
        changes = data.model_dump(exclude_unset=True)
        # Erst prüfen, dann ändern – sonst bliebe bei einem Fehler ein halb geänderter Termin in der Sitzung
        if "course_id" in changes:
            self._check_course(changes["course_id"])
        if event.source_id is not None:
            return self._update_imported(event, changes)
        starts_at = changes.get("starts_at", event.starts_at)
        ends_at = changes.get("ends_at", event.ends_at)
        if ends_at is not None and ends_at < starts_at:
            raise InvalidReferenceError("ends_at", "Ende liegt vor dem Beginn")
        for field, value in changes.items():
            setattr(event, field, value)
        self.repo.commit()
        self.repo.refresh(event)
        return event

    def _update_imported(self, event: Event, changes: dict) -> Event:
        """Kurs und Erinnerung gelten für alle Termine mit diesem Titel, auch für künftig importierte.
        Alles andere kommt aus dem Kalender und würde beim nächsten Abgleich überschrieben."""
        if set(changes) - {"course_id", "remind_minutes_before"}:
            raise InvalidReferenceError("_", "Dieser Termin kommt aus einem importierten Kalender und lässt sich nur dort ändern")
        source = self.repo.lock_source(event.source_id)
        own = {**source.title_settings.get(event.title, {}), **changes}
        if own.get("course_id") is not None:
            own["course_id"] = str(own["course_id"])
        source.title_settings = {**source.title_settings, event.title: own}
        for same in self.repo.events_titled(event.source_id, event.title):
            for field, value in changes.items():
                setattr(same, field, value)
        self.repo.commit()
        self.repo.refresh(event)
        return event

    def delete_event(self, event_id: uuid.UUID) -> None:
        event = self.get_event(event_id)
        if event.source_id is not None:
            raise InvalidReferenceError("_", "Dieser Termin kommt aus einem importierten Kalender und lässt sich nur dort löschen")
        self.repo.delete(event)
        self.repo.commit()

    # ---------- Lernblöcke ----------

    def get_block(self, block_id: uuid.UUID) -> StudyBlock:
        block = self.repo.get_block(block_id)
        if block is None:
            raise NotFoundError("Lernblock")
        return block

    def create_block(self, data: StudyBlockCreate) -> StudyBlock:
        block = StudyBlock(**data.model_dump())
        self._check_block_refs(block)
        self.repo.add(block)
        self.repo.commit()
        self.repo.refresh(block)
        return block

    def update_block(self, block_id: uuid.UUID, data: StudyBlockUpdate) -> StudyBlock:
        block = self.get_block(block_id)
        changes = data.model_dump(exclude_unset=True)
        if "course_id" in changes and "topic_id" not in changes and changes["course_id"] != block.course_id:
            changes["topic_id"] = None          # Thema passt nicht mehr zum neuen Kurs
        # Erst an einer Kopie prüfen, dann übernehmen
        fields = ("title", "course_id", "topic_id", "task_id", "starts_at", "ends_at", "pomodoros_planned", "status")
        draft = StudyBlock(**{f: getattr(block, f) for f in fields} | changes)
        if draft.ends_at <= draft.starts_at:
            raise InvalidReferenceError("ends_at", "Ende muss nach dem Beginn liegen")
        self._check_block_refs(draft)
        for field in fields:
            setattr(block, field, getattr(draft, field))
        self.repo.commit()
        self.repo.refresh(block)
        return block

    def delete_block(self, block_id: uuid.UUID) -> None:
        self.repo.delete(self.get_block(block_id))
        self.repo.commit()
