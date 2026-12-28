"""Fachlogik der Suche: Wörter zerlegen, Textstellen zeigen, Treffer nach Bereich ordnen."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dateutil.rrule import rrulestr

from app.repositories.search import SearchRepository
from app.schemas.search import HitCourse, SearchGroup, SearchHit, SearchResult
from app.services.notes import plain_text
from app.services.tasks import DEFAULT_TZ

MAX_WORDS = 8
PER_AREA = 20               # mehr Treffer liest niemand, dann besser genauer suchen
SNIPPET = 150

# Tabelle → (Art, Bereich)
SOURCES = {
    "tasks": ("task", "tasks"),
    "events": ("event", "calendar"),
    "study_blocks": ("study_block", "calendar"),
    "notes": ("note", "notes"),
    "courses": ("course", "courses"),
    "topics": ("topic", "courses"),
    "habits": ("habit", "habits"),
}
AREAS = ("tasks", "calendar", "notes", "courses", "habits")


def split_words(q: str) -> list[str]:
    """„#Raft  Wahl“ → ["Raft", "Wahl"]; das # vor Tags zählt nicht mit."""
    words = [w.lstrip("#") or w for w in q.split()]
    return list(dict.fromkeys(words))[:MAX_WORDS]


def snippet(text: str, words: list[str], cut: bool = False, length: int = SNIPPET) -> str:
    """Kurzer Ausschnitt, in dem das erste gefundene Wort zu sehen ist."""
    low = text.lower()
    found = [p for p in (low.find(w.lower()) for w in words) if p >= 0]
    start = 0
    if found and min(found) > length // 2:
        start = min(found) - length // 3
        space = text.find(" ", start, min(found))
        start = space + 1 if space >= 0 else start
    part = text[start:]
    if len(part) > length:
        part = part[:length].rsplit(" ", 1)[0].rstrip(" ,.;:") + " …"
    return ("… " if start or cut else "") + part


class SearchService:
    def __init__(self, repo: SearchRepository, now: datetime):
        self.repo = repo
        self.now = now
        self._zone: ZoneInfo | None = None

    def search(self, q: str) -> SearchResult:
        q = " ".join(q.replace("\x00", "").split())
        words = split_words(q)
        if not words:
            return SearchResult(total=0, groups=[])

        ranked: dict[str, list[tuple[tuple, SearchHit]]] = {a: [] for a in AREAS}
        totals: dict[str, int] = {}
        for row in self.repo.search(q, words, self.now, PER_AREA):
            kind, area = SOURCES[row.source]
            totals[kind] = row.total
            hit = self._hit(kind, row, words)
            ranked[area].append((self._order(kind, hit, row), hit))

        groups = []
        for area in AREAS:
            # sort ist stabil: innerhalb gleicher Schlüssel gilt die Reihenfolge der Datenbank
            rows = sorted(ranked[area], key=lambda r: r[0])[:PER_AREA]
            if rows:
                total = sum(n for kind, n in totals.items() if (kind, area) in SOURCES.values())
                best = min(row[0][-1] if area == "tasks" else row[0][0] for row in rows)
                groups.append((best, SearchGroup(area=area, total=total, hits=[hit for _, hit in rows])))
        groups.sort(key=lambda g: g[0])
        return SearchResult(total=sum(totals.values()), groups=[g for _, g in groups])

    def _order(self, kind: str, hit: SearchHit, row) -> tuple:
        if kind == "task":
            return (hit.state == "done", row.rank)
        if kind in ("event", "study_block"):
            # Termine und Lernblöcke gemischt: Kommendes zuerst, das Nächstliegende oben
            length = (row.ends_at - row.at) if row.ends_at else timedelta(0)
            return (row.rank, hit.at + length < self.now, abs((hit.at - self.now).total_seconds()))
        return (row.rank, kind == "topic")

    def _hit(self, kind: str, row, words: list[str]) -> SearchHit:
        text = None
        if row.body:
            body = row.body.split(maxsplit=1)[-1] if row.cut else row.body       # angeschnittenes Wort weg
            text = plain_text(body) if kind == "note" else " ".join(body.split())
            # Beschreibungen nur zeigen, wenn dort etwas gefunden wurde
            if kind != "note" and not any(w.lower() in text.lower() for w in words):
                text = None
        return SearchHit(
            kind=kind,
            id=row.id,
            title=row.title or "Ohne Titel",
            snippet=snippet(text, words, row.cut) if text else None,
            detail=row.detail,
            course=HitCourse(id=row.course_id, name=row.course_name, color=row.course_color) if row.course_id else None,
            at=self._next(row) if kind == "event" and row.rule else row.at,
            all_day=row.all_day,
            recurring=bool(row.rule),
            state=row.state,
        )

    # ---------- Serien ----------

    def _tz(self) -> ZoneInfo:
        if self._zone is None:
            try:
                self._zone = ZoneInfo(self.repo.timezone() or DEFAULT_TZ)
            except (ZoneInfoNotFoundError, ValueError):
                self._zone = ZoneInfo(DEFAULT_TZ)
        return self._zone

    def _next(self, row) -> datetime:
        """Laufender oder nächster Termin einer Serie; ist sie vorbei, der letzte."""
        tz = self._tz()
        length = (row.ends_at - row.at) if row.ends_at else timedelta(0)
        rule = rrulestr(row.rule, dtstart=row.at.astimezone(tz).replace(tzinfo=None))
        since = (self.now - length).astimezone(tz).replace(tzinfo=None)
        occurrence = rule.after(since, inc=True) or rule.before(since)
        return occurrence.replace(tzinfo=tz) if occurrence else row.at
