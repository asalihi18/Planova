"""Tests für Profil, Export und Löschen des Kontos."""
import csv
import io
import zipfile

import pytest
from sqlalchemy import text

from app.db import Base


def _email(api, uid) -> str:
    return api.db.execute(text("select email from auth.users where id = :id"), {"id": uid}).scalar_one()


# ---------- Profil ----------

def test_me_returns_profile_created_by_trigger(api):
    r = api.client.get("/me")
    assert r.status_code == 200
    body = r.json()
    assert body["display_name"] == "Anna"
    assert body["timezone"] == "Europe/Vienna" and body["theme"] == "auto"
    assert body["ects_goal"] == 180


def test_update_changes_only_sent_fields(api):
    r = api.client.patch("/me", json={"study_program": "  Informatik ", "semester_no": 5, "target_grade": 1.7})
    assert r.status_code == 200, r.text
    body = api.client.get("/me").json()
    assert (body["study_program"], body["semester_no"], body["target_grade"]) == ("Informatik", 5, 1.7)
    assert body["display_name"] == "Anna" and body["ects_goal"] == 180


def test_optional_fields_can_be_cleared(api):
    api.client.patch("/me", json={"study_program": "Informatik", "semester_no": 5, "target_grade": 2})
    r = api.client.patch("/me", json={"study_program": " ", "semester_no": None, "target_grade": None})
    assert r.status_code == 200, r.text
    assert (r.json()["study_program"], r.json()["semester_no"], r.json()["target_grade"]) == (None, None, None)


@pytest.mark.parametrize(
    "field, value",
    [
        ("display_name", "  "), ("display_name", None), ("display_name", "x" * 81),
        ("semester_no", 0), ("ects_goal", 0), ("ects_goal", None),
        ("target_grade", 0.9), ("target_grade", 5.1), ("target_grade", 1.75),
        ("weekly_study_goal_minutes", 10), ("weekly_study_goal_minutes", 6001),
        ("timezone", "Mond/Krater"), ("timezone", "../etc"), ("timezone", None),
        ("id", "00000000-0000-4000-8000-000000000001"),
    ],
)
def test_invalid_values_are_rejected(api, field, value):
    r = api.client.patch("/me", json={field: value})
    assert r.status_code == 422
    assert field in r.json()["detail"][0]["loc"]


def test_update_does_not_touch_other_accounts(api):
    api.client.patch("/me", json={"display_name": "Neu"})
    assert api.as_user(api.user_b).client.get("/me").json()["display_name"] == "Ben"


def test_weekly_goal_and_timezone_take_effect(api):
    api.client.patch("/me", json={"weekly_study_goal_minutes": 600, "timezone": "Asia/Tokyo"})
    focus = api.client.get("/focus").json()
    assert focus["goal_minutes"] == 600
    assert focus["today"] == "2026-12-04"          # in Tokio 19:50 Uhr
    api.client.patch("/me", json={"timezone": "Pacific/Kiritimati"})
    assert api.client.get("/focus").json()["today"] == "2026-12-05"


# ---------- Export ----------

def test_json_export_contains_everything_but_only_own_data(api):
    course = api.course("Netze")
    api.task(title="Übung 4", course_id=course)
    api.as_user(api.user_b).task(title="Geheim von Ben")
    r = api.as_user(api.user_a).client.get("/me/export")
    assert r.status_code == 200
    assert "attachment" in r.headers["content-disposition"] and r.headers["cache-control"] == "no-store"
    data = r.json()
    assert data["profile"]["display_name"] == "Anna" and data["profile"]["email"] == _email(api, api.user_a)
    assert [t["title"] for t in data["tasks"]] == ["Übung 4"]
    assert data["tasks"][0]["course_id"] == data["courses"][0]["id"] == course
    assert "Geheim" not in r.text and str(api.user_b) not in r.text
    own = {t.name for t in Base.metadata.tables.values() if "user_id" in t.c}
    assert own <= set(data)


def test_csv_export_opens_in_excel(api):
    api.task(title='Übung; mit "Zeichen"')
    api.task(title="=1+1")
    r = api.client.get("/me/export", params={"format": "csv"})
    assert r.headers["content-type"] == "application/zip"
    with zipfile.ZipFile(io.BytesIO(r.content)) as archive:
        assert set(archive.namelist()) == {"profile.csv", "tasks.csv"}      # leere Tabellen fehlen
        raw = archive.read("tasks.csv").decode()
    assert raw.startswith("\ufeff")
    rows = list(csv.DictReader(io.StringIO(raw[1:]), delimiter=";"))
    assert {row["title"] for row in rows} == {'Übung; mit "Zeichen"', "'=1+1"}


def test_unknown_export_format(api):
    assert api.client.get("/me/export", params={"format": "xml"}).status_code == 422


# ---------- Löschen ----------

def test_delete_needs_matching_email(api):
    for email in ("", "falsch@planova.test", _email(api, api.user_b)):
        r = api.client.post("/me/delete", json={"email": email})
        assert r.status_code == 422 and r.json()["detail"][0]["loc"] == ["body", "email"]
    assert api.client.get("/me").status_code == 200


def test_delete_removes_account_and_all_data(api):
    course = api.course()
    api.topic(course)
    task = api.task(title="Weg", course_id=course)
    api.client.post(f"/tasks/{task['id']}/subtasks", json={"title": "Auch weg"})
    api.as_user(api.user_b).task(title="Bleibt")

    r = api.as_user(api.user_a).client.post("/me/delete", json={"email": f" {_email(api, api.user_a).upper()} "})
    assert r.status_code == 204, r.text

    count = lambda sql: api.db.execute(text(sql), {"id": api.user_a}).scalar_one()  # noqa: E731
    assert count("select count(*) from auth.users where id = :id") == 0
    assert count("select count(*) from profiles where id = :id") == 0
    for table in Base.metadata.tables.values():
        if "user_id" in table.c:
            assert count(f"select count(*) from {table.name} where user_id = :id") == 0, table.name
    assert api.client.get("/me").status_code == 404
    assert [t["title"] for t in api.as_user(api.user_b).client.get("/tasks").json()] == ["Bleibt"]
