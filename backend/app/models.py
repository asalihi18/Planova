"""Datenmodell von Planova.

Jede Tabelle (außer profiles) hat eine user_id, die auf den Supabase-Login (auth.users)
verweist. Wird ein Konto gelöscht, löscht die Datenbank alle zugehörigen Daten mit.
"""
import uuid
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    Numeric,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

FALSE = text("false")
TRUE = text("true")


# ---------- Bausteine ----------

class IdMixin:
    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )


class OwnedMixin:
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("auth.users.id", ondelete="CASCADE"), index=True
    )


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


# ---------- Profil & Einstellungen ----------

class Profile(TimestampMixin, Base):
    """Ein Profil pro Konto; wird beim Registrieren automatisch angelegt (Trigger)."""
    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint("theme in ('light','dark','auto')", name="theme"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("auth.users.id", ondelete="CASCADE"), primary_key=True
    )
    display_name: Mapped[str | None] = mapped_column(String(80))
    study_program: Mapped[str | None] = mapped_column(String(120))      # z. B. Informatik
    semester_no: Mapped[int | None] = mapped_column(SmallInteger)        # z. B. 5
    ects_goal: Mapped[int] = mapped_column(SmallInteger, server_default=text("180"))
    target_grade: Mapped[Decimal | None] = mapped_column(Numeric(2, 1))  # Ziel-Schnitt, z. B. 2,0
    weekly_study_goal_minutes: Mapped[int] = mapped_column(Integer, server_default=text("900"))
    theme: Mapped[str] = mapped_column(String(10), server_default="auto")
    timezone: Mapped[str] = mapped_column(String(50), server_default="Europe/Vienna")
    notify_events_minutes: Mapped[int | None] = mapped_column(SmallInteger, server_default=text("15"))
    notify_deadlines_days: Mapped[int | None] = mapped_column(SmallInteger, server_default=text("1"))
    notify_habits_at: Mapped[time | None] = mapped_column(Time)


class ReminderState(Base):
    """Bis wann die Erinnerungen in der Glocke schon angesehen sind (gilt auf allen Geräten)."""
    __tablename__ = "reminder_state"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("auth.users.id", ondelete="CASCADE"), primary_key=True)
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


# ---------- Lernen ----------

class Course(IdMixin, OwnedMixin, TimestampMixin, Base):
    __tablename__ = "courses"
    __table_args__ = (
        CheckConstraint("status in ('active','completed','archived')", name="status"),
    )

    name: Mapped[str] = mapped_column(String(120))
    short_name: Mapped[str | None] = mapped_column(String(40))
    lecturer: Mapped[str | None] = mapped_column(String(120))            # Prof. Huber
    kind: Mapped[str | None] = mapped_column(String(40))                 # VO + UE
    color: Mapped[str] = mapped_column(String(20), server_default="bx-700")
    semester: Mapped[str | None] = mapped_column(String(20))             # WS 2026/27
    ects: Mapped[Decimal | None] = mapped_column(Numeric(4, 1))
    status: Mapped[str] = mapped_column(String(12), server_default="active")
    exam_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    exam_location: Mapped[str | None] = mapped_column(String(120))
    target_grade: Mapped[Decimal | None] = mapped_column(Numeric(2, 1))
    grade: Mapped[Decimal | None] = mapped_column(Numeric(2, 1))          # Note nach Abschluss
    position: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))


class Topic(IdMixin, OwnedMixin, TimestampMixin, Base):
    """Thema eines Kurses mit Lernstand 0 offen · 1 gelesen · 2 verstanden · 3 wiederholt."""
    __tablename__ = "topics"
    __table_args__ = (
        CheckConstraint("level between 0 and 3", name="level"),
    )

    course_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    level: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    position: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    last_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# ---------- Aufgaben ----------

class Task(IdMixin, OwnedMixin, TimestampMixin, Base):
    __tablename__ = "tasks"
    __table_args__ = (
        CheckConstraint("priority in ('high','mid','low')", name="priority"),
        Index("ix_tasks_user_due", "user_id", "due_at"),
    )

    course_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"))
    topic_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    due_all_day: Mapped[bool] = mapped_column(Boolean, server_default=FALSE)
    priority: Mapped[str] = mapped_column(String(4), server_default="mid")
    effort_minutes: Mapped[int | None] = mapped_column(Integer)            # geplanter Aufwand
    tracked_minutes: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    recurrence_rule: Mapped[str | None] = mapped_column(String(200))      # iCal-RRULE
    remind_minutes_before: Mapped[int | None] = mapped_column(Integer)
    # Spalte „In Arbeit“ im Board; bleibt beim Erledigen stehen, damit „Rückgängig“ dorthin zurückführt
    in_progress: Mapped[bool] = mapped_column(Boolean, server_default=FALSE)
    done: Mapped[bool] = mapped_column(Boolean, server_default=FALSE)
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    position: Mapped[int] = mapped_column(Integer, server_default=text("0"))

    # lazy="raise": Beziehungen müssen bewusst mitgeladen werden (selectinload), sonst Fehler
    course: Mapped["Course | None"] = relationship(lazy="raise")
    subtasks: Mapped[list["Subtask"]] = relationship(
        order_by=lambda: (Subtask.position, Subtask.created_at),
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )


class Subtask(IdMixin, OwnedMixin, Base):
    __tablename__ = "subtasks"

    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    done: Mapped[bool] = mapped_column(Boolean, server_default=FALSE)
    position: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ---------- Kalender ----------

class CalendarSource(IdMixin, OwnedMixin, TimestampMixin, Base):
    """Importierter Kalender, z. B. Uni-Kalender als .ics-Link (ohne url: hochgeladene Datei)."""
    __tablename__ = "calendar_sources"
    __table_args__ = (
        CheckConstraint("category in ('lecture','appointment','private')", name="category"),
    )

    name: Mapped[str] = mapped_column(String(80))
    url: Mapped[str | None] = mapped_column(Text)
    color: Mapped[str | None] = mapped_column(String(20))
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=TRUE)
    category: Mapped[str] = mapped_column(String(12), server_default="lecture")         # Art der neuen Termine
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))    # zuletzt gelungen
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))        # zuletzt versucht
    last_error: Mapped[str | None] = mapped_column(String(300))
    # Eigene Angaben je Titel, gelten auch für später dazukommende Termine:
    # {"VO Datenbanksysteme": {"course_id": "…", "remind_minutes_before": 30}}
    title_settings: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"), default=dict)


class Event(IdMixin, OwnedMixin, TimestampMixin, Base):
    """Termin: Lehrveranstaltung, sonstiger Termin oder privat."""
    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint("category in ('lecture','appointment','private')", name="category"),
        CheckConstraint("ends_at is null or ends_at >= starts_at", name="time_order"),
        UniqueConstraint("source_id", "external_uid", name="uq_events_source_uid"),
        Index("ix_events_user_start", "user_id", "starts_at"),
    )

    title: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(12), server_default="appointment")
    description: Mapped[str | None] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(String(200))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    all_day: Mapped[bool] = mapped_column(Boolean, server_default=FALSE)
    course_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"))
    recurrence_rule: Mapped[str | None] = mapped_column(String(200))
    remind_minutes_before: Mapped[int | None] = mapped_column(Integer)
    source_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("calendar_sources.id", ondelete="CASCADE")
    )
    external_uid: Mapped[str | None] = mapped_column(String(255))       # UID aus der .ics-Datei


class StudyBlock(IdMixin, OwnedMixin, TimestampMixin, Base):
    """Geplanter Lernblock im Kalender."""
    __tablename__ = "study_blocks"
    __table_args__ = (
        CheckConstraint("status in ('planned','done','skipped')", name="status"),
        CheckConstraint("ends_at >= starts_at", name="time_order"),
        Index("ix_study_blocks_user_start", "user_id", "starts_at"),
    )

    title: Mapped[str] = mapped_column(String(200))
    course_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"))
    topic_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"))
    task_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("tasks.id", ondelete="SET NULL"))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    pomodoros_planned: Mapped[int | None] = mapped_column(SmallInteger)
    status: Mapped[str] = mapped_column(String(8), server_default="planned")
    recurrence_rule: Mapped[str | None] = mapped_column(String(200))


class FocusSession(IdMixin, OwnedMixin, Base):
    """Tatsächlich gelernte Zeit aus dem Fokus-Timer (Grundlage für „Lernzeit“)."""
    __tablename__ = "focus_sessions"
    __table_args__ = (
        Index("ix_focus_sessions_user_start", "user_id", "started_at"),
    )

    course_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"))
    study_block_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("study_blocks.id", ondelete="SET NULL"))
    task_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("tasks.id", ondelete="SET NULL"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    planned_minutes: Mapped[int] = mapped_column(SmallInteger, server_default=text("25"))
    completed: Mapped[bool] = mapped_column(Boolean, server_default=FALSE)


# ---------- Notizen ----------

class Note(IdMixin, OwnedMixin, TimestampMixin, Base):
    __tablename__ = "notes"

    title: Mapped[str] = mapped_column(String(200), server_default="")
    content: Mapped[str] = mapped_column(Text, server_default="")       # Markdown
    pinned: Mapped[bool] = mapped_column(Boolean, server_default=FALSE)
    course_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"))


class NoteImage(IdMixin, OwnedMixin, Base):
    """Bild in einer Notiz. Der Text verweist mit ![Beschreibung](planova:<id>) darauf."""
    __tablename__ = "note_images"

    mime: Mapped[str] = mapped_column(String(20))
    size: Mapped[int] = mapped_column(Integer)                           # Bytes
    data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    # Seit wann keine Notiz mehr darauf verweist. Erst nach einer Woche wird gelöscht, damit
    # „Rückgängig“ im Editor das Bild zurückbringt.
    unused_since: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Tag(IdMixin, OwnedMixin, Base):
    __tablename__ = "tags"
    __table_args__ = (UniqueConstraint("user_id", "name", name="uq_tags_user_name"),)

    name: Mapped[str] = mapped_column(String(50))
    color: Mapped[str | None] = mapped_column(String(20))


class NoteTag(OwnedMixin, Base):
    __tablename__ = "note_tags"

    note_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"), primary_key=True)
    tag_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True)


class NoteLink(IdMixin, OwnedMixin, Base):
    """Verknüpfung einer Notiz mit genau einem Ziel: Aufgabe, Termin, Lernblock oder Notiz."""
    __tablename__ = "note_links"
    __table_args__ = (
        CheckConstraint(
            "num_nonnulls(task_id, event_id, study_block_id, linked_note_id) = 1", name="one_target"
        ),
    )

    note_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"), index=True)
    task_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"))
    event_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    study_block_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("study_blocks.id", ondelete="CASCADE"))
    linked_note_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("notes.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# ---------- Routinen ----------

class Habit(IdMixin, OwnedMixin, TimestampMixin, Base):
    __tablename__ = "habits"
    __table_args__ = (
        CheckConstraint("frequency in ('daily','weekly')", name="frequency"),
        CheckConstraint("target_per_week between 1 and 7", name="target"),
    )

    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(String(200))         # z. B. 20 Seiten
    frequency: Mapped[str] = mapped_column(String(8), server_default="daily")
    target_per_week: Mapped[int] = mapped_column(SmallInteger, server_default=text("7"))
    preferred_days: Mapped[list[int] | None] = mapped_column(ARRAY(SmallInteger))  # 1 = Mo … 7 = So
    remind_at: Mapped[time | None] = mapped_column(Time)
    remind_enabled: Mapped[bool] = mapped_column(Boolean, server_default=FALSE)
    course_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("courses.id", ondelete="SET NULL"))
    position: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class HabitLog(IdMixin, OwnedMixin, Base):
    """Ein Eintrag pro erledigtem Tag; Streaks werden daraus berechnet."""
    __tablename__ = "habit_logs"
    __table_args__ = (UniqueConstraint("habit_id", "day", name="uq_habit_logs_habit_day"),)

    habit_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("habits.id", ondelete="CASCADE"))
    day: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
