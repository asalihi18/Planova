"""Tests für importierte Kalender. „Jetzt“ ist Fr 4.12.2026, 11:50 Uhr."""
from datetime import datetime, timedelta

import pytest

from app.deps import get_now
from app.main import app
from app.routers.calendar_sources import get_fetcher
from app.services.ics import IcsError
from tests.conftest import NOW, VIENNA, local
from tests.test_ics import cal

URL = "https://uni.example/kalender.ics?token=geheim"


def vo(uid: str, day: int, title: str = "123.456 Algorithmen (VO)", month: int = 12, hour: int = 10, **more) -> str:
    extra = "".join(f"\n{k}:{v}" for k, v in more.items())
    return f"UID:{uid}\nDTSTART;TZID=Europe/Vienna:2026{month:02}{day:02}T{hour}0000\nDURATION:PT90M\nSUMMARY:{title}{extra}"


@pytest.fixture
def web(api):
    """Das „Internet“: web["text"] ist, was der Kalender-Server gerade liefert."""
    state = {"text": cal(vo("a", 7), vo("b", 14)), "calls": 0}

    def fetch(url):
        state["calls"] += 1
        if isinstance(state["text"], Exception):
            raise state["text"]
        return state["text"]

    app.dependency_overrides[get_fetcher] = lambda: fetch
    return state


def add(api, **body) -> dict:
    if "ics" not in body:
        body.setdefault("url", URL)
    r = api.client.post("/calendar-sources", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def events(api, start=local(1, 0), end=local(31, 0)) -> list[dict]:
    r = api.client.get("/calendar", params={"start": start, "end": end})
    assert r.status_code == 200, r.text
    return r.json()["events"]


def sync(api, source, **body) -> dict:
    r = api.client.post(f"/calendar-sources/{source['id']}/sync", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def days(api) -> list[str]:
    return [datetime.fromisoformat(e["starts_at"]).astimezone(VIENNA).strftime("%d.%m. %H:%M") for e in events(api)]


# ---------- Anlegen ----------

def test_add_link(api, web):
    s = add(api, name=" TU Wien ", color="ol-600")
    assert (s["name"], s["kind"], s["host"], s["upcoming"], s["due"]) == ("TU Wien", "link", "uni.example", 2, False)
    assert "geheim" not in api.client.get("/calendar-sources").text
    assert [(e["title"], e["category"], e["source_id"]) for e in events(api)] == [
        ("123.456 Algorithmen (VO)", "lecture", s["id"])] * 2


def test_add_file_and_name_from_calendar(api):
    s = add(api, ics=cal(vo("a", 7), head="X-WR-CALNAME:Mein Stundenplan\n"), category="private")
    assert (s["name"], s["kind"], s["host"], s["due"]) == ("Mein Stundenplan", "file", None, False)
    assert events(api)[0]["category"] == "private"


@pytest.mark.parametrize("body", [{}, {"url": URL, "ics": "x"}, {"url": "ftp://x.example"}, {"ics": "Hallo"}, {"url": URL, "color": "rot"}])
def test_invalid_input(api, web, body):
    assert api.client.post("/calendar-sources", json=body).status_code == 422
    assert api.client.get("/calendar-sources").json() == []


def test_failed_link_adds_nothing(api, web):
    web["text"] = IcsError("Der Kalender verlangt eine Anmeldung")
    r = api.client.post("/calendar-sources", json={"url": URL})
    assert r.status_code == 422 and r.json()["detail"][0]["loc"] == ["body", "url"]
    assert api.client.get("/calendar-sources").json() == []


def test_same_link_only_once_and_limit(api, web):
    add(api)
    assert api.client.post("/calendar-sources", json={"url": URL.replace("https", "webcal")}).status_code == 422
    for n in range(9):
        add(api, url=f"{URL}{n}")
    assert api.client.post("/calendar-sources", json={"url": f"{URL}x"}).status_code == 422


# ---------- Abgleichen ----------

def test_sync_moves_adds_and_removes(api, web):
    s = add(api)
    before = {e["starts_at"]: e["id"] for e in events(api)}
    web["text"] = cal(vo("a", 7, hour=12, LOCATION="HS 5"), vo("c", 21))
    sync(api, s)
    assert days(api) == ["07.12. 12:00", "21.12. 10:00"]
    moved = events(api)[0]
    assert moved["location"] == "HS 5" and moved["id"] in before.values()


def test_sync_twice_changes_nothing(api, web):
    s = add(api)
    before = events(api)
    sync(api, s)
    assert events(api) == before


def test_new_uids_keep_the_same_event(api, web):
    s = add(api)
    ids = [e["id"] for e in events(api)]
    web["text"] = cal(vo("neu-1", 7), vo("neu-2", 14))
    sync(api, s)
    assert [e["id"] for e in events(api)] == ids


def test_past_semester_stays(api, web):
    web["text"] = cal(vo("alt", 1), vo("a", 7))
    s = add(api)
    web["text"] = cal(vo("b", 14))
    sync(api, s)
    assert days(api) == ["01.12. 10:00", "14.12. 10:00"]
    web["text"] = cal()
    assert sync(api, s)["upcoming"] == 0
    assert days(api) == ["01.12. 10:00"]


def test_error_keeps_events_and_is_shown(api, web):
    s = add(api)
    web["text"] = IcsError("Die Adresse ist nicht erreichbar")
    assert sync(api, s)["last_error"] == "Die Adresse ist nicht erreichbar"
    assert len(events(api)) == 2
    web["text"] = cal(vo("a", 7))
    assert sync(api, s)["last_error"] is None


def test_refresh_only_when_due(api, web):
    add(api)
    assert api.client.post("/calendar-sources/refresh").json() == {"synced": 0} and web["calls"] == 1
    app.dependency_overrides[get_now] = lambda: NOW + timedelta(hours=4)
    assert api.client.get("/calendar-sources").json()[0]["due"] is True
    assert api.client.post("/calendar-sources/refresh").json() == {"synced": 1}
    web["text"] = IcsError("weg")
    app.dependency_overrides[get_now] = lambda: NOW + timedelta(hours=8)
    assert api.client.post("/calendar-sources/refresh").json() == {"synced": 0}
    assert api.client.get("/calendar-sources").json()[0]["due"] is False       # nicht sofort noch einmal


def test_replace_file(api):
    s = add(api, ics=cal(vo("a", 7)))
    assert api.client.post(f"/calendar-sources/{s['id']}/sync", json={}).status_code == 422
    sync(api, s, ics=cal(vo("a", 8)))
    assert days(api) == ["08.12. 10:00"]


# ---------- Ändern, ausblenden, löschen ----------

def test_hidden_calendar_disappears_everywhere(api, web):
    web["text"] = cal(vo("a", 4, hour=14))
    s = add(api)
    assert len(api.client.get("/reminders").json()["items"]) == 1
    assert api.client.get("/search", params={"q": "Algorithmen"}).json()["total"] == 1
    r = api.client.patch(f"/calendar-sources/{s['id']}", json={"enabled": False})
    assert r.json()["enabled"] is False
    assert events(api) == [] and api.client.get("/reminders").json()["items"] == []
    assert api.client.get("/search", params={"q": "Algorithmen"}).json()["total"] == 0


def test_change_category_and_link(api, web):
    s = add(api)
    web["text"] = cal(vo("z", 9))
    r = api.client.patch(f"/calendar-sources/{s['id']}", json={"category": "appointment", "url": "https://neu.example/x.ics"})
    assert r.status_code == 200 and r.json()["host"] == "neu.example"
    assert [e["category"] for e in events(api)] == ["appointment"] and days(api) == ["09.12. 10:00"]


def test_delete_removes_events(api, web):
    s = add(api)
    assert api.client.delete(f"/calendar-sources/{s['id']}").status_code == 204
    assert events(api) == []


def test_other_account_sees_nothing(api, web):
    s = add(api)
    api.as_user(api.user_b)
    path = f"/calendar-sources/{s['id']}"
    assert api.client.get("/calendar-sources").json() == [] and events(api) == []
    assert api.client.patch(path, json={"name": "x"}).status_code == 404
    assert api.client.post(f"{path}/sync", json={}).status_code == 404
    assert api.client.get(f"{path}/titles").status_code == 404
    assert api.client.put(f"{path}/titles", json={"items": []}).status_code == 404
    assert api.client.delete(path).status_code == 404


# ---------- Kurse und einzelne Termine ----------

def test_suggest_and_assign_course(api, web):
    course = api.course("Algorithmen")
    api.course("Algo")
    s = add(api)
    path = f"/calendar-sources/{s['id']}/titles"
    title = "123.456 Algorithmen (VO)"
    assert api.client.get(path).json() == [
        {"title": title, "count": 2, "course_id": None, "decided": False, "suggestion": course}]
    r = api.client.put(path, json={"items": [{"title": title, "course_id": course}, {"title": "fremd", "course_id": None}]})
    assert r.status_code == 204, r.text
    assert {e["course_id"] for e in events(api)} == {course}
    web["text"] = cal(vo("a", 7), vo("b", 14), vo("neu", 21))
    sync(api, s)
    assert [e["course_id"] for e in events(api)] == [course] * 3
    assert api.client.get(path).json()[0]["decided"] is True


def test_foreign_course_is_rejected(api, web):
    s = add(api)
    other = api.course("Fremd", user=api.user_b)
    r = api.client.put(f"/calendar-sources/{s['id']}/titles", json={"items": [{"title": "x", "course_id": other}]})
    assert r.status_code == 422


def test_imported_event_allows_only_course_and_reminder(api, web):
    course = api.course("Algorithmen")
    s = add(api)
    event = events(api)[0]
    path = f"/events/{event['id']}"
    assert api.client.patch(path, json={"title": "Neu"}).status_code == 422
    assert api.client.delete(path).status_code == 422
    r = api.client.patch(path, json={"course_id": course, "remind_minutes_before": 60})
    assert r.status_code == 200, r.text
    web["text"] = cal(vo("a", 7), vo("b", 14), vo("c", 21))
    sync(api, s)
    assert {(e["course_id"], e["remind_minutes_before"]) for e in events(api)} == {(course, 60)}


def test_deleted_course_is_forgotten(api, web):
    course = api.course("Algorithmen")
    s = add(api)
    api.client.patch(f"/events/{events(api)[0]['id']}", json={"course_id": course})
    assert api.client.delete(f"/courses/{course}").status_code == 204
    web["text"] = cal(vo("c", 21))
    sync(api, s)
    assert [e["course_id"] for e in events(api)] == [None]


def test_search_shows_next_lecture_once(api, web):
    web["text"] = cal(vo("x", 1), vo("a", 7), vo("b", 14))
    add(api)
    api.client.post("/events", json={"title": "Algorithmen lernen", "starts_at": local(9)})
    api.client.post("/events", json={"title": "Algorithmen lernen", "starts_at": local(10)})
    result = api.client.get("/search", params={"q": "Algorithmen"}).json()
    hits = result["groups"][0]["hits"]
    assert result["total"] == 3 and sum(h["title"].startswith("123") for h in hits) == 1
    assert next(h for h in hits if h["title"].startswith("123"))["at"].startswith("2026-12-07")


def test_export_contains_import(api, web):
    add(api)
    data = api.client.get("/me/export", params={"format": "json"}).json()
    assert data["calendar_sources"][0]["url"] == URL
    assert api.client.get("/me/export", params={"format": "csv"}).status_code == 200
