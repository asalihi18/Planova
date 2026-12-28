"""Rechenregeln für Routinen, ohne Datenbank. Heute = Freitag, 4.12.2026 (Woche ab Mo 30.11.)."""
from datetime import date, timedelta

from app.services.habit_stats import (
    DayStat,
    best_weekday,
    daily_streak,
    day_rate,
    is_due,
    longest_run,
    success_rate,
    weekly_streak,
)

TODAY = date(2026, 12, 4)
MONDAY = date(2026, 11, 30)
SINCE = date(2026, 6, 8)


def ago(*days: int) -> set[date]:
    return {TODAY - timedelta(days=n) for n in days}


def test_daily_streak_survives_open_today():
    assert daily_streak(ago(1, 2, 3), TODAY) == 3
    assert daily_streak(ago(0, 1, 2, 3), TODAY) == 4
    assert daily_streak(ago(2, 3), TODAY) == 0          # gestern verpasst
    assert daily_streak(set(), TODAY) == 0


def test_longest_run():
    assert longest_run(ago(0, 1, 5, 6, 7, 20)) == 3
    assert longest_run(set()) == 0


def test_weekly_streak_counts_weeks():
    start = date(2026, 11, 9)
    two_weeks = {date(2026, 11, d) for d in (16, 18, 20, 23, 24, 29)}
    # erste Woche verfehlt, zwei Wochen geschafft, laufende Woche noch offen → bleibt 2
    assert weekly_streak(two_weeks | {MONDAY}, 3, start, TODAY) == (2, 2)
    # Ziel dieser Woche erreicht → zählt sofort
    assert weekly_streak(two_weeks | ago(4, 2, 0), 3, start, TODAY) == (3, 3)
    # eine verfehlte Woche bricht die Serie, der Rekord bleibt
    assert weekly_streak(two_weeks - {date(2026, 11, 29)}, 3, start, TODAY) == (0, 1)


def test_first_week_only_expects_remaining_days():
    # Start am Samstag mit Ziel 3: zwei Tage genügen
    saturday = date(2026, 11, 28)
    assert weekly_streak({saturday, date(2026, 11, 29)}, 3, saturday, TODAY) == (1, 1)


def test_rate_only_counts_what_is_lost():
    # täglich seit Montag: Mo, Di, Do erledigt, Mi verpasst, heute offen → 3 von 4
    assert success_rate(ago(4, 3, 1), 7, MONDAY, TODAY, SINCE) == 75
    # 3× pro Woche, 2 geschafft, noch erreichbar → nichts verpasst
    assert success_rate(ago(4, 2), 3, MONDAY, TODAY, SINCE) == 100
    # heute begonnen, noch nichts erledigt → keine Aussage
    assert success_rate(set(), 7, TODAY, TODAY, SINCE) is None
    # vergangene Woche: 1 von 2, diese Woche offen
    assert success_rate({date(2026, 11, 24)}, 2, date(2026, 11, 23), TODAY, SINCE) == 50


def test_due_today():
    assert is_due(set(), 7, None, TODAY)                    # täglich
    assert is_due(ago(4, 2), 3, [1, 3, 5], TODAY)           # Freitag ist bevorzugt
    assert not is_due(ago(4, 2), 3, [1, 3, 6], TODAY)       # erst morgen
    assert not is_due(ago(4, 2, 1), 3, [1, 3, 5], TODAY)    # Ziel schon erreicht
    assert not is_due(ago(4), 3, None, TODAY)               # flexibel, 2 offen, 3 Tage Zeit
    assert is_due(set(), 3, None, TODAY)                    # jetzt jeden Tag nötig
    assert is_due(ago(4, 2, 1, 0), 3, None, TODAY)          # heute erledigt


def test_day_rate_and_best_weekday():
    days = [DayStat(TODAY - timedelta(days=n), 1 if (TODAY - timedelta(days=n)).weekday() == 2 else 0, 2)
            for n in range(21)]
    # heute ohne Haken wird nicht mitgezählt: 3 Mittwoche von 20 Tagen
    assert day_rate(days, TODAY) == 15
    assert best_weekday(days, TODAY) == (3, 50)
    assert best_weekday(days[:10], TODAY) is None            # zu wenig Verlauf
