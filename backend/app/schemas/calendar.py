"""Ein- und Ausgabeformate für den Kalender: Termine, Lernblöcke, Fristen."""
import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.tasks import Priority, _check_rrule, _strip_title

Category = Literal["lecture", "appointment", "private"]
BlockStatus = Literal["planned", "done", "skipped"]
Title = Annotated[str, Field(min_length=1, max_length=200)]
Place = Annotated[str, Field(max_length=200)]
Reminder = Annotated[int, Field(ge=0, le=40_320)]          # höchstens 4 Wochen vorher
Pomodoros = Annotated[int, Field(ge=1, le=16)]


def _blank_to_none(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


def _reject_null(names: tuple[str, ...]):
    def check(cls, value):
        if value is None:
            raise ValueError("darf nicht null sein")
        return value

    return field_validator(*names)(classmethod(check))


# ---------- Termine ----------

class EventCreate(BaseModel):
    title: Title
    category: Category = "appointment"
    description: str | None = Field(None, max_length=5000)
    location: Place | None = None
    starts_at: AwareDatetime
    ends_at: AwareDatetime | None = None
    all_day: bool = False
    course_id: uuid.UUID | None = None
    recurrence_rule: str | None = Field(None, max_length=200)
    remind_minutes_before: Reminder | None = None

    clean_title = field_validator("title")(_strip_title)
    clean_text = field_validator("description", "location")(_blank_to_none)
    clean_rrule = field_validator("recurrence_rule")(_check_rrule)

    @model_validator(mode="after")
    def check_order(self):
        if self.ends_at is not None and self.ends_at < self.starts_at:
            raise ValueError("Ende liegt vor dem Beginn")
        return self


class EventUpdate(BaseModel):
    """Teil-Änderung; gilt bei Serien für alle Termine der Serie."""

    title: Title | None = None
    category: Category | None = None
    description: str | None = Field(None, max_length=5000)
    location: Place | None = None
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    all_day: bool | None = None
    course_id: uuid.UUID | None = None
    recurrence_rule: str | None = Field(None, max_length=200)
    remind_minutes_before: Reminder | None = None

    not_null = _reject_null(("title", "category", "starts_at", "all_day"))
    clean_title = field_validator("title")(_strip_title)
    clean_text = field_validator("description", "location")(_blank_to_none)
    clean_rrule = field_validator("recurrence_rule")(_check_rrule)


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    category: Category
    description: str | None
    location: str | None
    starts_at: datetime
    ends_at: datetime | None
    all_day: bool
    course_id: uuid.UUID | None
    recurrence_rule: str | None
    remind_minutes_before: int | None
    created_at: datetime
    updated_at: datetime


class EventOccurrence(EventOut):
    """Ein Vorkommen im Kalender. Bei Serien ist starts_at/ends_at die Zeit dieses Vorkommens,
    series_starts_at der Beginn der Serie (zum Bearbeiten)."""

    series_starts_at: datetime


# ---------- Lernblöcke ----------

class StudyBlockCreate(BaseModel):
    title: Title
    course_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    starts_at: AwareDatetime
    ends_at: AwareDatetime
    pomodoros_planned: Pomodoros | None = None

    clean_title = field_validator("title")(_strip_title)

    @model_validator(mode="after")
    def check_order(self):
        if self.ends_at <= self.starts_at:
            raise ValueError("Ende muss nach dem Beginn liegen")
        return self


class StudyBlockUpdate(BaseModel):
    title: Title | None = None
    course_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None
    pomodoros_planned: Pomodoros | None = None
    status: BlockStatus | None = None

    not_null = _reject_null(("title", "starts_at", "ends_at", "status"))
    clean_title = field_validator("title")(_strip_title)


class StudyBlockOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    course_id: uuid.UUID | None
    topic_id: uuid.UUID | None
    task_id: uuid.UUID | None
    starts_at: datetime
    ends_at: datetime
    pomodoros_planned: int | None
    status: BlockStatus
    created_at: datetime
    updated_at: datetime


# ---------- Fristen (Aufgaben mit Fälligkeit) ----------

class DeadlineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    due_at: datetime
    due_all_day: bool
    done: bool
    priority: Priority
    course_id: uuid.UUID | None


class CalendarOut(BaseModel):
    start: datetime
    end: datetime
    events: list[EventOccurrence]
    study_blocks: list[StudyBlockOut]
    deadlines: list[DeadlineOut]
