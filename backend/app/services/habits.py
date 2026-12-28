"""Fachlogik für Routinen: Übersicht zusammenstellen, abhaken, archivieren."""
import uuid
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.errors import InvalidReferenceError, NotFoundError
from app.models import Habit
from app.repositories.habits import HabitRepository
from app.schemas.habits import HabitCreate, HabitOut, HabitsOut, HabitSummary, HabitUpdate, HeatDay
from app.services import habit_stats as stats
from app.services.tasks import DEFAULT_TZ

HEAT_WEEKS = 26


class HabitService:
    def __init__(self, repo: HabitRepository, now: datetime):
        self.repo = repo
        self.now = now
        self._zone: ZoneInfo | None = None

    def _tz(self) -> ZoneInfo:
        if self._zone is None:
            try:
                self._zone = ZoneInfo(self.repo.timezone() or DEFAULT_TZ)
            except (ZoneInfoNotFoundError, ValueError):
                self._zone = ZoneInfo(DEFAULT_TZ)
        return self._zone

    def _today(self) -> date:
        return self.now.astimezone(self._tz()).date()

    # ---------- Übersicht ----------

    def overview(self) -> HabitsOut:
        today = self._today()
        monday = stats.week_start(today)
        since = monday - timedelta(weeks=HEAT_WEEKS - 1)
        logs = self.repo.days_by_habit(today)
        rows = [(h, logs.get(h.id, set())) for h in self.repo.list()]

        views = [self._view(h, days, today, since) for h, days in rows]
        active = [v for v in views if not v.archived]

        # Lebensdauer jeder Routine, damit alte Tage nicht an neuen Routinen gemessen werden
        spans = [(v.start, self._archived_day(h), days) for v, (h, days) in zip(views, rows, strict=True)]
        heat = []
        for i in range((today - since).days + 1):
            day = since + timedelta(days=i)
            done = sum(1 for _, _, days in spans if day in days)
            existing = sum(1 for start, end, _ in spans if start <= day and (end is None or day < end))
            heat.append(stats.DayStat(day, done, max(existing, done)))

        all_days = set().union(*logs.values()) if logs else set()
        best = stats.best_weekday(heat, today)
        return HabitsOut(
            today=today,
            week_start=monday,
            due_today=sum(1 for v in active if v.due_today),
            done_today=sum(1 for v in active if v.done_today),
            habits=active,
            archived=[v for v in views if v.archived],
            summary=HabitSummary(
                streak=stats.daily_streak(all_days, today),
                best_streak=stats.longest_run(all_days),
                days_done=sorted(d for d in all_days if monday <= d <= today),
                week_done=sum(min(len(v.week_done), v.week_expected) for v in active),
                week_expected=sum(v.week_expected for v in active),
                day_rate=stats.day_rate(heat, today),
                best_weekday=best[0] if best else None,
                best_weekday_rate=best[1] if best else None,
            ),
            heat=[HeatDay(day=s.day, done=s.done, active=s.active) for s in heat],
        )

    def _archived_day(self, habit: Habit) -> date | None:
        return habit.archived_at.astimezone(self._tz()).date() if habit.archived_at else None

    def _view(self, habit: Habit, days: set[date], today: date, since: date) -> HabitOut:
        monday = stats.week_start(today)
        # Nachgetragene Tage vor dem Anlegen zählen mit
        start = min([habit.created_at.astimezone(self._tz()).date(), today, *days])
        target = habit.target_per_week
        expected = stats.expected_in_week(target, start, monday)
        if habit.frequency == "daily":
            streak, best = stats.daily_streak(days, today), stats.longest_run(days)
        else:
            streak, best = stats.weekly_streak(days, target, start, today)
        archived = habit.archived_at is not None
        return HabitOut(
            id=habit.id,
            title=habit.title,
            description=habit.description,
            frequency=habit.frequency,
            target_per_week=target,
            preferred_days=habit.preferred_days,
            remind_at=habit.remind_at,
            course_id=habit.course_id,
            archived=archived,
            start=start,
            week_done=sorted(d for d in days if monday <= d <= today),
            week_expected=expected,
            due_today=not archived and stats.is_due(days, expected, habit.preferred_days, today),
            done_today=today in days,
            streak=streak,
            best_streak=best,
            rate=stats.success_rate(days, target, start, today, since),
        )

    # ---------- Anlegen, ändern, löschen ----------

    def _get_or_404(self, habit_id: uuid.UUID) -> Habit:
        habit = self.repo.get(habit_id)
        if habit is None:
            raise NotFoundError("Routine")
        return habit

    def _check_course(self, course_id: uuid.UUID | None) -> None:
        if course_id is not None and not self.repo.owns_course(course_id):
            raise InvalidReferenceError("course_id", "Kurs nicht gefunden")

    def _single(self, habit: Habit) -> HabitOut:
        today = self._today()
        since = stats.week_start(today) - timedelta(weeks=HEAT_WEEKS - 1)
        return self._view(habit, self.repo.days_by_habit(today).get(habit.id, set()), today, since)

    def create(self, data: HabitCreate) -> HabitOut:
        self._check_course(data.course_id)
        values = data.model_dump()
        if data.frequency == "daily":
            values |= {"target_per_week": 7, "preferred_days": None}
        habit = Habit(**values, position=self.repo.next_position())
        self.repo.add(habit)
        self.repo.commit()
        self.repo.refresh(habit)
        return self._single(habit)

    def update(self, habit_id: uuid.UUID, data: HabitUpdate) -> HabitOut:
        habit = self._get_or_404(habit_id)
        changes = data.model_dump(exclude_unset=True)
        if "course_id" in changes:
            self._check_course(changes["course_id"])
        if "archived" in changes:
            archived = changes.pop("archived")
            if archived != (habit.archived_at is not None):
                changes["archived_at"] = self.now if archived else None
        if changes.get("frequency", habit.frequency) == "daily":
            changes |= {"target_per_week": 7, "preferred_days": None}
        for field, value in changes.items():
            setattr(habit, field, value)
        self.repo.commit()
        self.repo.refresh(habit)
        return self._single(habit)

    def delete(self, habit_id: uuid.UUID) -> None:
        self.repo.delete(self._get_or_404(habit_id))
        self.repo.commit()

    # ---------- Abhaken ----------

    def set_day(self, habit_id: uuid.UUID, day: date, done: bool) -> HabitOut:
        habit = self._get_or_404(habit_id)
        if day > self._today():
            raise InvalidReferenceError("day", "Tage in der Zukunft lassen sich nicht abhaken")
        if done:
            self.repo.log(habit.id, day)
        else:
            self.repo.unlog(habit.id, day)
        self.repo.commit()
        self.repo.refresh(habit)
        return self._single(habit)
