"""Datenbankzugriff für Termine und Lernblöcke. Jede Abfrage ist auf die user_id beschränkt."""
import uuid
from datetime import datetime

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.models import CalendarSource, Course, Event, Profile, StudyBlock, Task, Topic


def visible_source(user_id: uuid.UUID):
    """Bedingung: eigener Termin oder aus einem eingeblendeten importierten Kalender."""
    shown = select(CalendarSource.id).where(CalendarSource.user_id == user_id, CalendarSource.enabled)
    return or_(Event.source_id.is_(None), Event.source_id.in_(shown))


class CalendarRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    def timezone(self) -> str | None:
        return self.db.scalar(select(Profile.timezone).where(Profile.id == self.user_id))

    # ---------- Zeitraum ----------

    def events_in(self, start: datetime, end: datetime) -> list[Event]:
        """Einzeltermine, die den Zeitraum berühren, und alle Serien, die vor seinem Ende beginnen.
        Ausgeblendete importierte Kalender fehlen."""
        single = and_(
            Event.recurrence_rule.is_(None),
            Event.starts_at < end,
            func.coalesce(Event.ends_at, Event.starts_at) >= start,
        )
        series = and_(Event.recurrence_rule.is_not(None), Event.starts_at < end)
        return list(
            self.db.scalars(
                select(Event)
                .where(Event.user_id == self.user_id, or_(single, series), visible_source(self.user_id))
                .order_by(Event.starts_at)
            )
        )

    def blocks_in(self, start: datetime, end: datetime) -> list[StudyBlock]:
        return list(
            self.db.scalars(
                select(StudyBlock)
                .where(StudyBlock.user_id == self.user_id, StudyBlock.starts_at < end, StudyBlock.ends_at > start)
                .order_by(StudyBlock.starts_at)
            )
        )

    def deadlines_in(self, start: datetime, end: datetime) -> list[Task]:
        return list(
            self.db.scalars(
                select(Task)
                .where(Task.user_id == self.user_id, Task.due_at >= start, Task.due_at < end)
                .order_by(Task.due_at, Task.position)
            )
        )

    # ---------- Einzelne Einträge ----------

    def get_event(self, event_id: uuid.UUID) -> Event | None:
        return self.db.scalars(select(Event).where(Event.id == event_id, Event.user_id == self.user_id)).one_or_none()

    def get_block(self, block_id: uuid.UUID) -> StudyBlock | None:
        return self.db.scalars(
            select(StudyBlock).where(StudyBlock.id == block_id, StudyBlock.user_id == self.user_id)
        ).one_or_none()

    def lock_source(self, source_id: uuid.UUID) -> CalendarSource | None:
        return self.db.scalars(
            select(CalendarSource)
            .where(CalendarSource.id == source_id, CalendarSource.user_id == self.user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        ).one_or_none()

    def events_titled(self, source_id: uuid.UUID, title: str) -> list[Event]:
        return list(
            self.db.scalars(
                select(Event).where(Event.user_id == self.user_id, Event.source_id == source_id, Event.title == title)
            )
        )

    def owns_course(self, course_id: uuid.UUID) -> bool:
        return self.db.scalar(
            select(func.count()).select_from(Course).where(Course.id == course_id, Course.user_id == self.user_id)
        ) == 1

    def topic_course(self, topic_id: uuid.UUID) -> uuid.UUID | None:
        return self.db.scalar(select(Topic.course_id).where(Topic.id == topic_id, Topic.user_id == self.user_id))

    def owns_task(self, task_id: uuid.UUID) -> bool:
        return self.db.scalar(
            select(func.count()).select_from(Task).where(Task.id == task_id, Task.user_id == self.user_id)
        ) == 1

    # ---------- Schreiben ----------

    def add(self, obj: Event | StudyBlock) -> None:
        obj.user_id = self.user_id
        self.db.add(obj)

    def delete(self, obj: Event | StudyBlock) -> None:
        self.db.delete(obj)

    def commit(self) -> None:
        self.db.commit()

    def refresh(self, obj) -> None:
        self.db.refresh(obj)
