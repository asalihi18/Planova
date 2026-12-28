"""Fachlogik für Erinnerungen.

Erinnerungen werden nicht gespeichert, sondern bei jeder Abfrage aus Terminen, Lernblöcken, Fristen und
Routinen berechnet. Darum verschwinden sie von selbst, sobald etwas erledigt, verschoben oder vorbei ist.
"""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.errors import NotFoundError
from app.models import Profile, StudyBlock, Task
from app.repositories.reminders import ReminderRepository
from app.schemas.calendar import EventOccurrence
from app.schemas.reminders import ReminderOut, RemindersOut
from app.services.calendar import CalendarService
from app.services.habits import HabitService
from app.services.tasks import DEFAULT_TZ

AHEAD = timedelta(days=1)            # so weit im Voraus kennt die App die nächsten Erinnerungen
MAX_LEAD = timedelta(days=28)        # früheste mögliche Erinnerung (siehe schemas.tasks.Reminder)
KEEP_OVERDUE = timedelta(days=7)     # so lange bleiben verpasste Fristen in der Liste
MORNING = time(9)                    # ganztägige Einträge und „x Tage vorher“
OFF = -1


class ReminderService:
    def __init__(self, repo: ReminderRepository, calendar: CalendarService, habits: HabitService, now: datetime):
        self.repo = repo
        self.calendar = calendar
        self.habits = habits
        self.now = now

    def overview(self) -> RemindersOut:
        profile = self.repo.profile()
        if profile is None:
            raise NotFoundError("Profil")
        try:
            tz = ZoneInfo(profile.timezone or DEFAULT_TZ)
        except (ZoneInfoNotFoundError, ValueError):
            tz = ZoneInfo(DEFAULT_TZ)

        data = self.calendar.range(self.now - KEEP_OVERDUE, self.now + AHEAD + MAX_LEAD)
        found = [self._event(e, profile, tz) for e in data["events"]]
        found += [self._block(b, profile) for b in data["study_blocks"]]
        found += [self._task(t, profile, tz) for t in data["deadlines"]]
        found += self._habits(profile, tz)
        items = [
            r for r in found
            if r is not None and r.remind_at <= self.now + AHEAD and (r.until is None or r.until > self.now)
        ]
        items.sort(key=lambda r: (r.remind_at, r.at, r.title))
        return RemindersOut(today=self.now.astimezone(tz).date(), seen_at=self.repo.seen_at(), items=items)

    def mark_seen(self) -> datetime:
        self.repo.mark_seen(self.now)
        return self.now

    # ---------- Termine und Lernblöcke ----------

    def _event(self, event: EventOccurrence, profile: Profile, tz: ZoneInfo) -> ReminderOut | None:
        own = event.remind_minutes_before
        lead = profile.notify_events_minutes if own is None else own
        if lead is None or lead == OFF:
            return None
        if event.all_day:
            day = event.starts_at.astimezone(tz).date()
            last = event.ends_at.astimezone(tz).date() if event.ends_at else day
            start, until = _at(day, MORNING, tz), _at(last + timedelta(days=1), time(), tz)
            lead = own or 0            # „15 Minuten vorher“ ergibt ohne Uhrzeit keinen Sinn
        else:
            start = event.starts_at
            until = event.ends_at or start + timedelta(hours=1)
        return ReminderOut(
            kind="event", id=event.id, title=event.title, detail=event.location,
            remind_at=start - timedelta(minutes=lead), at=event.starts_at, until=until, all_day=event.all_day,
        )

    def _block(self, block: StudyBlock, profile: Profile) -> ReminderOut | None:
        if block.status != "planned" or profile.notify_events_minutes is None:
            return None
        return ReminderOut(
            kind="block", id=block.id, title=block.title, detail=None,
            remind_at=block.starts_at - timedelta(minutes=profile.notify_events_minutes),
            at=block.starts_at, until=block.ends_at, all_day=False,
        )

    # ---------- Fristen ----------

    def _task(self, task: Task, profile: Profile, tz: ZoneInfo) -> ReminderOut | None:
        own, days = task.remind_minutes_before, profile.notify_deadlines_days
        if task.done or own == OFF or (own is None and days is None):
            return None
        day = task.due_at.astimezone(tz).date()
        if own is not None:
            due = _at(day, MORNING, tz) if task.due_all_day else task.due_at
            remind_at = due - timedelta(minutes=own)
        else:
            # Morgens statt genau x·24 Stunden vorher: Fristen um 23:59 sollen nicht nachts erinnern
            remind_at = min(_at(day - timedelta(days=days), MORNING, tz), task.due_at - timedelta(hours=1))
        return ReminderOut(
            kind="task", id=task.id, title=task.title, detail=None,
            remind_at=remind_at, at=task.due_at, until=None, all_day=task.due_all_day,
        )

    # ---------- Routinen ----------

    def _habits(self, profile: Profile, tz: ZoneInfo) -> list[ReminderOut]:
        """Mit eigener Uhrzeit einzeln, alle anderen gesammelt zur Uhrzeit aus den Einstellungen."""
        if profile.notify_habits_at is None:
            return []
        view = self.habits.overview()
        until = _at(view.today + timedelta(days=1), time(), tz)

        def reminder(at: time, title: str, habit_id=None, detail: str | None = None) -> ReminderOut:
            moment = _at(view.today, at, tz)
            return ReminderOut(
                kind="habit", id=habit_id, title=title, detail=detail,
                remind_at=moment, at=moment, until=until, all_day=False,
            )

        todo = [h for h in view.habits if h.due_today and not h.done_today]
        rest = [h for h in todo if h.remind_at is None]
        result = [reminder(h.remind_at, h.title, h.id, h.description) for h in todo if h.remind_at is not None]
        if len(rest) == 1:
            result.append(reminder(profile.notify_habits_at, rest[0].title, rest[0].id, rest[0].description))
        elif rest:
            names = ", ".join(h.title for h in rest)
            result.append(reminder(profile.notify_habits_at, f"{len(rest)} Routinen offen", detail=names))
        return result


def _at(day: date, clock: time, tz: ZoneInfo) -> datetime:
    return datetime.combine(day, clock, tzinfo=tz)
