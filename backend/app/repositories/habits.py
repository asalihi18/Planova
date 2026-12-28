"""Datenbankzugriff für Routinen. Jede Abfrage ist auf die user_id beschränkt."""
import uuid
from datetime import date

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Course, Habit, HabitLog, Profile


class HabitRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    def timezone(self) -> str | None:
        return self.db.scalar(select(Profile.timezone).where(Profile.id == self.user_id))

    def list(self) -> list[Habit]:
        return list(
            self.db.scalars(
                select(Habit).where(Habit.user_id == self.user_id).order_by(Habit.position, Habit.created_at)
            )
        )

    def get(self, habit_id: uuid.UUID) -> Habit | None:
        return self.db.scalars(select(Habit).where(Habit.id == habit_id, Habit.user_id == self.user_id)).one_or_none()

    def days_by_habit(self, until: date) -> dict[uuid.UUID, set[date]]:
        """Erledigte Tage je Routine bis einschließlich `until`."""
        result: dict[uuid.UUID, set[date]] = {}
        rows = self.db.execute(
            select(HabitLog.habit_id, HabitLog.day).where(HabitLog.user_id == self.user_id, HabitLog.day <= until)
        )
        for habit_id, day in rows:
            result.setdefault(habit_id, set()).add(day)
        return result

    def next_position(self) -> int:
        last = self.db.scalar(select(func.max(Habit.position)).where(Habit.user_id == self.user_id))
        return 0 if last is None else last + 1

    def owns_course(self, course_id: uuid.UUID) -> bool:
        return self.db.scalar(
            select(func.count()).select_from(Course).where(Course.id == course_id, Course.user_id == self.user_id)
        ) == 1

    # ---------- Schreiben ----------

    def add(self, habit: Habit) -> None:
        habit.user_id = self.user_id
        self.db.add(habit)

    def delete(self, habit: Habit) -> None:
        self.db.delete(habit)

    def log(self, habit_id: uuid.UUID, day: date) -> None:
        """Tag abhaken; doppeltes Abhaken ändert nichts."""
        self.db.execute(
            insert(HabitLog)
            .values(user_id=self.user_id, habit_id=habit_id, day=day)
            .on_conflict_do_nothing(index_elements=["habit_id", "day"])
        )

    def unlog(self, habit_id: uuid.UUID, day: date) -> None:
        self.db.execute(
            delete(HabitLog).where(
                HabitLog.user_id == self.user_id, HabitLog.habit_id == habit_id, HabitLog.day == day
            )
        )

    def commit(self) -> None:
        self.db.commit()

    def refresh(self, obj) -> None:
        self.db.refresh(obj)
