"""Ein- und Ausgabeformate für den Fokus-Timer und die Lernzeit."""
import uuid
from datetime import date, timedelta
from typing import Annotated

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

MAX_LENGTH = timedelta(hours=3)


class FocusSessionCreate(BaseModel):
    """Eine ungestörte Lernstrecke. Wer pausiert, beginnt danach eine neue, so zählen Pausen nicht mit."""
    started_at: AwareDatetime
    ended_at: AwareDatetime
    planned_minutes: Annotated[int, Field(ge=1, le=180)] = 25
    completed: bool = False          # Fokus-Phase bis zum Ende durchgehalten
    course_id: uuid.UUID | None = None
    study_block_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def check_times(self):
        if self.ended_at <= self.started_at:
            raise ValueError("Ende muss nach dem Beginn liegen")
        if self.ended_at - self.started_at > MAX_LENGTH:
            raise ValueError("Höchstens 3 Stunden am Stück")
        return self


class FocusSessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    started_at: AwareDatetime
    ended_at: AwareDatetime
    planned_minutes: int
    completed: bool
    course_id: uuid.UUID | None
    study_block_id: uuid.UUID | None
    task_id: uuid.UUID | None


class CourseTime(BaseModel):
    course_id: uuid.UUID | None      # None = ohne Kurs
    week_minutes: int
    total_minutes: int


class FocusOut(BaseModel):
    today: date                      # „heute“ in der Zeitzone aus dem Profil
    week_start: date
    today_minutes: int
    today_rounds: int                # heute ganz geschaffte Fokus-Phasen
    week_minutes: int
    goal_minutes: int                # Wochenziel aus dem Profil
    days: list[int]                  # Minuten Mo … So
    courses: list[CourseTime]        # meiste Zeit in dieser Woche zuerst
    sessions: list[FocusSessionOut]  # heute, neueste zuerst
