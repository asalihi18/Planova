"""Tests für Kurse und Profil."""
from sqlalchemy import text


def test_courses_only_own_and_active(api):
    api.course("Algorithmen")
    api.course("Fremd", user=api.user_b)
    api.db.execute(
        text("insert into courses (user_id, name, status) values (:u, 'Alt', 'completed')"),
        {"u": api.user_a},
    )
    r = api.client.get("/courses")
    assert r.status_code == 200
    assert [c["name"] for c in r.json()] == ["Algorithmen"]
    assert sorted(c["name"] for c in api.client.get("/courses?status=all").json()) == ["Algorithmen", "Alt"]


def test_me_returns_profile_created_by_trigger(api):
    r = api.client.get("/me")
    assert r.status_code == 200
    body = r.json()
    assert body["display_name"] == "Anna"
    assert body["timezone"] == "Europe/Vienna" and body["theme"] == "auto"
