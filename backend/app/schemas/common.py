"""Ausgabeformate für Kurse und Profil (vorerst nur lesend)."""
import uuid
from decimal import Decimal

from pydantic import BaseModel, ConfigDict


class CourseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    short_name: str | None
    color: str
    semester: str | None
    ects: Decimal | None
    status: str


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    display_name: str | None
    study_program: str | None
    semester_no: int | None
    theme: str
    timezone: str
