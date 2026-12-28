"""HTTP-Endpunkte für Bilder in Notizen."""
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.note_images import NoteImageRepository
from app.services.note_images import MAX_BYTES, NoteImageService

router = APIRouter(prefix="/note-images", tags=["Notizen"])


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
) -> NoteImageService:
    return NoteImageService(NoteImageRepository(db, user_id), now)


Service = Annotated[NoteImageService, Depends(get_service)]


async def read_body(request: Request, _user: uuid.UUID = Depends(get_current_user_id)) -> bytes:
    """Liest den Inhalt und bricht ab, sobald er zu groß wird."""
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BYTES:
            raise HTTPException(413, f"Das Bild ist zu groß (höchstens {MAX_BYTES // 1_000_000} MB)")
    return bytes(body)


@router.put("/{image_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Bild speichern (Inhalt der Anfrage = Datei)")
def save(image_id: uuid.UUID, service: Service, data: Annotated[bytes, Depends(read_body)]) -> Response:
    service.save(image_id, data)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{image_id}", summary="Bild laden", response_class=Response)
def get(image_id: uuid.UUID, service: Service) -> Response:
    mime, data = service.get(image_id)
    return Response(data, media_type=mime, headers={
        "Cache-Control": "private, max-age=31536000, immutable",      # der Inhalt zu einer Kennung ändert sich nie
        "Vary": "Authorization",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
    })
