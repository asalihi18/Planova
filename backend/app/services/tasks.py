"""Fachlogik für Aufgaben: Zeitfenster, Prüfungen, Erledigen und Wiederholungen."""
import uuid
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dateutil.rrule import rrulestr

from app.errors import InvalidReferenceError, NotFoundError
from app.models import Subtask, Task
from app.repositories.tasks import TaskFilter, TaskRepository
from app.schemas.tasks import SubtaskCreate, SubtaskUpdate, TaskCreate, TaskUpdate

DEFAULT_TZ = "Europe/Vienna"


@dataclass(frozen=True)
class Periods:
    """Tages- und Wochengrenzen in der Zeitzone des Nutzers (Woche = Mo bis So)."""

    start_today: datetime
    end_today: datetime
    start_week: datetime
    end_week: datetime

    @classmethod
    def at(cls, now: datetime, tz: ZoneInfo) -> "Periods":
        today = now.astimezone(tz).date()
        monday = today - timedelta(days=today.weekday())

        def midnight(day) -> datetime:
            return datetime.combine(day, time.min, tzinfo=tz)

        return cls(
            start_today=midnight(today),
            end_today=midnight(today + timedelta(days=1)),
            start_week=midnight(monday),
            end_week=midnight(monday + timedelta(days=7)),
        )


class TaskService:
    def __init__(self, repo: TaskRepository, now: datetime):
        self.repo = repo
        self.now = now

    # ---------- Hilfen ----------

    def _tz(self) -> ZoneInfo:
        try:
            return ZoneInfo(self.repo.timezone() or DEFAULT_TZ)
        except (ZoneInfoNotFoundError, ValueError):
            return ZoneInfo(DEFAULT_TZ)

    def _periods(self) -> Periods:
        return Periods.at(self.now, self._tz())

    def _get_or_404(self, task_id: uuid.UUID) -> Task:
        task = self.repo.get(task_id)
        if task is None:
            raise NotFoundError("Aufgabe")
        return task

    def _reload(self, task_id: uuid.UUID) -> Task:
        """Nach dem Speichern frisch laden (Zeitstempel, Kurs, Unteraufgaben)."""
        task = self.repo.get(task_id, refresh=True)
        assert task is not None
        return task

    def _check_refs(self, course_id: uuid.UUID | None, topic_id: uuid.UUID | None) -> uuid.UUID | None:
        """Prüft, dass Kurs und Thema dem Nutzer gehören. Gibt den passenden Kurs zurück."""
        if course_id is not None and not self.repo.owns_course(course_id):
            raise InvalidReferenceError("course_id", "Kurs nicht gefunden")
        if topic_id is not None:
            topic_course = self.repo.topic_course(topic_id)
            if topic_course is None:
                raise InvalidReferenceError("topic_id", "Thema nicht gefunden")
            if course_id is None:
                return topic_course
            if topic_course != course_id:
                raise InvalidReferenceError("topic_id", "Thema gehört zu einem anderen Kurs")
        return course_id

    # ---------- Lesen ----------

    def list(
        self,
        *,
        view: str = "all",
        status: str = "open",
        priorities: list[str] | None = None,
        course_id: uuid.UUID | None = None,
        q: str | None = None,
    ) -> list[Task]:
        f = TaskFilter(status=status, priorities=priorities or (), course_id=course_id, q=q)
        if view != "all":
            p = self._periods()
            if view == "today":
                f.due_before, f.done_from, f.done_before = p.end_today, p.start_today, p.end_today
            elif view == "week":
                f.due_before, f.done_from, f.done_before = p.end_week, p.start_week, p.end_week
            elif view == "overdue":
                f.due_before, f.status = p.start_today, "open"
        return self.repo.list(f)

    def counts(self) -> dict[str, int]:
        p = self._periods()
        return self.repo.counts(end_today=p.end_today, start_today=p.start_today, end_week=p.end_week)

    def get(self, task_id: uuid.UUID) -> Task:
        return self._get_or_404(task_id)

    # ---------- Schreiben ----------

    def create(self, data: TaskCreate) -> Task:
        course_id = self._check_refs(data.course_id, data.topic_id)
        task = Task(
            title=data.title,
            description=data.description,
            due_at=data.due_at,
            due_all_day=data.due_all_day,
            priority=data.priority,
            course_id=course_id,
            topic_id=data.topic_id,
            effort_minutes=data.effort_minutes,
            recurrence_rule=data.recurrence_rule,
            remind_minutes_before=data.remind_minutes_before,
            position=self.repo.next_position(),
            subtasks=[Subtask(title=t.strip(), position=i) for i, t in enumerate(data.subtasks)],
        )
        self.repo.add(task)
        self.repo.commit()
        return self._reload(task.id)

    def update(self, task_id: uuid.UUID, data: TaskUpdate) -> Task:
        task = self._get_or_404(task_id)
        changes = data.model_dump(exclude_unset=True)

        if "course_id" in changes or "topic_id" in changes:
            course_id = changes.get("course_id", task.course_id)
            topic_id = changes.get("topic_id", task.topic_id)
            # Kurs gewechselt oder entfernt → altes Thema passt nicht mehr
            if "course_id" in changes and "topic_id" not in changes and course_id != task.course_id:
                topic_id = None
            changes["course_id"] = self._check_refs(course_id, topic_id)
            changes["topic_id"] = topic_id

        for field, value in changes.items():
            setattr(task, field, value)
        self.repo.commit()
        return self._reload(task.id)

    def complete(self, task_id: uuid.UUID) -> tuple[Task, Task | None]:
        """Erledigt eine Aufgabe. Wiederkehrende Aufgaben bekommen eine neue Aufgabe zum nächsten Termin;
        die Wiederholung wandert dabei auf die neue Aufgabe."""
        task = self._get_or_404(task_id)
        if task.done:
            return task, None

        task.done = True
        task.done_at = self.now
        follow_up = self._next_occurrence(task)
        if follow_up is not None:
            task.recurrence_rule = None
            self.repo.add(follow_up)
        self.repo.commit()
        return self._reload(task.id), (self._reload(follow_up.id) if follow_up else None)

    def reopen(self, task_id: uuid.UUID) -> Task:
        task = self._get_or_404(task_id)
        task.done = False
        task.done_at = None
        self.repo.commit()
        return self._reload(task.id)

    def move(self, task_id: uuid.UUID, status: str) -> tuple[Task, Task | None]:
        """Verschiebt eine Aufgabe im Board; „done“ verhält sich genau wie Erledigen."""
        if status == "done":
            return self.complete(task_id)
        task = self._get_or_404(task_id)
        task.done = False
        task.done_at = None
        task.in_progress = status == "doing"
        self.repo.commit()
        return self._reload(task.id), None

    def delete(self, task_id: uuid.UUID) -> None:
        self.repo.delete(self._get_or_404(task_id))
        self.repo.commit()

    def _next_occurrence(self, task: Task) -> Task | None:
        if not task.recurrence_rule or task.due_at is None:
            return None
        tz = self._tz()
        # In Ortszeit rechnen, damit 9:00 auch nach der Zeitumstellung 9:00 bleibt
        local_due = task.due_at.astimezone(tz).replace(tzinfo=None)
        try:
            nxt = rrulestr(task.recurrence_rule, dtstart=local_due).after(local_due)
        except (ValueError, TypeError):
            return None
        if nxt is None:  # Serie ist zu Ende (UNTIL/COUNT)
            return None
        return Task(
            title=task.title,
            description=task.description,
            due_at=nxt.replace(tzinfo=tz),
            due_all_day=task.due_all_day,
            priority=task.priority,
            course_id=task.course_id,
            topic_id=task.topic_id,
            effort_minutes=task.effort_minutes,
            recurrence_rule=task.recurrence_rule,
            remind_minutes_before=task.remind_minutes_before,
            position=task.position,
            subtasks=[Subtask(title=s.title, position=s.position) for s in task.subtasks],
        )

    # ---------- Unteraufgaben ----------

    def add_subtask(self, task_id: uuid.UUID, data: SubtaskCreate) -> Task:
        task = self._get_or_404(task_id)
        position = max((s.position for s in task.subtasks), default=-1) + 1
        task.subtasks.append(Subtask(title=data.title, position=position, user_id=self.repo.user_id))
        self.repo.commit()
        return self._reload(task.id)

    def update_subtask(self, task_id: uuid.UUID, subtask_id: uuid.UUID, data: SubtaskUpdate) -> Task:
        sub = self.repo.get_subtask(task_id, subtask_id)
        if sub is None:
            raise NotFoundError("Unteraufgabe")
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(sub, field, value)
        self.repo.commit()
        return self._reload(task_id)

    def delete_subtask(self, task_id: uuid.UUID, subtask_id: uuid.UUID) -> Task:
        sub = self.repo.get_subtask(task_id, subtask_id)
        if sub is None:
            raise NotFoundError("Unteraufgabe")
        self.repo.db.delete(sub)
        self.repo.commit()
        return self._reload(task_id)
