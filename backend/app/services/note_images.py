"""Fachlogik für Bilder in Notizen.

Die Bilder liegen in der Datenbank. So gelten dieselben Zugriffsregeln wie für alles andere, und mit dem
Konto verschwinden auch sie. Das Frontend verkleinert Fotos vor dem Hochladen.
"""
import uuid
from datetime import datetime, timedelta

from app.errors import InvalidReferenceError, NotFoundError
from app.repositories.note_images import NoteImageRepository

MAX_BYTES = 5_000_000                 # je Bild
MAX_TOTAL = 50_000_000                # je Konto; bei rund 200 KB je Foto etwa 250 Bilder
KEEP_UNUSED = timedelta(days=7)
KEEP_UNUSED_WHEN_FULL = timedelta(hours=1)


def image_type(data: bytes) -> str | None:
    """Art laut Inhalt, nicht laut Absender. SVG fehlt mit Absicht: Es kann Skripte enthalten."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    return None


class NoteImageService:
    def __init__(self, repo: NoteImageRepository, now: datetime):
        self.repo = repo
        self.now = now

    def get(self, image_id: uuid.UUID) -> tuple[str, bytes]:
        image = self.repo.get(image_id)
        if image is None:
            raise NotFoundError("Bild")
        return image

    def save(self, image_id: uuid.UUID, data: bytes) -> None:
        """Die Kennung vergibt das Frontend, damit das Bild sofort im Text stehen kann. Wiederholen ist erlaubt."""
        mime = image_type(data)
        if mime is None:
            raise InvalidReferenceError("_", "Das ist kein Bild im Format JPG, PNG, WebP oder GIF")
        if self.repo.exists(image_id):
            return
        self.repo.purge(self.now - KEEP_UNUSED)
        if self.repo.total_size() + len(data) > MAX_TOTAL:
            self.repo.purge(self.now - KEEP_UNUSED_WHEN_FULL)
            if self.repo.total_size() + len(data) > MAX_TOTAL:
                self.repo.commit()
                raise InvalidReferenceError("_", f"Dein Speicher für Bilder ist voll ({MAX_TOTAL // 1_000_000} MB)")
        # Der Text ist manchmal schneller gespeichert als das Bild
        unused_since = None if self.repo.in_notes(image_id) else self.now
        if not self.repo.add(image_id, mime, data, unused_since):
            raise InvalidReferenceError("_", "Diese Kennung ist schon vergeben")
        self.repo.commit()
