"""Fachlogik für die Lernzeit: Strecken speichern, Woche und Kurse auswerten."""
import uuid
from collections import defaultdict
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.errors import InvalidReferenceError, NotFoundError
from app.models import FocusSession
from app.repositories.focus import FocusRepository
from app.schemas.focus import CourseTime, FocusOut, FocusSessionCreate, FocusSessionOut
from app.services.tasks import DEFAULT_TZ

CLOCK_SKEW = timedelta(minutes=5)      # so weit darf die Uhr des Geräts vorgehen


def _seconds(session: FocusSession) -> float:
    return (session.ended_at - session.started_at).total_seconds()


def _minutes(seconds: float) -> int:
    return round(seconds / 60)


class FocusService:
    def __init__(self, repo: FocusRepository, now: datetime):
        self.repo = repo
        self.now = now

    # ---------- Übersicht ----------

    def overview(self) -> FocusOut:
        zone, goal = self.repo.profile()
        try:
            tz = ZoneInfo(zone or DEFAULT_TZ)
        except (ZoneInfoNotFoundError, ValueError):
            tz = ZoneInfo(DEFAULT_TZ)
        today = self.now.astimezone(tz).date()
        monday = today - timedelta(days=today.weekday())

        days = [0.0] * 7
        by_course: dict[uuid.UUID | None, float] = defaultdict(float)
        todays = []
        for s in self.repo.since(datetime.combine(monday, time(), tzinfo=tz)):
            day = s.started_at.astimezone(tz).date()       # über Mitternacht zählt der Tag des Beginns
            if day > today:
                continue
            days[day.weekday()] += _seconds(s)
            by_course[s.course_id] += _seconds(s)
            if day == today:
                todays.append(s)

        courses = [
            CourseTime(course_id=c, week_minutes=_minutes(by_course.get(c, 0)), total_minutes=_minutes(total))
            for c, total in self.repo.seconds_by_course().items()
        ]
        courses.sort(key=lambda c: (-c.week_minutes, -c.total_minutes, str(c.course_id)))
        return FocusOut(
            today=today,
            week_start=monday,
            today_minutes=_minutes(days[today.weekday()]),
            today_rounds=sum(1 for s in todays if s.completed),
            week_minutes=_minutes(sum(days)),
            goal_minutes=goal,
            days=[_minutes(d) for d in days],
            courses=courses,
            sessions=[FocusSessionOut.model_validate(s) for s in todays],
        )

    # ---------- Speichern ----------

    def record(self, data: FocusSessionCreate) -> FocusSession:
        if data.ended_at > self.now + CLOCK_SKEW:
            raise InvalidReferenceError("ended_at", "Liegt in der Zukunft")
        # Dieselbe Strecke kann zweimal ankommen (zweiter Tab, erneuter Versuch nach Netzfehler)
        self.repo.lock()
        existing = self.repo.started_at(data.started_at)
        if existing is not None:
            return existing

        session = FocusSession(**data.model_dump())
        self._resolve_refs(session)
        self._change_and_track(session.task_id, lambda: self.repo.add(session))
        self.repo.commit()
        self.repo.refresh(session)
        return session

    def _resolve_refs(self, session: FocusSession) -> None:
        """Bezüge prüfen; ohne eigenen Kurs gilt der Kurs der Aufgabe oder des Lernblocks."""
        if session.course_id is not None and not self.repo.owns_course(session.course_id):
            raise InvalidReferenceError("course_id", "Kurs nicht gefunden")
        if session.task_id is not None:
            task = self.repo.get_task(session.task_id)
            if task is None:
                raise InvalidReferenceError("task_id", "Aufgabe nicht gefunden")
            session.course_id = session.course_id or task.course_id
        if session.study_block_id is not None:
            block = self.repo.get_block(session.study_block_id)
            if block is None:
                raise InvalidReferenceError("study_block_id", "Lernblock nicht gefunden")
            session.course_id = session.course_id or block.course_id

    def _change_and_track(self, task_id: uuid.UUID | None, change) -> None:
        """Führt die Änderung aus und zieht `tracked_minutes` der Aufgabe nach.

        Gerechnet wird mit der Summe aller Strecken, damit sich beim Runden nichts verliert.
        """
        if task_id is None:
            change()
            return
        before = self.repo.task_seconds(task_id)
        change()
        diff = int(self.repo.task_seconds(task_id) // 60 - before // 60)
        task = self.repo.get_task(task_id)
        if task is not None and diff:
            task.tracked_minutes = max(0, task.tracked_minutes + diff)

    def delete(self, session_id: uuid.UUID) -> None:
        self.repo.lock()
        session = self.repo.get(session_id)
        if session is None:
            raise NotFoundError("Lernzeit")
        self._change_and_track(session.task_id, lambda: self.repo.delete(session))
        self.repo.commit()
