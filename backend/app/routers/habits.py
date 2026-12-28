"""HTTP-Endpunkte für Routinen."""
import uuid
from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.habits import HabitRepository
from app.schemas.habits import HabitCreate, HabitOut, HabitsOut, HabitUpdate
from app.services.habits import HabitService

router = APIRouter(prefix="/habits", tags=["Routinen"])


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
) -> HabitService:
    return HabitService(HabitRepository(db, user_id), now)


Service = Annotated[HabitService, Depends(get_service)]


@router.get("", response_model=HabitsOut, summary="Alle Routinen mit Streaks, Quote und den letzten 26 Wochen")
def overview(service: Service):
    return service.overview()


@router.post("", response_model=HabitOut, status_code=status.HTTP_201_CREATED, summary="Routine anlegen")
def create(data: HabitCreate, service: Service):
    return service.create(data)


@router.patch("/{habit_id}", response_model=HabitOut, summary="Routine ändern, archivieren (archived)")
def update(habit_id: uuid.UUID, data: HabitUpdate, service: Service):
    return service.update(habit_id, data)


@router.delete("/{habit_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Routine samt Verlauf löschen")
def delete(habit_id: uuid.UUID, service: Service) -> Response:
    service.delete(habit_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{habit_id}/days/{day}", response_model=HabitOut, summary="Tag abhaken")
def check(habit_id: uuid.UUID, day: date, service: Service):
    return service.set_day(habit_id, day, True)


@router.delete("/{habit_id}/days/{day}", response_model=HabitOut, summary="Haken entfernen")
def uncheck(habit_id: uuid.UUID, day: date, service: Service):
    return service.set_day(habit_id, day, False)
