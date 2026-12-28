"""Fachlogik für Profil, Datenexport und Löschen des Kontos."""
import base64
import csv
import io
import json
import zipfile
from datetime import datetime
from typing import Any

from fastapi.encoders import jsonable_encoder

from app.errors import InvalidReferenceError, NotFoundError
from app.models import Profile
from app.repositories.account import AccountRepository
from app.schemas.account import AccountDelete, ProfileOut, ProfileUpdate


def _cell(value: Any) -> Any:
    if isinstance(value, list | dict):
        return json.dumps(value, ensure_ascii=False)
    # Excel würde solche Texte als Formel ausführen
    if isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + value
    return value


class AccountService:
    def __init__(self, repo: AccountRepository, now: datetime):
        self.repo = repo
        self.now = now

    def get(self) -> Profile:
        profile = self.repo.profile()
        if profile is None:
            raise NotFoundError("Profil")
        return profile

    def update(self, data: ProfileUpdate) -> Profile:
        profile = self.get()
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(profile, field, value)
        self.repo.commit()
        return profile

    # ---------- Export ----------

    def _export(self) -> dict[str, Any]:
        profile = ProfileOut.model_validate(self.get()).model_dump(exclude={"theme"})
        return jsonable_encoder({"profile": {"email": self.repo.email(), **profile}, **self.repo.all_rows()})

    def export_json(self) -> bytes:
        data = {"app": "Planova", "exported_at": self.now.isoformat(), **self._export()}
        files = {str(i): base64.b64encode(content).decode() for i, _, content in self.repo.images()}
        for image in data["note_images"]:
            image["data_base64"] = files.get(image["id"])
        return json.dumps(data, ensure_ascii=False, indent=2).encode()

    def export_csv(self) -> bytes:
        """ZIP mit einer Datei je Tabelle und den Bildern; Strichpunkt und BOM, damit Excel sie richtig öffnet."""
        data = self._export()
        data["profile"] = [data["profile"]]
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            for name, rows in data.items():
                if not rows:
                    continue
                out = io.StringIO()
                writer = csv.DictWriter(out, fieldnames=list(rows[0]), delimiter=";")
                writer.writeheader()
                writer.writerows({k: _cell(v) for k, v in row.items()} for row in rows)
                archive.writestr(f"{name}.csv", "\ufeff" + out.getvalue())
            for image_id, mime, content in self.repo.images():
                # Schon komprimiert, noch einmal packen bringt nichts
                archive.writestr(f"bilder/{image_id}.{mime.removeprefix('image/')}", content, zipfile.ZIP_STORED)
        return buffer.getvalue()

    # ---------- Löschen ----------

    def delete(self, data: AccountDelete) -> None:
        email = self.repo.email()
        if not email or data.email.strip().lower() != email.lower():
            raise InvalidReferenceError("email", "Das ist nicht die E-Mail-Adresse dieses Kontos")
        self.repo.delete_account()
