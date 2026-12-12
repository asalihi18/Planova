"""Tests für den Kalender: Termine, Serien, Lernblöcke, Fristen."""
import uuid
from datetime import datetime

from tests.conftest import VIENNA, local


def at(year: int, month: int, day: int, hour: int = 0, minute: int = 0) -> str:
    return datetime(year, month, day, hour, minute, tzinfo=VIENNA).isoformat()


def week(api, start: str = local(30, 0, month=11), end: str = local(7, 0)) -> dict:
    """Kalenderwoche 30.11.–6.12.2026 (Mo–So)."""
    r = api.client.get("/calendar", params={"start": start, "end": end})
    assert r.status_code == 200, r.text
    return r.json()


def event(api, **body) -> dict:
    body.setdefault("title", "Sprechstunde")
    body.setdefault("starts_at", local(4, 13))
    r = api.client.post("/events", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def block(api, **body) -> dict:
    body.setdefault("title", "Lernblock")
    body.setdefault("starts_at", local(4, 15))
    body.setdefault("ends_at", local(4, 16, 30))
    r = api.client.post("/study-blocks", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def starts(items) -> list[str]:
    return [datetime.fromisoformat(i["starts_at"]).astimezone(VIENNA).strftime("%d.%m. %H:%M") for i in items]


# ---------- Termine ----------

def test_event_crud(api):
    course = api.course("Kryptographie")
    e = event(api, title="  Sprechstunde Krypto ", ends_at=local(4, 14), location=" Raum 3 ", course_id=course,
              category="appointment", description="  ")
    assert e["title"] == "Sprechstunde Krypto" and e["location"] == "Raum 3" and e["description"] is None
    assert api.client.get(f"/events/{e['id']}").json()["course_id"] == course

    r = api.client.patch(f"/events/{e['id']}", json={"location": None, "category": "private"})
    assert r.status_code == 200 and r.json()["location"] is None and r.json()["category"] == "private"

    assert api.client.delete(f"/events/{e['id']}").status_code == 204
    assert api.client.get(f"/events/{e['id']}").status_code == 404


def test_event_validation(api):
    other = api.course("Fremd", user=api.user_b)
    for body in [
        {"title": "", "starts_at": local(4, 9)},
        {"title": "x", "starts_at": "2026-12-04T09:00:00"},                 # ohne Zeitzone
        {"title": "x", "starts_at": local(4, 10), "ends_at": local(4, 9)},
        {"title": "x", "starts_at": local(4, 10), "category": "party"},
        {"title": "x", "starts_at": local(4, 10), "recurrence_rule": "jeden Montag"},
        {"title": "x", "starts_at": local(4, 10), "course_id": other},
    ]:
        assert api.client.post("/events", json=body).status_code == 422, body
    e = event(api, ends_at=local(4, 14))
    assert api.client.patch(f"/events/{e['id']}", json={"ends_at": local(4, 12)}).status_code == 422
    assert api.client.patch(f"/events/{e['id']}", json={"title": None}).status_code == 422


def test_range_contains_overlapping_events_only(api):
    event(api, title="Davor", starts_at=local(29, 10, month=11))
    event(api, title="Über Mitternacht", starts_at=local(29, 22, month=11), ends_at=local(30, 1, month=11))
    event(api, title="Drin", starts_at=local(2, 9))
    event(api, title="Danach", starts_at=local(7, 0))
    event(api, title="Ganztägig", starts_at=local(6, 0), all_day=True)
    assert [e["title"] for e in week(api)["events"]] == ["Über Mitternacht", "Drin", "Ganztägig"]


def test_weekly_series_is_expanded(api):
    event(api, title="VO Algorithmen", starts_at=local(2, 8, 30), ends_at=local(2, 10),
          recurrence_rule="RRULE:FREQ=WEEKLY;BYDAY=TU,TH", category="lecture")
    items = week(api)["events"]
    # Serie beginnt Mi 2.12. → erstes Vorkommen Do 3.12. (Di 1.12. liegt vor dem Beginn)
    assert starts(items) == ["03.12. 08:30"]
    assert items[0]["ends_at"].startswith("2026-12-03T10:00")
    assert items[0]["series_starts_at"].startswith("2026-12-02")
    assert items[0]["recurrence_rule"] == "FREQ=WEEKLY;BYDAY=TU,TH"

    nxt = week(api, local(7, 0), local(14, 0))["events"]
    assert starts(nxt) == ["08.12. 08:30", "10.12. 08:30"]


def test_series_keeps_local_time_over_dst(api):
    event(api, title="VO", starts_at=at(2027, 3, 1, 10), ends_at=at(2027, 3, 1, 11, 30),
          recurrence_rule="FREQ=WEEKLY;UNTIL=20270405T235959")
    r = api.client.get("/calendar", params={"start": at(2027, 3, 20), "end": at(2027, 4, 20)})
    items = r.json()["events"]
    assert starts(items) == ["22.03. 10:00", "29.03. 10:00", "05.04. 10:00"]   # Umstellung am 28.3.
    assert [datetime.fromisoformat(i["starts_at"]).utcoffset().seconds // 3600 for i in items] == [1, 2, 2]


def test_range_limits(api):
    assert api.client.get("/calendar", params={"start": local(7), "end": local(1)}).status_code == 422
    assert api.client.get("/calendar", params={"start": at(2026, 12, 1), "end": at(2027, 3, 1)}).status_code == 422
    assert api.client.get("/calendar", params={"start": "2026-12-01T00:00", "end": local(7)}).status_code == 422


# ---------- Lernblöcke ----------

def test_study_block_crud_and_refs(api):
    course = api.course("Netze")
    topic = api.topic(course, "Konsens")
    b = block(api, title="Lernblock Netze", topic_id=topic, pomodoros_planned=3)
    assert b["course_id"] == course and b["status"] == "planned"     # Kurs aus dem Thema

    r = api.client.patch(f"/study-blocks/{b['id']}", json={"status": "done"})
    assert r.status_code == 200 and r.json()["status"] == "done"

    other = api.course("Algorithmen")
    r = api.client.patch(f"/study-blocks/{b['id']}", json={"course_id": other})
    assert r.json()["course_id"] == other and r.json()["topic_id"] is None   # Thema passt nicht mehr

    assert api.client.patch(f"/study-blocks/{b['id']}", json={"topic_id": topic}).status_code == 422
    assert api.client.patch(f"/study-blocks/{b['id']}", json={"ends_at": local(4, 14)}).status_code == 422
    assert api.client.patch(f"/study-blocks/{b['id']}", json={"status": "vielleicht"}).status_code == 422
    assert api.client.delete(f"/study-blocks/{b['id']}").status_code == 204
    assert api.client.get(f"/study-blocks/{b['id']}").status_code == 404


def test_study_block_validation(api):
    foreign_topic = api.topic(api.course("Fremd", user=api.user_b), user=api.user_b)
    for body in [
        {"title": "x", "starts_at": local(4, 15), "ends_at": local(4, 15)},
        {"title": "x", "starts_at": local(4, 15), "ends_at": local(4, 16), "topic_id": foreign_topic},
        {"title": "x", "starts_at": local(4, 15), "ends_at": local(4, 16), "task_id": str(uuid.uuid4())},
        {"title": "x", "starts_at": local(4, 15), "ends_at": local(4, 16), "pomodoros_planned": 0},
    ]:
        assert api.client.post("/study-blocks", json=body).status_code == 422, body


# ---------- Ein Zeitraum, alles zusammen ----------

def test_calendar_combines_blocks_and_deadlines(api):
    block(api, title="Lernblock Krypto", starts_at=local(2, 15), ends_at=local(2, 16, 30))
    block(api, title="Nächste Woche", starts_at=local(8, 15), ends_at=local(8, 16))
    api.task(title="Übungsblatt 4", due_at=local(4, 23, 59))
    done = api.task(title="Quiz", due_at=local(1, 10))
    api.client.post(f"/tasks/{done['id']}/complete")
    api.task(title="Ohne Datum")

    cal = week(api)
    assert [b["title"] for b in cal["study_blocks"]] == ["Lernblock Krypto"]
    assert [(d["title"], d["done"]) for d in cal["deadlines"]] == [("Quiz", True), ("Übungsblatt 4", False)]


def test_users_cannot_see_or_touch_foreign_entries(api):
    e = event(api)
    b = block(api)
    api.as_user(api.user_b)
    cal = week(api)
    assert cal["events"] == [] and cal["study_blocks"] == []
    for method, path in [("get", f"/events/{e['id']}"), ("delete", f"/events/{e['id']}"),
                         ("get", f"/study-blocks/{b['id']}"), ("delete", f"/study-blocks/{b['id']}")]:
        assert getattr(api.client, method)(path).status_code == 404, path
    assert api.client.patch(f"/events/{e['id']}", json={"title": "x"}).status_code == 404
    assert api.client.patch(f"/study-blocks/{b['id']}", json={"status": "done"}).status_code == 404
