"""Datenbankzugriff für Aufgaben. Jede Abfrage ist auf die user_id beschränkt."""
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import Select, and_, case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models import Course, Profile, Subtask, Task, Topic

PRIORITY_ORDER = case({"high": 0, "mid": 1, "low": 2}, value=Task.priority, else_=3)


@dataclass
class TaskFilter:
    """Zeitfenster sind bereits in UTC umgerechnet (siehe Service)."""

    status: str = "open"                       # open | done | all
    due_before: datetime | None = None         # offene: fällig vor …
    due_from: datetime | None = None           # offene: fällig ab …
    done_from: datetime | None = None          # erledigte: erledigt ab …
    done_before: datetime | None = None        # erledigte: erledigt vor …
    priorities: Sequence[str] = ()
    course_id: uuid.UUID | None = None
    q: str | None = None


def _with_relations(stmt: Select) -> Select:
    return stmt.options(selectinload(Task.course), selectinload(Task.subtasks))


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class TaskRepository:
    def __init__(self, db: Session, user_id: uuid.UUID):
        self.db = db
        self.user_id = user_id

    # ---------- Lesen ----------

    def get(self, task_id: uuid.UUID, *, refresh: bool = False) -> Task | None:
        stmt = _with_relations(select(Task).where(Task.id == task_id, Task.user_id == self.user_id))
        if refresh:
            stmt = stmt.execution_options(populate_existing=True)
        return self.db.scalars(stmt).one_or_none()

    def list(self, f: TaskFilter) -> list[Task]:
        stmt = _with_relations(select(Task).where(Task.user_id == self.user_id))

        open_cond = [Task.done.is_(False)]
        if f.due_before is not None:
            open_cond.append(Task.due_at < f.due_before)
        if f.due_from is not None:
            open_cond.append(Task.due_at >= f.due_from)

        done_cond = [Task.done.is_(True)]
        if f.done_from is not None:
            done_cond.append(Task.done_at >= f.done_from)
        if f.done_before is not None:
            done_cond.append(Task.done_at < f.done_before)

        if f.status == "open":
            stmt = stmt.where(*open_cond)
        elif f.status == "done":
            stmt = stmt.where(*done_cond)
        else:
            stmt = stmt.where(or_(and_(*open_cond), and_(*done_cond)))

        if f.priorities:
            stmt = stmt.where(Task.priority.in_(f.priorities))
        if f.course_id is not None:
            stmt = stmt.where(Task.course_id == f.course_id)
        if f.q:
            pattern = f"%{_escape_like(f.q.strip())}%"
            stmt = stmt.where(
                or_(Task.title.ilike(pattern, escape="\\"), Task.description.ilike(pattern, escape="\\"))
            )

        stmt = stmt.order_by(
            Task.done,
            Task.due_at.asc().nulls_last(),
            PRIORITY_ORDER,
            Task.position,
            Task.created_at,
        )
        return list(self.db.scalars(stmt))

    def counts(self, *, end_today: datetime, start_today: datetime, end_week: datetime) -> dict[str, int]:
        open_ = Task.done.is_(False)
        row = self.db.execute(
            select(
                func.count().filter(open_),
                func.count().filter(open_, Task.due_at < end_today),
                func.count().filter(open_, Task.due_at < end_week),
                func.count().filter(open_, Task.due_at < start_today),
                func.count().filter(open_, Task.priority == "high"),
            ).where(Task.user_id == self.user_id)
        ).one()
        return dict(zip(("all", "today", "week", "overdue", "high"), row, strict=True))

    def timezone(self) -> str | None:
        return self.db.scalar(select(Profile.timezone).where(Profile.id == self.user_id))

    def owns_course(self, course_id: uuid.UUID) -> bool:
        return self.db.scalar(
            select(func.count()).where(Course.id == course_id, Course.user_id == self.user_id)
        ) == 1

    def topic_course(self, topic_id: uuid.UUID) -> uuid.UUID | None:
        """Kurs eines eigenen Themas, oder None, wenn es das Thema (für diesen Nutzer) nicht gibt."""
        return self.db.scalar(
            select(Topic.course_id).where(Topic.id == topic_id, Topic.user_id == self.user_id)
        )

    def next_position(self) -> int:
        current = self.db.scalar(
            select(func.max(Task.position)).where(Task.user_id == self.user_id, Task.done.is_(False))
        )
        return (current or 0) + 1

    # ---------- Schreiben ----------

    def add(self, task: Task) -> None:
        task.user_id = self.user_id
        for sub in task.subtasks:
            sub.user_id = self.user_id
        self.db.add(task)

    def delete(self, task: Task) -> None:
        self.db.delete(task)

    def get_subtask(self, task_id: uuid.UUID, subtask_id: uuid.UUID) -> Subtask | None:
        return self.db.scalars(
            select(Subtask).where(
                Subtask.id == subtask_id, Subtask.task_id == task_id, Subtask.user_id == self.user_id
            )
        ).one_or_none()

    def flush(self) -> None:
        self.db.flush()

    def commit(self) -> None:
        self.db.commit()
