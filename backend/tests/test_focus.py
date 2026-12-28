"""Fokus-API. Heute = Freitag, 4.12.2026, 11:50 (Woche ab Mo 30.11.)."""
import uuid

import pytest
from sqlalchemy import text

from tests.conftest import local


def record(api, start: str, end: str, **body) -> dict:
    r = api.client.post("/focus/sessions", json={"started_at": start, "ended_at": end, **body})
    assert r.status_code == 201, r.text
    return r.json()


def overview(api) -> dict:
    r = api.client.get("/focus")
    assert r.status_code == 200, r.text
    return r.json()


def test_empty(api):
    data = overview(api)
    assert data["today"] == "2026-12-04" and data["week_start"] == "2026-11-30"
    assert data["days"] == [0] * 7 and data["goal_minutes"] == 900
    assert data["today_minutes"] == data["week_minutes"] == data["today_rounds"] == 0
    assert data["courses"] == [] and data["sessions"] == []


def test_week_day_and_course_totals(api):
    netze, krypto = api.course("Netze"), api.course("Krypto")
    record(api, local(4, 9), local(4, 9, 25), course_id=netze, completed=True)
    record(api, local(4, 9, 30), local(4, 9, 40), course_id=netze)
    record(api, local(2, 15), local(2, 16), course_id=krypto, planned_minutes=60, completed=True)
    record(api, local(30, 0, 5, month=11), local(30, 0, 25, month=11))             # Montag kurz nach Mitternacht
    record(api, local(29, 23, 50, month=11), local(30, 0, 10, month=11), course_id=netze)   # begann in der Vorwoche

    data = overview(api)
    assert data["days"] == [20, 0, 60, 0, 35, 0, 0]
    assert data["today_minutes"] == 35 and data["today_rounds"] == 1 and data["week_minutes"] == 115
    assert data["courses"] == [
        {"course_id": krypto, "week_minutes": 60, "total_minutes": 60},
        {"course_id": netze, "week_minutes": 35, "total_minutes": 55},
        {"course_id": None, "week_minutes": 20, "total_minutes": 20},
    ]
    assert [s["planned_minutes"] for s in data["sessions"]] == [25, 25]
    assert data["sessions"][0]["completed"] is False                               # neueste zuerst


def test_seconds_add_up_before_rounding(api):
    for i in range(4):
        record(api, f"2026-12-04T09:0{i}:00+01:00", f"2026-12-04T09:0{i}:20+01:00")
    assert overview(api)["today_minutes"] == 1        # 80 s, nicht viermal 0


def test_same_session_twice_counts_once(api):
    task = api.task()
    first = record(api, local(4, 9), local(4, 9, 25), task_id=task["id"])
    again = record(api, "2026-12-04T08:00:00Z", local(4, 9, 25), task_id=task["id"])      # gleicher Zeitpunkt in UTC
    assert again["id"] == first["id"]
    assert overview(api)["today_minutes"] == 25
    assert api.client.get(f"/tasks/{task['id']}").json()["tracked_minutes"] == 25


def test_task_time_is_tracked(api):
    course = api.course()
    task = api.task(course_id=course)
    a = record(api, "2026-12-04T09:00:00+01:00", "2026-12-04T09:10:40+01:00", task_id=task["id"])
    assert a["course_id"] == course                                               # Kurs aus der Aufgabe
    record(api, "2026-12-04T09:20:00+01:00", "2026-12-04T09:30:40+01:00", task_id=task["id"])

    def tracked() -> int:
        return api.client.get(f"/tasks/{task['id']}").json()["tracked_minutes"]

    assert tracked() == 21                                                        # 21:20, nicht 10 + 10
    assert api.client.delete(f"/focus/sessions/{a['id']}").status_code == 204
    assert tracked() == 10
    assert len(overview(api)["sessions"]) == 1


def test_course_from_study_block(api):
    course = api.course()
    r = api.client.post("/study-blocks", json={
        "title": "Lernblock", "course_id": course, "starts_at": local(4, 9), "ends_at": local(4, 10)})
    s = record(api, local(4, 9), local(4, 9, 25), study_block_id=r.json()["id"])
    assert s["course_id"] == course
    api.client.delete(f"/study-blocks/{r.json()['id']}")
    api.db.expire_all()
    assert overview(api)["sessions"][0]["study_block_id"] is None                 # Lernzeit bleibt


@pytest.mark.parametrize("body", [
    {"ended_at": local(4, 9)},                                   # Dauer null
    {"ended_at": local(4, 8)},                                   # rückwärts
    {"ended_at": local(4, 9, 25), "planned_minutes": 0},
    {"ended_at": local(4, 9, 25), "course_id": str(uuid.uuid4())},
    {"ended_at": local(4, 9, 25), "task_id": str(uuid.uuid4())},
    {"ended_at": local(4, 9, 25), "study_block_id": str(uuid.uuid4())},
    {"started_at": local(4, 8), "ended_at": local(4, 11, 30)},   # länger als 3 Stunden
    {"started_at": local(4, 11, 45), "ended_at": local(4, 12, 10)},   # Zukunft
    {"started_at": "2026-12-04T09:00:00", "ended_at": local(4, 9, 25)},   # ohne Zeitzone
])
def test_validation(api, body):
    r = api.client.post("/focus/sessions", json={"started_at": local(4, 9), **body})
    assert r.status_code == 422, r.text


def test_slightly_fast_clock_is_accepted(api):
    record(api, local(4, 11, 29), local(4, 11, 54))


def test_other_account(api):
    theirs = {
        "course_id": api.course(user=api.user_b),
        "task_id": api.as_user(api.user_b).task()["id"],
    }
    s = record(api, local(4, 9), local(4, 9, 25))
    api.as_user(api.user_a)
    assert overview(api)["sessions"] == [] and overview(api)["courses"] == []
    assert api.client.delete(f"/focus/sessions/{s['id']}").status_code == 404
    for field, value in theirs.items():
        r = api.client.post("/focus/sessions", json={
            "started_at": local(4, 10), "ended_at": local(4, 10, 25), field: value})
        assert r.status_code == 422, field
    # Gleicher Beginn in einem anderen Konto stört nicht
    assert record(api, local(4, 9), local(4, 9, 25))["id"] != s["id"]


def test_time_zone_from_profile(api):
    api.db.execute(text("update profiles set timezone = 'America/New_York' where id = :u"), {"u": api.user})
    record(api, local(4, 4), local(4, 4, 25))          # in New York noch Donnerstag, 22:00
    data = overview(api)
    assert data["today"] == "2026-12-04" and data["today_minutes"] == 0 and data["days"][3] == 25
