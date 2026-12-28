"""Datenbankzugriff für Erinnerungen. Jede Abfrage ist auf die user_id beschränkt."""
import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Profile, ReminderState


class ReminderRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    def profile(self) -> Profile | None:
        return self.db.get(Profile, self.user_id)

    def seen_at(self) -> datetime | None:
        return self.db.scalar(select(ReminderState.seen_at).where(ReminderState.user_id == self.user_id))

    def mark_seen(self, at: datetime) -> None:
        self.db.execute(
            insert(ReminderState)
            .values(user_id=self.user_id, seen_at=at)
            .on_conflict_do_update(index_elements=["user_id"], set_={"seen_at": at})
        )
        self.db.commit()
