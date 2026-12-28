"""HTTP-Endpunkte für Fokus-Timer und Lernzeit."""
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.focus import FocusRepository
from app.schemas.focus import FocusOut, FocusSessionCreate, FocusSessionOut
from app.services.focus import FocusService

router = APIRouter(prefix="/focus", tags=["Fokus"])


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
) -> FocusService:
    return FocusService(FocusRepository(db, user_id), now)


Service = Annotated[FocusService, Depends(get_service)]


@router.get("", response_model=FocusOut, summary="Lernzeit heute, diese Woche und pro Kurs")
def overview(service: Service):
    return service.overview()


@router.post(
    "/sessions", response_model=FocusSessionOut, status_code=status.HTTP_201_CREATED, summary="Gelernte Zeit speichern"
)
def record(data: FocusSessionCreate, service: Service):
    return service.record(data)


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Eintrag löschen")
def delete(session_id: uuid.UUID, service: Service) -> Response:
    service.delete(session_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
