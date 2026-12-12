"""HTTP-Endpunkte für den Kalender."""
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import AwareDatetime
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.calendar import CalendarRepository
from app.schemas.calendar import (
    CalendarOut,
    EventCreate,
    EventOut,
    EventUpdate,
    StudyBlockCreate,
    StudyBlockOut,
    StudyBlockUpdate,
)
from app.services.calendar import CalendarService

router = APIRouter(tags=["Kalender"])


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
) -> CalendarService:
    return CalendarService(CalendarRepository(db, user_id), now)


Service = Annotated[CalendarService, Depends(get_service)]


@router.get("/calendar", response_model=CalendarOut, summary="Termine, Lernblöcke und Fristen in einem Zeitraum")
def calendar(
    service: Service,
    start: Annotated[AwareDatetime, Query(description="Beginn (inklusive), mit Zeitzone")],
    end: Annotated[AwareDatetime, Query(description="Ende (exklusive), höchstens 62 Tage später")],
):
    return service.range(start, end)


# ---------- Termine ----------

@router.post("/events", response_model=EventOut, status_code=status.HTTP_201_CREATED, summary="Termin anlegen")
def create_event(data: EventCreate, service: Service):
    return service.create_event(data)


@router.get("/events/{event_id}", response_model=EventOut, summary="Termin lesen")
def get_event(event_id: uuid.UUID, service: Service):
    return service.get_event(event_id)


@router.patch("/events/{event_id}", response_model=EventOut, summary="Termin ändern (bei Serien: ganze Serie)")
def update_event(event_id: uuid.UUID, data: EventUpdate, service: Service):
    return service.update_event(event_id, data)


@router.delete("/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Termin löschen")
def delete_event(event_id: uuid.UUID, service: Service) -> Response:
    service.delete_event(event_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Lernblöcke ----------

@router.post(
    "/study-blocks", response_model=StudyBlockOut, status_code=status.HTTP_201_CREATED, summary="Lernblock planen"
)
def create_block(data: StudyBlockCreate, service: Service):
    return service.create_block(data)


@router.get("/study-blocks/{block_id}", response_model=StudyBlockOut, summary="Lernblock lesen")
def get_block(block_id: uuid.UUID, service: Service):
    return service.get_block(block_id)


@router.patch("/study-blocks/{block_id}", response_model=StudyBlockOut, summary="Lernblock ändern, erledigen")
def update_block(block_id: uuid.UUID, data: StudyBlockUpdate, service: Service):
    return service.update_block(block_id, data)


@router.delete("/study-blocks/{block_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Lernblock löschen")
def delete_block(block_id: uuid.UUID, service: Service) -> Response:
    service.delete_block(block_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
