"""Ein- und Ausgabeformate für importierte Kalender."""
import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.calendar import Category, _reject_null
from app.schemas.courses import CourseColor

Url = Annotated[str, Field(min_length=1, max_length=2000)]
IcsText = Annotated[str, Field(min_length=1, max_length=5_000_000)]


def _clean_name(value: str | None) -> str | None:
    return (value.strip() or None) if value is not None else None


class SourceCreate(BaseModel):
    """Entweder ein Link (`url`) oder der Inhalt einer Datei (`ics`)."""

    name: str | None = Field(None, max_length=80)        # leer: Name aus dem Kalender
    color: CourseColor = "bx-600"
    category: Category = "lecture"
    url: Url | None = None
    ics: IcsText | None = None

    clean_name = field_validator("name")(_clean_name)

    @model_validator(mode="after")
    def check_origin(self):
        if (self.url is None) == (self.ics is None):
            raise ValueError("Bitte entweder einen Link oder eine Datei angeben")
        return self


class SourceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, Field(min_length=1, max_length=80)] | None = None
    color: CourseColor | None = None
    category: Category | None = None
    enabled: bool | None = None
    url: Url | None = None                               # neuer Link, z. B. für das nächste Semester

    clean_name = field_validator("name", mode="before")(lambda v: v.strip() if isinstance(v, str) else v)
    not_null = _reject_null(("name", "color", "category", "enabled", "url"))


class SourceSync(BaseModel):
    ics: IcsText | None = None                           # nur bei Dateien: der neue Inhalt


class SourceOut(BaseModel):
    """Der Link selbst fehlt hier: Wer ihn kennt, kann den Kalender lesen."""

    id: uuid.UUID
    name: str
    kind: Literal["link", "file"]
    host: str | None
    color: str | None
    category: Category
    enabled: bool
    last_synced_at: datetime | None
    last_error: str | None
    due: bool                                            # sollte wieder abgeglichen werden
    upcoming: int                                        # Termine ab jetzt


class RefreshOut(BaseModel):
    synced: int


class TitleOut(BaseModel):
    title: str
    count: int
    course_id: uuid.UUID | None
    decided: bool                                        # schon einmal festgelegt, auch „kein Kurs“
    suggestion: uuid.UUID | None


class TitleCourse(BaseModel):
    title: Annotated[str, Field(min_length=1, max_length=200)]
    course_id: uuid.UUID | None


class TitleCourses(BaseModel):
    items: Annotated[list[TitleCourse], Field(max_length=500)]
