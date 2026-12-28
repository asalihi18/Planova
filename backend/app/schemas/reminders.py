"""Ausgabeformate für Erinnerungen."""
import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel


class ReminderOut(BaseModel):
    kind: Literal["event", "block", "task", "habit"]
    id: uuid.UUID | None             # None = mehrere Routinen zusammengefasst
    title: str
    detail: str | None               # Ort bzw. Namen der Routinen
    remind_at: datetime
    at: datetime                     # Beginn bzw. Frist
    until: datetime | None           # danach ist die Erinnerung hinfällig
    all_day: bool


class RemindersOut(BaseModel):
    today: date                      # in der Zeitzone aus dem Profil, zum Abhaken von Routinen
    seen_at: datetime | None
    items: list[ReminderOut]         # fällige und die der nächsten 24 Stunden, nach Zeitpunkt


class SeenOut(BaseModel):
    seen_at: datetime
