"""Ausgabeformate der Suche über alle Bereiche."""
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

Kind = Literal["task", "event", "study_block", "note", "course", "topic", "habit"]
Area = Literal["tasks", "calendar", "notes", "courses", "habits"]


class HitCourse(BaseModel):
    id: uuid.UUID
    name: str
    color: str


class SearchHit(BaseModel):
    kind: Kind
    id: uuid.UUID
    title: str
    snippet: str | None = None          # Textstelle rund um den Treffer
    detail: str | None = None           # Ort, Thema, Vortragende, Tags bzw. passende Teilaufgaben
    course: HitCourse | None = None
    at: datetime | None = None          # Fälligkeit, Beginn (Serie: nächster Termin), Prüfung, letzte Änderung
    all_day: bool = False
    recurring: bool = False
    state: Literal["open", "done", "skipped", "archived"] = "open"


class SearchGroup(BaseModel):
    area: Area
    total: int                          # alle Treffer; `hits` enthält nur die besten
    hits: list[SearchHit]


class SearchResult(BaseModel):
    total: int
    groups: list[SearchGroup]           # Bereich mit dem besten Treffer zuerst
