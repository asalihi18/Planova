"""Ein- und Ausgabeformate für Routinen."""
import uuid
from datetime import date, time
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.calendar import _blank_to_none, _reject_null
from app.schemas.tasks import _strip_title

Frequency = Literal["daily", "weekly"]
Title = Annotated[str, Field(min_length=1, max_length=120)]
Target = Annotated[int, Field(ge=1, le=7)]
Weekday = Annotated[int, Field(ge=1, le=7)]          # 1 = Mo … 7 = So


def _clean_days(value: list[int] | None) -> list[int] | None:
    return sorted(set(value)) if value else None


def _clean_time(value: time | None) -> time | None:
    """Uhrzeit ist Ortszeit: ohne Zeitzone und Sekunden speichern."""
    return value.replace(second=0, microsecond=0, tzinfo=None) if value else None


class HabitCreate(BaseModel):
    title: Title
    description: str | None = Field(None, max_length=200)
    frequency: Frequency = "daily"
    target_per_week: Target | None = None
    preferred_days: list[Weekday] | None = None
    remind_at: time | None = None
    course_id: uuid.UUID | None = None

    clean_title = field_validator("title")(_strip_title)
    clean_text = field_validator("description")(_blank_to_none)
    clean_days = field_validator("preferred_days")(_clean_days)
    clean_time = field_validator("remind_at")(_clean_time)

    @model_validator(mode="after")
    def check_target(self):
        if self.frequency == "weekly" and self.target_per_week is None:
            raise ValueError("Bei Wochenzielen fehlt die Häufigkeit pro Woche")
        return self


class HabitUpdate(BaseModel):
    title: Title | None = None
    description: str | None = Field(None, max_length=200)
    frequency: Frequency | None = None
    target_per_week: Target | None = None
    preferred_days: list[Weekday] | None = None
    remind_at: time | None = None
    course_id: uuid.UUID | None = None
    archived: bool | None = None

    not_null = _reject_null(("title", "frequency", "target_per_week", "archived"))
    clean_title = field_validator("title")(_strip_title)
    clean_text = field_validator("description")(_blank_to_none)
    clean_days = field_validator("preferred_days")(_clean_days)
    clean_time = field_validator("remind_at")(_clean_time)


class HabitOut(BaseModel):
    id: uuid.UUID
    title: str
    description: str | None
    frequency: Frequency
    target_per_week: int
    preferred_days: list[int] | None
    remind_at: time | None
    course_id: uuid.UUID | None
    archived: bool
    start: date                      # ab hier wird gezählt
    week_done: list[date]            # erledigte Tage der laufenden Woche
    week_expected: int               # Ziel der laufenden Woche
    due_today: bool
    done_today: bool
    streak: int                      # Tage (daily) bzw. Wochen (weekly)
    best_streak: int
    rate: int | None                 # Prozent, letzte 26 Wochen


class HeatDay(BaseModel):
    day: date
    done: int
    active: int


class HabitSummary(BaseModel):
    streak: int                      # Tage in Folge mit mindestens einer Routine
    best_streak: int
    days_done: list[date]            # Tage dieser Woche mit mindestens einer Routine
    week_done: int
    week_expected: int
    day_rate: int | None
    best_weekday: int | None
    best_weekday_rate: int | None


class HabitsOut(BaseModel):
    today: date                      # „heute“ in der Zeitzone aus dem Profil
    week_start: date
    due_today: int                   # stehen heute an (offen und erledigt)
    done_today: int
    habits: list[HabitOut]
    archived: list[HabitOut]
    summary: HabitSummary
    heat: list[HeatDay]              # 26 Wochen, von Montag bis heute
