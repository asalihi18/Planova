"""Datenbankzugriff für Bilder in Notizen. Jede Abfrage ist auf die user_id beschränkt."""
import uuid
from datetime import datetime

from sqlalchemy import Text, cast, delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Note, NoteImage


class NoteImageRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    def get(self, image_id: uuid.UUID) -> tuple[str, bytes] | None:
        row = self.db.execute(
            select(NoteImage.mime, NoteImage.data).where(NoteImage.id == image_id, NoteImage.user_id == self.user_id)
        ).one_or_none()
        return (row.mime, row.data) if row else None

    def exists(self, image_id: uuid.UUID) -> bool:
        return self.db.scalar(
            select(func.count()).select_from(NoteImage).where(NoteImage.id == image_id, NoteImage.user_id == self.user_id)
        ) == 1

    def total_size(self) -> int:
        return self.db.scalar(select(func.coalesce(func.sum(NoteImage.size), 0)).where(NoteImage.user_id == self.user_id))

    def in_notes(self, image_id: uuid.UUID) -> bool:
        return self.db.scalar(
            select(func.count()).select_from(Note)
            .where(Note.user_id == self.user_id, Note.content.contains(f"planova:{image_id}"))
        ) > 0

    def add(self, image_id: uuid.UUID, mime: str, data: bytes, unused_since: datetime | None) -> bool:
        """False, wenn es die Kennung schon gibt."""
        added = self.db.scalar(
            insert(NoteImage)
            .values(id=image_id, user_id=self.user_id, mime=mime, size=len(data), data=data, unused_since=unused_since)
            .on_conflict_do_nothing(index_elements=["id"])
            .returning(NoteImage.id)
        )
        return added is not None

    def purge(self, unused_before: datetime) -> None:
        """Löscht lange unbenutzte Bilder. Vorsichtshalber wird noch einmal in allen Notizen nachgesehen."""
        used = (
            select(Note.id)
            .where(Note.user_id == self.user_id, Note.content.contains("planova:" + cast(NoteImage.id, Text)))
            .exists()
        )
        self.db.execute(
            delete(NoteImage)
            .where(NoteImage.user_id == self.user_id, NoteImage.unused_since < unused_before, ~used)
            .execution_options(synchronize_session=False)
        )

    def commit(self) -> None:
        self.db.commit()
