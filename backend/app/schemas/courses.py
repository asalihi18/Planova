"""Ein- und Ausgabeformate für Kurse und Themen."""
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, computed_field, field_validator

# Farben aus dem Design (Tokens). Die Datenbank speichert nur den Namen.
CourseColor = Literal["bx-700", "ol-600", "bx-300", "ol-400", "bx-900", "ol-900", "bx-600", "ol-700"]
CourseStatus = Literal["active", "completed", "archived"]
Level = Annotated[int, Field(ge=0, le=3, description="0 offen · 1 gelesen · 2 verstanden · 3 wiederholt")]
Grade = Annotated[Decimal, Field(ge=1, le=5, max_digits=2, decimal_places=1, description="Note 1,0 bis 5,0")]
Ects = Annotated[Decimal, Field(ge=0, le=60, max_digits=4, decimal_places=1)]
Name = Annotated[str, Field(min_length=1, max_length=120)]
TopicTitle = Annotated[str, Field(min_length=1, max_length=200)]


def _strip(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if not value:
        raise ValueError("darf nicht leer sein")
    return value


def _blank_to_none(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


# ---------- Themen ----------

class TopicCreate(BaseModel):
    title: TopicTitle
    level: Level = 0

    clean_title = field_validator("title")(_strip)


class TopicUpdate(BaseModel):
    title: TopicTitle | None = None
    level: Level | None = None
    position: int | None = None

    @field_validator("title", "level", "position")
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError("darf nicht null sein")
        return value

    clean_title = field_validator("title")(_strip)


class TopicOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    course_id: uuid.UUID
    title: str
    level: int
    position: int
    last_reviewed_at: datetime | None


class CourseRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    short_name: str | None
    color: str


class WeakTopicOut(TopicOut):
    course: CourseRef


# ---------- Kurse ----------

class _CourseFields(BaseModel):
    short_name: Annotated[str, Field(max_length=40)] | None = None
    lecturer: Annotated[str, Field(max_length=120)] | None = None
    kind: Annotated[str, Field(max_length=40)] | None = None
    semester: Annotated[str, Field(max_length=20)] | None = None
    ects: Ects | None = None
    exam_at: AwareDatetime | None = None
    exam_location: Annotated[str, Field(max_length=120)] | None = None
    target_grade: Grade | None = None

    clean_optional = field_validator("short_name", "lecturer", "kind", "semester", "exam_location")(_blank_to_none)


class CourseCreate(_CourseFields):
    name: Name
    color: CourseColor = "bx-700"
    topics: list[TopicTitle] = Field(default_factory=list, max_length=100)

    clean_name = field_validator("name")(_strip)


class CourseUpdate(_CourseFields):
    """Teil-Änderung: nur mitgeschickte Felder werden geändert (null löscht einen Wert)."""

    name: Name | None = None
    color: CourseColor | None = None
    status: CourseStatus | None = None
    grade: Grade | None = None
    position: int | None = None

    @field_validator("name", "color", "status", "position")
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError("darf nicht null sein")
        return value

    clean_name = field_validator("name")(_strip)


class CourseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    short_name: str | None
    lecturer: str | None
    kind: str | None
    color: str
    semester: str | None
    ects: float | None
    status: CourseStatus
    exam_at: datetime | None
    exam_location: str | None
    target_grade: float | None
    grade: float | None
    position: int
    # Kennzahlen (berechnet)
    topics_total: int = 0
    topics_understood: int = Field(0, description="Themen mit Lernstand ≥ 2 (verstanden)")
    level_sum: int = Field(0, exclude=True)
    open_tasks: int = 0

    @computed_field
    @property
    def progress(self) -> int:
        """Fortschritt in Prozent: Summe der Lernstände / (3 × Anzahl Themen)."""
        if not self.topics_total:
            return 0
        return round(100 * self.level_sum / (3 * self.topics_total))


class CourseDetail(CourseOut):
    topics: list[TopicOut]
