"""Tests für Erinnerungen. „Jetzt“ ist Fr 4.12.2026, 11:50 Uhr."""
from datetime import datetime

import pytest

from tests.conftest import VIENNA, local


def items(api, title: str | None = None) -> list[dict]:
    r = api.client.get("/reminders")
    assert r.status_code == 200, r.text
    return [i for i in r.json()["items"] if title is None or i["title"] == title]


def when(item: dict) -> str:
    return datetime.fromisoformat(item["remind_at"]).astimezone(VIENNA).strftime("%d.%m. %H:%M")


def event(api, start, end=None, **body):
    r = api.client.post("/events", json={"title": "VO", "starts_at": start, "ends_at": end, **body})
    assert r.status_code == 201, r.text
    return r.json()


def settings(api, **body):
    r = api.client.patch("/me", json=body)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- Termine und Lernblöcke ----------

def test_event_uses_default_from_settings(api):
    event(api, local(4, 14), local(4, 15), location="HS 3")
    [item] = items(api)
    assert (item["kind"], item["detail"], when(item)) == ("event", "HS 3", "04.12. 13:45")
    settings(api, notify_events_minutes=60)
    assert when(items(api)[0]) == "04.12. 13:00"
    settings(api, notify_events_minutes=None)
    assert items(api) == []


def test_own_reminder_beats_settings(api):
    settings(api, notify_events_minutes=None)
    event(api, local(5, 10), title="Mit", remind_minutes_before=1440)
    assert [when(i) for i in items(api)] == ["04.12. 10:00"]
    settings(api, notify_events_minutes=15)
    event(api, local(4, 13), title="Ohne", remind_minutes_before=-1)
    assert items(api, "Ohne") == []


def test_far_event_with_long_lead_is_found(api):
    event(api, local(1, 9, month=1).replace("2026", "2027"), remind_minutes_before=40_320)
    assert [when(i) for i in items(api)] == ["04.12. 09:00"]


def test_running_event_stays_until_it_ends(api):
    event(api, local(4, 11), local(4, 12), title="Läuft")
    event(api, local(4, 9), local(4, 10), title="Vorbei")
    assert [i["title"] for i in items(api)] == ["Läuft"]


def test_series_reminds_of_next_occurrence_only(api):
    event(api, local(27, 14, month=11), local(27, 15, month=11), recurrence_rule="FREQ=WEEKLY")
    assert [when(i) for i in items(api)] == ["04.12. 13:45"]


def test_all_day_event_reminds_in_the_morning(api):
    event(api, local(5, 0), all_day=True)
    assert when(items(api)[0]) == "05.12. 09:00"


def test_event_too_far_away_is_not_listed(api):
    event(api, local(5, 14))
    assert items(api) == []


def test_study_block_only_while_planned(api):
    r = api.client.post("/study-blocks", json={"title": "Graphen", "starts_at": local(4, 15), "ends_at": local(4, 16)})
    block = r.json()
    assert [(i["kind"], when(i)) for i in items(api)] == [("block", "04.12. 14:45")]
    api.client.patch(f"/study-blocks/{block['id']}", json={"status": "done"})
    assert items(api) == []


# ---------- Fristen ----------

def test_deadline_reminds_in_the_morning_days_before(api):
    api.task(title="Abgabe", due_at=local(5, 23, 59))
    assert when(items(api)[0]) == "04.12. 09:00"
    settings(api, notify_deadlines_days=0)
    assert when(items(api)[0]) == "05.12. 09:00"


def test_early_deadline_reminds_before_it_is_due(api):
    settings(api, notify_deadlines_days=0)
    api.task(due_at=local(5, 8))
    assert when(items(api)[0]) == "05.12. 07:00"


def test_own_task_reminder_and_none(api):
    api.task(title="Eigene", due_at=local(4, 18), remind_minutes_before=60)
    api.task(title="Ganztags", due_at=local(5, 23, 59), due_all_day=True, remind_minutes_before=1440)
    api.task(title="Keine", due_at=local(4, 18), remind_minutes_before=-1)
    assert {i["title"]: when(i) for i in items(api)} == {"Eigene": "04.12. 17:00", "Ganztags": "04.12. 09:00"}


def test_overdue_task_stays_until_done(api):
    task = api.task(title="Überfällig", due_at=local(2, 12))
    api.task(title="Uralt", due_at=local(20, 12, month=11))
    assert [i["title"] for i in items(api)] == ["Überfällig"]
    api.client.post(f"/tasks/{task['id']}/complete")
    assert items(api) == []


# ---------- Routinen ----------

def test_habits_are_off_by_default_and_grouped(api):
    for title in ("Lesen", "Vokabeln"):
        api.client.post("/habits", json={"title": title})
    laufen = api.client.post("/habits", json={"title": "Laufen", "remind_at": "07:00"}).json()
    assert items(api) == []
    settings(api, notify_habits_at="20:00")
    assert [(i["title"], i["detail"], when(i)) for i in items(api)] == [
        ("Laufen", None, "04.12. 07:00"),
        ("2 Routinen offen", "Lesen, Vokabeln", "04.12. 20:00"),
    ]
    api.client.put(f"/habits/{laufen['id']}/days/2026-12-04")
    assert [i["title"] for i in items(api)] == ["2 Routinen offen"]


def test_single_open_habit_keeps_its_name(api):
    settings(api, notify_habits_at="20:00")
    habit = api.client.post("/habits", json={"title": "Lesen"}).json()
    assert [(i["title"], i["id"]) for i in items(api)] == [("Lesen", habit["id"])]


# ---------- Allgemein ----------

def test_sorted_by_time_and_only_own(api):
    api.task(title="Spät", due_at=local(4, 18), remind_minutes_before=0)
    event(api, local(4, 13), title="Früh")
    event(api.as_user(api.user_b), local(4, 13), title="Von Ben")
    assert [i["title"] for i in items(api.as_user(api.user_a))] == ["Früh", "Spät"]


def test_seen_is_stored_per_account(api):
    assert api.client.get("/reminders").json()["seen_at"] is None
    for _ in range(2):
        r = api.client.put("/reminders/seen")
        assert r.status_code == 200
    seen = datetime.fromisoformat(api.client.get("/reminders").json()["seen_at"])
    assert seen.astimezone(VIENNA).strftime("%H:%M") == "11:50"
    assert api.as_user(api.user_b).client.get("/reminders").json()["seen_at"] is None


@pytest.mark.parametrize(
    "body", [{"notify_events_minutes": -1}, {"notify_deadlines_days": 15}, {"notify_habits_at": "25:00"}]
)
def test_invalid_settings(api, body):
    assert api.client.patch("/me", json=body).status_code == 422


def test_reminder_limits(api):
    assert api.client.post("/tasks", json={"title": "x", "remind_minutes_before": -2}).status_code == 422
    assert api.client.post("/tasks", json={"title": "x", "remind_minutes_before": 40_321}).status_code == 422
