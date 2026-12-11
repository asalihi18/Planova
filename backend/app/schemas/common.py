"""Ausgabeformat für das eigene Profil."""
import uuid

from pydantic import BaseModel, ConfigDict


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
