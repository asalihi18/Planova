"""Datenbankzugriff für Profil, Export und Löschen des Kontos."""
import uuid
from collections.abc import Iterator
from typing import Any

from sqlalchemy import LargeBinary, delete, select, text
from sqlalchemy.orm import Session

from app.db import Base, auth_users
from app.models import NoteImage, Profile


class AccountRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    def profile(self) -> Profile | None:
        return self.db.get(Profile, self.user_id)

    def email(self) -> str | None:
        return self.db.scalar(text("select email from auth.users where id = :id"), {"id": self.user_id})

    def commit(self) -> None:
        self.db.commit()

    def all_rows(self) -> dict[str, list[dict[str, Any]]]:
        """Alles, was dem Konto gehört, je Tabelle. Neue Tabellen mit user_id sind automatisch dabei.
        Dateien fehlen hier, siehe images()."""
        result = {}
        for table in Base.metadata.sorted_tables:
            if "user_id" not in table.c:
                continue
            columns = [c for c in table.c if c.name != "user_id" and not isinstance(c.type, LargeBinary)]
            order = table.c.created_at if "created_at" in table.c else list(table.primary_key)[0]
            rows = self.db.execute(select(*columns).where(table.c.user_id == self.user_id).order_by(order))
            result[table.name] = [dict(r) for r in rows.mappings()]
        return result

    def images(self) -> Iterator[tuple[uuid.UUID, str, bytes]]:
        """Bilder einzeln, damit nicht alle doppelt im Speicher liegen."""
        for image_id in self.db.scalars(select(NoteImage.id).where(NoteImage.user_id == self.user_id)).all():
            row = self.db.execute(
                select(NoteImage.mime, NoteImage.data).where(NoteImage.id == image_id, NoteImage.user_id == self.user_id)
            ).one_or_none()
            if row is not None:
                yield image_id, row.mime, row.data

    def delete_account(self) -> None:
        """Löscht den Login; alle Tabellen hängen mit ON DELETE CASCADE daran."""
        self.db.execute(delete(auth_users).where(auth_users.c.id == self.user_id))
        self.db.commit()
