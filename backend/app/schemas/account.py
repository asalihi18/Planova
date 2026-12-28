"""Ein- und Ausgabeformate für Profil und Konto."""
import uuid
from datetime import time
from typing import Annotated
from zoneinfo import available_timezones

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.schemas.habits import _clean_time

Grade = Annotated[float, Field(ge=1, le=5, multiple_of=0.1)]


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    display_name: str | None
    study_program: str | None
    semester_no: int | None
    ects_goal: int
    target_grade: float | None
    weekly_study_goal_minutes: int
    theme: str
    timezone: str
    notify_events_minutes: int | None
    notify_deadlines_days: int | None
    notify_habits_at: time | None


class ProfileUpdate(BaseModel):
    """Nur mitgeschickte Felder werden geändert."""
    model_config = ConfigDict(extra="forbid")

    display_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)] | None = None
    study_program: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] | None = None
    semester_no: Annotated[int, Field(ge=1, le=40)] | None = None
    ects_goal: Annotated[int, Field(ge=1, le=600)] | None = None
    target_grade: Grade | None = None
    weekly_study_goal_minutes: Annotated[int, Field(ge=30, le=6000)] | None = None
    timezone: str | None = None
    # Erinnerungen; leer = aus
    notify_events_minutes: Annotated[int, Field(ge=0, le=10_080)] | None = None
    notify_deadlines_days: Annotated[int, Field(ge=0, le=14)] | None = None
    notify_habits_at: time | None = None

    @field_validator("display_name", "ects_goal", "weekly_study_goal_minutes", "timezone")
    @classmethod
    def _required(cls, value):
        # Weglassen ist erlaubt, leeren nicht
        if value is None:
            raise ValueError("Darf nicht leer sein")
        return value

    clean_time = field_validator("notify_habits_at")(_clean_time)

    @field_validator("study_program")
    @classmethod
    def _empty_to_none(cls, value: str | None) -> str | None:
        return value or None

    @field_validator("timezone")
    @classmethod
    def _known_zone(cls, value: str) -> str:
        if value not in available_timezones() or len(value) > 50:
            raise ValueError("Unbekannte Zeitzone")
        return value


class AccountDelete(BaseModel):
    """Die eigene E-Mail-Adresse als Bestätigung, damit nichts aus Versehen passiert."""
    email: str = Field(max_length=320)
