"""Datenbankzugriff für die Lernzeit. Jede Abfrage ist auf die user_id beschränkt."""
import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Course, FocusSession, Profile, StudyBlock, Task

SECONDS = func.extract("epoch", FocusSession.ended_at - FocusSession.started_at)


class FocusRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    def profile(self) -> tuple[str | None, int]:
        """Zeitzone und Wochenziel in Minuten"""
        row = self.db.execute(
            select(Profile.timezone, Profile.weekly_study_goal_minutes).where(Profile.id == self.user_id)
        ).one_or_none()
        return (row[0], row[1]) if row else (None, 900)

    def since(self, start: datetime) -> list[FocusSession]:
        return list(
            self.db.scalars(
                select(FocusSession)
                .where(
                    FocusSession.user_id == self.user_id,
                    FocusSession.started_at >= start,
                    FocusSession.ended_at.is_not(None),
                )
                .order_by(FocusSession.started_at.desc())
            )
        )

    def seconds_by_course(self) -> dict[uuid.UUID | None, float]:
        rows = self.db.execute(
            select(FocusSession.course_id, func.sum(SECONDS))
            .where(FocusSession.user_id == self.user_id, FocusSession.ended_at.is_not(None))
            .group_by(FocusSession.course_id)
        )
        return {course_id: float(seconds) for course_id, seconds in rows}

    def task_seconds(self, task_id: uuid.UUID) -> float:
        total = self.db.scalar(
            select(func.sum(SECONDS)).where(FocusSession.user_id == self.user_id, FocusSession.task_id == task_id)
        )
        return float(total or 0)

    # ---------- Einzelne Einträge ----------

    def get(self, session_id: uuid.UUID) -> FocusSession | None:
        return self.db.scalars(
            select(FocusSession).where(FocusSession.id == session_id, FocusSession.user_id == self.user_id)
        ).one_or_none()

    def started_at(self, start: datetime) -> FocusSession | None:
        return self.db.scalars(
            select(FocusSession)
            .where(FocusSession.user_id == self.user_id, FocusSession.started_at == start)
            .limit(1)
        ).one_or_none()

    def owns_course(self, course_id: uuid.UUID) -> bool:
        return self.db.scalar(
            select(func.count()).select_from(Course).where(Course.id == course_id, Course.user_id == self.user_id)
        ) == 1

    def get_block(self, block_id: uuid.UUID) -> StudyBlock | None:
        return self.db.scalars(
            select(StudyBlock).where(StudyBlock.id == block_id, StudyBlock.user_id == self.user_id)
        ).one_or_none()

    def get_task(self, task_id: uuid.UUID) -> Task | None:
        return self.db.scalars(select(Task).where(Task.id == task_id, Task.user_id == self.user_id)).one_or_none()

    # ---------- Schreiben ----------

    def lock(self) -> None:
        """Lässt pro Konto nur ein Speichern gleichzeitig zu (gilt bis zum Commit)."""
        self.db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"focus:{self.user_id}", 0))))

    def add(self, session: FocusSession) -> None:
        session.user_id = self.user_id
        self.db.add(session)
        self.db.flush()

    def delete(self, session: FocusSession) -> None:
        self.db.delete(session)
        self.db.flush()

    def commit(self) -> None:
        self.db.commit()

    def refresh(self, obj) -> None:
        self.db.refresh(obj)
