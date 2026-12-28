"""Datenbankzugriff für importierte Kalender. Jede Abfrage ist auf die user_id beschränkt."""
import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import CalendarSource, Course, Event, Profile


class CalendarSourceRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    def timezone(self) -> str | None:
        return self.db.scalar(select(Profile.timezone).where(Profile.id == self.user_id))

    def _own(self):
        return select(CalendarSource).where(CalendarSource.user_id == self.user_id)

    def all(self) -> list[CalendarSource]:
        return list(self.db.scalars(self._own().order_by(CalendarSource.created_at, CalendarSource.id)))

    def get(self, source_id: uuid.UUID) -> CalendarSource | None:
        return self.db.scalars(self._own().where(CalendarSource.id == source_id)).one_or_none()

    def lock(self, source_id: uuid.UUID) -> CalendarSource | None:
        """Frisch gelesen und gesperrt: Zwei Geräte sollen nicht gleichzeitig abgleichen."""
        return self.db.scalars(
            self._own().where(CalendarSource.id == source_id).with_for_update().execution_options(populate_existing=True)
        ).one_or_none()

    def upcoming(self, now: datetime) -> dict[uuid.UUID, int]:
        rows = self.db.execute(
            select(Event.source_id, func.count())
            .where(Event.user_id == self.user_id, Event.source_id.is_not(None),
                   func.coalesce(Event.ends_at, Event.starts_at) >= now)
            .group_by(Event.source_id)
        )
        return {source_id: count for source_id, count in rows}

    def events(self, source_id: uuid.UUID) -> list[Event]:
        return list(
            self.db.scalars(
                select(Event)
                .where(Event.user_id == self.user_id, Event.source_id == source_id)
                .execution_options(populate_existing=True)
            )
        )

    def titles(self, source_id: uuid.UUID, limit: int) -> list[tuple[str, int]]:
        rows = self.db.execute(
            select(Event.title, func.count())
            .where(Event.user_id == self.user_id, Event.source_id == source_id)
            .group_by(Event.title)
            .order_by(func.count().desc(), Event.title)
            .limit(limit)
        )
        return [tuple(r) for r in rows]

    def courses(self) -> list[Course]:
        return list(self.db.scalars(select(Course).where(Course.user_id == self.user_id)))

    def add(self, obj: CalendarSource | Event) -> None:
        obj.user_id = self.user_id
        self.db.add(obj)

    def delete(self, obj: CalendarSource | Event) -> None:
        self.db.delete(obj)

    def flush(self) -> None:
        self.db.flush()

    def commit(self) -> None:
        self.db.commit()
