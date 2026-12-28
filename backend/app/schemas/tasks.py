"""Ein- und Ausgabeformate der Aufgaben-API."""
import uuid
from datetime import datetime
from typing import Annotated, Literal

from dateutil.rrule import rrulestr
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, computed_field, field_validator

Priority = Literal["high", "mid", "low"]
View = Literal["all", "today", "week", "overdue"]
Status = Literal["open", "done", "all"]
Column = Literal["todo", "doing", "done"]

Title = Annotated[str, Field(min_length=1, max_length=200)]
Minutes = Annotated[int, Field(ge=0, le=100_000)]
# Minuten vorher, höchstens 4 Wochen; leer = wie in den Einstellungen, -1 = keine Erinnerung
Reminder = Annotated[int, Field(ge=-1, le=40_320)]


def _check_rrule(value: str | None) -> str | None:
    """Wiederholung im iCal-Format, z. B. FREQ=WEEKLY;BYDAY=MO."""
    if value is None:
        return None
    value = value.strip().removeprefix("RRULE:")
    if not value:
        return None
    try:
        rrulestr(value, dtstart=datetime(2026, 1, 1))
    except (ValueError, TypeError) as exc:
        raise ValueError("Ungültige Wiederholungsregel (iCal RRULE erwartet)") from exc
    return value


def _strip_title(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if not value:
        raise ValueError("Titel darf nicht leer sein")
    return value


# ---------- Unteraufgaben ----------

class SubtaskCreate(BaseModel):
    title: Title

    clean_title = field_validator("title")(_strip_title)


class SubtaskUpdate(BaseModel):
    title: Title | None = None
    done: bool | None = None
    position: int | None = None

    @field_validator("title", "done", "position")
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError("darf nicht null sein")
        return value

    clean_title = field_validator("title")(_strip_title)


class SubtaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    done: bool
    position: int


# ---------- Aufgaben ----------

class CourseRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    short_name: str | None
    color: str


class TaskCreate(BaseModel):
    title: Title
    description: str | None = None
    due_at: AwareDatetime | None = None
    due_all_day: bool = False
    priority: Priority = "mid"
    course_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    effort_minutes: Minutes | None = None
    recurrence_rule: Annotated[str, Field(max_length=200)] | None = None
    remind_minutes_before: Reminder | None = None
    subtasks: list[Title] = Field(default_factory=list, max_length=50)

    clean_title = field_validator("title")(_strip_title)
    clean_rrule = field_validator("recurrence_rule")(_check_rrule)


class TaskUpdate(BaseModel):
    """Teil-Änderung: nur mitgeschickte Felder werden geändert (null löscht einen Wert)."""

    title: Title | None = None
    description: str | None = None
    due_at: AwareDatetime | None = None
    due_all_day: bool | None = None
    priority: Priority | None = None
    course_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    effort_minutes: Minutes | None = None
    tracked_minutes: Minutes | None = None
    recurrence_rule: Annotated[str, Field(max_length=200)] | None = None
    remind_minutes_before: Reminder | None = None
    position: int | None = None

    @field_validator("title", "due_all_day", "priority", "tracked_minutes", "position")
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError("darf nicht null sein")
        return value

    clean_title = field_validator("title")(_strip_title)
    clean_rrule = field_validator("recurrence_rule")(_check_rrule)


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    description: str | None
    due_at: datetime | None
    due_all_day: bool
    priority: Priority
    course_id: uuid.UUID | None
    course: CourseRef | None
    topic_id: uuid.UUID | None
    effort_minutes: int | None
    tracked_minutes: int
    recurrence_rule: str | None
    remind_minutes_before: int | None
    in_progress: bool
    done: bool
    done_at: datetime | None
    position: int
    created_at: datetime
    updated_at: datetime
    subtasks: list[SubtaskOut]

    @computed_field
    @property
    def subtasks_done(self) -> int:
        return sum(1 for s in self.subtasks if s.done)

    @computed_field
    @property
    def subtasks_total(self) -> int:
        return len(self.subtasks)


class TaskMove(BaseModel):
    status: Column


class TaskCompleteOut(BaseModel):
    task: TaskOut
    next: TaskOut | None = Field(None, description="Nächste Wiederholung, falls die Aufgabe sich wiederholt")


class TaskCounts(BaseModel):
    """Zahlen für die Reiter der Aufgaben-Seite (nur offene Aufgaben)."""

    all: int
    today: int
    week: int
    overdue: int
    high: int
