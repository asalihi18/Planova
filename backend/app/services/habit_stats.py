"""Rechenregeln für Routinen – reine Funktionen ohne Datenbank.

- Täglich:      Die Streak zählt aufeinanderfolgende Tage. Heute darf noch offen sein.
- Wochenziel:   Die Streak zählt aufeinanderfolgende Wochen (Mo–So), in denen das Ziel erreicht wurde.
                Die laufende Woche bricht sie nicht, solange sie nicht vorbei ist.
- Quote:        geschafft / vorgesehen. In der laufenden Woche zählt nur als verpasst, was sich nicht
                mehr aufholen lässt.
"""
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from datetime import date, timedelta

DAY = timedelta(days=1)
WEEK = timedelta(days=7)


def week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def expected_in_week(target: int, start: date, monday: date) -> int:
    """Ziel der Woche; in der Startwoche höchstens so viele Tage, wie ab dem Start übrig waren."""
    offset = max(0, (start - monday).days)
    return min(target, max(0, 7 - offset))


def done_in_week(days: set[date], monday: date) -> int:
    return sum(1 for i in range(7) if monday + i * DAY in days)


def _mondays(first: date, last: date) -> Iterator[date]:
    monday = week_start(first)
    while monday <= last:
        yield monday
        monday += WEEK


def daily_streak(days: set[date], today: date) -> int:
    day = today if today in days else today - DAY
    n = 0
    while day in days:
        n += 1
        day -= DAY
    return n


def longest_run(days: Iterable[date]) -> int:
    best = run = 0
    previous = None
    for day in sorted(set(days)):
        run = run + 1 if previous is not None and day - previous == DAY else 1
        best = max(best, run)
        previous = day
    return best


def weekly_streak(days: set[date], target: int, start: date, today: date) -> tuple[int, int]:
    """(aktuelle, längste) Streak in Wochen."""
    run = best = 0
    current_week = week_start(today)
    for monday in _mondays(start, today):
        if done_in_week(days, monday) >= expected_in_week(target, start, monday):
            run += 1
            best = max(best, run)
        elif monday != current_week:
            run = 0
    return run, best


def days_left(days: set[date], today: date) -> int:
    """Tage dieser Woche, an denen noch etwas erledigt werden kann (heute, falls noch offen)."""
    return 6 - today.weekday() + (0 if today in days else 1)


def success_rate(days: set[date], target: int, start: date, today: date, since: date) -> int | None:
    """Anteil in Prozent ab `since` (ein Montag); None, solange noch nichts zu bewerten ist."""
    done_sum = due_sum = 0
    for monday in _mondays(max(start, since), today):
        expected = expected_in_week(target, start, monday)
        done = min(done_in_week(days, monday), expected)
        if monday == week_start(today):
            missed = max(0, expected - done - days_left(days, today))
        else:
            missed = expected - done
        done_sum += done
        due_sum += done + missed
    return round(100 * done_sum / due_sum) if due_sum else None


def is_due(days: set[date], expected: int, preferred: list[int] | None, today: date) -> bool:
    """Steht die Routine heute an? Ja, wenn das Wochenziel offen ist und heute ein bevorzugter Tag ist
    oder es ohne heute nicht mehr zu schaffen wäre. Tägliche Routinen stehen damit immer an."""
    if today in days:
        return True
    needed = expected - done_in_week(days, week_start(today))
    if needed <= 0:
        return False
    return today.isoweekday() in (preferred or []) or needed >= days_left(days, today)


@dataclass(frozen=True)
class DayStat:
    day: date
    done: int
    active: int       # Routinen, die es an diesem Tag gab

    @property
    def share(self) -> float:
        return self.done / self.active if self.active else 0.0


def day_rate(stats: list[DayStat], today: date) -> int | None:
    """Anteil der Tage mit mindestens einer erledigten Routine; heute zählt erst, wenn etwas erledigt ist."""
    rated = [s for s in stats if s.active and (s.day != today or s.done)]
    return round(100 * sum(1 for s in rated if s.done) / len(rated)) if rated else None


def best_weekday(stats: list[DayStat], today: date, min_days: int = 14) -> tuple[int, int] | None:
    """(Wochentag 1–7, Prozent) mit dem höchsten Schnitt; erst ab zwei Wochen aussagekräftig."""
    rated = [s for s in stats if s.active and (s.day != today or s.done >= s.active)]
    if len(rated) < min_days or not any(s.done for s in rated):
        return None
    averages = []
    for weekday in range(1, 8):
        shares = [s.share for s in rated if s.day.isoweekday() == weekday]
        if shares:
            averages.append((sum(shares) / len(shares), -weekday))
    share, weekday = max(averages)
    return -weekday, round(100 * share)
