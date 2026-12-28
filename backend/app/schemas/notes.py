"""Ein- und Ausgabeformate für Notizen, Tags und Verknüpfungen."""
import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.calendar import _reject_null

LinkKind = Literal["task", "event", "study_block", "note"]
Content = Annotated[str, Field(max_length=200_000)]        # Markdown
TagList = Annotated[list[str], Field(max_length=20)]
MAX_TAG = 50


def _clean_title(value: str | None) -> str | None:
    """Einzeilig; ein leerer Titel ist erlaubt (neue Notiz)."""
    if value is None:
        return None
    value = " ".join(value.replace("\x00", "").split())
    if len(value) > 200:
        raise ValueError("höchstens 200 Zeichen")
    return value


def _clean_content(value: str | None) -> str | None:
    return value.replace("\x00", "") if value is not None else None


def _clean_tags(value: list[str] | None) -> list[str] | None:
    """„#Kapitel 7“ → „kapitel-7“, ohne Doppelte, Reihenfolge bleibt."""
    if value is None:
        return None
    result: list[str] = []
    for raw in value:
        tag = "-".join(raw.replace("\x00", "").replace("#", " ").lower().split())
        if len(tag) > MAX_TAG:
            raise ValueError(f"Tags dürfen höchstens {MAX_TAG} Zeichen haben")
        if tag and tag not in result:
            result.append(tag)
    return result


class NoteCreate(BaseModel):
    title: str = ""
    content: Content = ""
    pinned: bool = False
    course_id: uuid.UUID | None = None
    tags: TagList = []

    clean_title = field_validator("title")(_clean_title)
    clean_content = field_validator("content")(_clean_content)
    clean_tags = field_validator("tags")(_clean_tags)


class NoteUpdate(BaseModel):
    """Teil-Änderung; `tags` ersetzt die ganze Liste."""

    title: str | None = None
    content: Content | None = None
    pinned: bool | None = None
    course_id: uuid.UUID | None = None
    tags: TagList | None = None

    not_null = _reject_null(("title", "content", "pinned", "tags"))
    clean_title = field_validator("title")(_clean_title)
    clean_content = field_validator("content")(_clean_content)
    clean_tags = field_validator("tags")(_clean_tags)


class LinkCreate(BaseModel):
    kind: LinkKind
    target_id: uuid.UUID


class LinkTarget(BaseModel):
    """Etwas, das man verknüpfen kann."""

    kind: LinkKind
    target_id: uuid.UUID
    title: str
    at: datetime | None = None          # Beginn bzw. Fälligkeit
    recurring: bool = False
    done: bool = False


class LinkOut(LinkTarget):
    id: uuid.UUID


class NoteListItem(BaseModel):
    id: uuid.UUID
    title: str
    excerpt: str
    pinned: bool
    course_id: uuid.UUID | None
    tags: list[str]
    created_at: datetime
    updated_at: datetime


class NoteList(BaseModel):
    total: int                          # alle Notizen, unabhängig vom Filter
    pinned_total: int
    items: list[NoteListItem]


class NoteOut(BaseModel):
    id: uuid.UUID
    title: str
    content: str
    pinned: bool
    course_id: uuid.UUID | None
    tags: list[str]
    links: list[LinkOut]
    created_at: datetime
    updated_at: datetime


class TagOut(BaseModel):
    name: str
    count: int
