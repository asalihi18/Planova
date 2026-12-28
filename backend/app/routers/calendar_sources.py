"""HTTP-Endpunkte für importierte Kalender (.ics)."""
import uuid
from collections.abc import Callable
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.calendar_sources import CalendarSourceRepository
from app.schemas.calendar_sources import (
    RefreshOut,
    SourceCreate,
    SourceOut,
    SourceSync,
    SourceUpdate,
    TitleCourses,
    TitleOut,
)
from app.services.calendar_sources import CalendarSourceService
from app.services.ics_fetch import fetch_ics

router = APIRouter(prefix="/calendar-sources", tags=["Importierte Kalender"])


def get_fetcher() -> Callable[[str], str]:
    """In Tests überschrieben, damit nichts aus dem Internet geladen wird."""
    return fetch_ics


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
    fetch: Callable[[str], str] = Depends(get_fetcher),
) -> CalendarSourceService:
    return CalendarSourceService(CalendarSourceRepository(db, user_id), now, fetch)


Service = Annotated[CalendarSourceService, Depends(get_service)]


@router.get("", response_model=list[SourceOut], summary="Alle importierten Kalender")
def list_sources(service: Service):
    return service.list()


@router.post("", response_model=SourceOut, status_code=status.HTTP_201_CREATED, summary="Kalender per Link oder Datei hinzufügen")
def create(data: SourceCreate, service: Service):
    return service.create(data)


@router.post("/refresh", response_model=RefreshOut, summary="Alle Links abgleichen, die nicht mehr aktuell sind")
def refresh(service: Service):
    return RefreshOut(synced=service.refresh())


@router.patch("/{source_id}", response_model=SourceOut, summary="Name, Farbe, Art, Link oder Sichtbarkeit ändern")
def update(source_id: uuid.UUID, data: SourceUpdate, service: Service):
    return service.update(source_id, data)


@router.delete("/{source_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Kalender mit seinen Terminen entfernen")
def delete(source_id: uuid.UUID, service: Service) -> Response:
    service.delete(source_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{source_id}/sync", response_model=SourceOut, summary="Jetzt abgleichen (Datei: neuen Inhalt mitschicken)")
def sync(source_id: uuid.UUID, data: SourceSync, service: Service):
    return service.sync(source_id, data.ics)


@router.get("/{source_id}/titles", response_model=list[TitleOut], summary="Titel mit Kurs und Vorschlag")
def titles(source_id: uuid.UUID, service: Service):
    return service.titles(source_id)


@router.put("/{source_id}/titles", status_code=status.HTTP_204_NO_CONTENT, summary="Titeln Kurse zuordnen")
def assign(source_id: uuid.UUID, data: TitleCourses, service: Service) -> Response:
    service.assign(source_id, data.items)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
