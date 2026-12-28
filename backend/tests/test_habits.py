"""Routinen-API. Heute = Freitag, 4.12.2026 (KW 49, Woche ab Mo 30.11.)."""
import uuid

import pytest
from sqlalchemy import text


@pytest.fixture
def habit(api):
    def make(created: str = "2026-11-30", **body) -> dict:
        body.setdefault("title", "Lesen")
        r = api.client.post("/habits", json=body)
        assert r.status_code == 201, r.text
        # Anlegedatum auf die Testzeit legen (die Datenbank nimmt die echte Uhrzeit)
        api.db.execute(
            text("update habits set created_at = cast(:c as timestamptz) where id = :id"),
            {"c": f"{created}T08:00:00+01:00", "id": r.json()["id"]},
        )
        api.db.expire_all()
        return r.json()

    return make


def check(api, habit_id: str, *days: str) -> dict:
    for day in days:
        r = api.client.put(f"/habits/{habit_id}/days/{day}")
        assert r.status_code == 200, r.text
    return r.json()


def overview(api) -> dict:
    r = api.client.get("/habits")
    assert r.status_code == 200, r.text
    return r.json()


def test_empty(api):
    data = overview(api)
    assert data["today"] == "2026-12-04" and data["week_start"] == "2026-11-30"
    assert data["habits"] == [] and data["due_today"] == 0
    assert data["summary"]["streak"] == 0 and data["summary"]["day_rate"] is None
    assert len(data["heat"]) == 25 * 7 + 5
    assert data["heat"][0]["day"] == "2026-06-08" and data["heat"][-1]["day"] == "2026-12-04"


def test_create_daily_and_weekly(api, habit):
    daily = habit(title="  Lesen ", description="20 Seiten", target_per_week=3, preferred_days=[1])
    assert daily["title"] == "Lesen"
    assert daily["target_per_week"] == 7 and daily["preferred_days"] is None
    course = api.course()
    weekly = habit(title="Vokabeln", frequency="weekly", target_per_week=3, preferred_days=[5, 1, 3, 1],
                   remind_at="19:30", course_id=course)
    assert weekly["preferred_days"] == [1, 3, 5]
    assert weekly["remind_at"] == "19:30:00" and weekly["course_id"] == course
    assert [h["title"] for h in overview(api)["habits"]] == ["Lesen", "Vokabeln"]


@pytest.mark.parametrize("body", [
    {"title": "  "},
    {"title": "x", "frequency": "weekly"},
    {"title": "x", "frequency": "weekly", "target_per_week": 8},
    {"title": "x", "frequency": "weekly", "target_per_week": 2, "preferred_days": [0]},
    {"title": "x", "frequency": "monthly"},
    {"title": "x", "course_id": str(uuid.uuid4())},
])
def test_create_rejects(api, body):
    assert api.client.post("/habits", json=body).status_code == 422


def test_check_and_uncheck(api, habit):
    h = habit()
    check(api, h["id"], "2026-12-02", "2026-12-03")
    done = check(api, h["id"], "2026-12-04", "2026-12-04")          # doppelt ist harmlos
    assert done["done_today"] and done["streak"] == 3
    assert done["week_done"] == ["2026-12-02", "2026-12-03", "2026-12-04"]
    r = api.client.delete(f"/habits/{h['id']}/days/2026-12-04")
    assert r.status_code == 200 and not r.json()["done_today"] and r.json()["streak"] == 2
    r = api.client.put(f"/habits/{h['id']}/days/2026-12-05")
    assert r.status_code == 422 and "Zukunft" in r.json()["detail"][0]["msg"]


def test_overview_numbers(api, habit):
    read = habit(title="Lesen")
    run = habit(title="Laufen", frequency="weekly", target_per_week=3, preferred_days=[1, 3, 5])
    flexible = habit(title="Dehnen", frequency="weekly", target_per_week=2)
    check(api, read["id"], "2026-11-30", "2026-12-01", "2026-12-03", "2026-12-04")
    check(api, run["id"], "2026-11-30", "2026-12-02")

    data = overview(api)
    by = {h["title"]: h for h in data["habits"]}
    assert by["Lesen"]["rate"] == 80 and by["Lesen"]["streak"] == 2
    assert by["Laufen"]["due_today"] and not by["Laufen"]["done_today"]
    assert not by["Dehnen"]["due_today"] and by["Dehnen"]["id"] == flexible["id"]
    assert (data["due_today"], data["done_today"]) == (2, 1)
    s = data["summary"]
    assert s["streak"] == 5 and s["best_streak"] == 5               # jeden Tag mindestens eine
    assert (s["week_done"], s["week_expected"]) == (6, 12)
    assert s["day_rate"] == 100
    assert data["heat"][-1] == {"day": "2026-12-04", "done": 1, "active": 3}
    assert data["heat"][0]["active"] == 0


def test_update_and_archive(api, habit):
    h = habit(title="Laufen", frequency="weekly", target_per_week=3, preferred_days=[1])
    check(api, h["id"], "2026-12-03", "2026-12-04")
    r = api.client.patch(f"/habits/{h['id']}", json={"frequency": "daily", "remind_at": "07:15"})
    assert r.status_code == 200
    assert r.json()["target_per_week"] == 7 and r.json()["preferred_days"] is None

    assert api.client.patch(f"/habits/{h['id']}", json={"archived": True}).json()["archived"]
    data = overview(api)
    assert data["habits"] == [] and data["due_today"] == 0
    assert [a["title"] for a in data["archived"]] == ["Laufen"]
    assert data["summary"]["streak"] == 2                           # Verlauf bleibt erhalten
    api.client.patch(f"/habits/{h['id']}", json={"archived": False})
    assert len(overview(api)["habits"]) == 1
    assert api.client.patch(f"/habits/{h['id']}", json={"title": None}).status_code == 422


def test_delete_removes_history(api, habit):
    h = habit()
    check(api, h["id"], "2026-12-04")
    assert api.client.delete(f"/habits/{h['id']}").status_code == 204
    assert overview(api)["summary"]["streak"] == 0
    assert api.client.delete(f"/habits/{h['id']}").status_code == 404


def test_other_users_are_isolated(api, habit):
    h = habit()
    check(api, h["id"], "2026-12-04")
    foreign_course = api.course(user=api.user_a)
    api.as_user(api.user_b)
    data = overview(api)
    assert data["habits"] == [] and data["summary"]["streak"] == 0
    assert api.client.patch(f"/habits/{h['id']}", json={"title": "x"}).status_code == 404
    assert api.client.put(f"/habits/{h['id']}/days/2026-12-03").status_code == 404
    assert api.client.delete(f"/habits/{h['id']}/days/2026-12-04").status_code == 404
    assert api.client.delete(f"/habits/{h['id']}").status_code == 404
    assert api.client.post("/habits", json={"title": "x", "course_id": foreign_course}).status_code == 422


def test_later_days_are_ignored(api, habit):
    """Nach einem Zeitzonenwechsel kann ein Haken nach „heute“ liegen; er zählt erst, wenn der Tag da ist."""
    h = habit()
    check(api, h["id"], "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03")
    api.db.execute(
        text("insert into habit_logs (user_id, habit_id, day) values (:u, :h, '2026-12-05')"),
        {"u": api.user_a, "h": h["id"]},
    )
    data = overview(api)
    assert data["habits"][0]["due_today"] and data["habits"][0]["week_done"][-1] == "2026-12-03"
    assert data["summary"]["streak"] == 4 and data["summary"]["best_streak"] == 4
