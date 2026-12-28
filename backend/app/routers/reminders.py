"""HTTP-Endpunkte für Erinnerungen (Glocke)."""
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.calendar import CalendarRepository
from app.repositories.habits import HabitRepository
from app.repositories.reminders import ReminderRepository
from app.schemas.reminders import RemindersOut, SeenOut
from app.services.calendar import CalendarService
from app.services.habits import HabitService
from app.services.reminders import ReminderService

router = APIRouter(prefix="/reminders", tags=["Erinnerungen"])


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
) -> ReminderService:
    return ReminderService(
        ReminderRepository(db, user_id),
        CalendarService(CalendarRepository(db, user_id), now),
        HabitService(HabitRepository(db, user_id), now),
        now,
    )


Service = Annotated[ReminderService, Depends(get_service)]


@router.get("", response_model=RemindersOut, summary="Fällige und nächste Erinnerungen")
def overview(service: Service):
    return service.overview()


@router.put("/seen", response_model=SeenOut, summary="Alle bisherigen als gesehen markieren")
def mark_seen(service: Service):
    return SeenOut(seen_at=service.mark_seen())
