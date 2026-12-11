"""Tests für Kurse und Themen (Bereich „Lernen“)."""
import uuid
from datetime import datetime

from tests.conftest import NOW, local


def make_course(api, **body) -> dict:
    body.setdefault("name", "Algorithmen & Datenstrukturen")
    r = api.client.post("/courses", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def names(resp) -> list[str]:
    assert resp.status_code == 200, resp.text
    return [c["name"] for c in resp.json()]


# ---------- Kurse ----------

def test_create_with_topics_and_defaults(api):
    c = make_course(api, name="  Datenbanksysteme ", short_name="DB", lecturer="Prof. Weber", ects="6",
                    exam_at=local(22, 9, month=1), topics=["ER-Modell", "SQL", " "])
    assert c["name"] == "Datenbanksysteme"
    assert c["color"] == "bx-700" and c["status"] == "active"
    assert c["ects"] == 6.0
    assert [t["title"] for t in c["topics"]] == ["ER-Modell", "SQL"]
    assert (c["topics_total"], c["topics_understood"], c["progress"]) == (2, 0, 0)
    assert "level_sum" not in c


def test_validation(api):
    for body in [
        {"name": ""},
        {"name": "x", "color": "pink"},
        {"name": "x", "ects": "-1"},
        {"name": "x", "target_grade": "0.5"},
        {"name": "x", "target_grade": "5.5"},
        {"name": "x", "exam_at": "2027-01-22T09:00:00"},     # ohne Zeitzone
    ]:
        assert api.client.post("/courses", json=body).status_code == 422, body


def test_progress_and_open_tasks(api):
    c = make_course(api, topics=["A", "B", "C", "D"])
    levels = [3, 2, 1, 0]
    for topic, level in zip(c["topics"], levels):
        assert api.client.patch(f"/topics/{topic['id']}", json={"level": level}).status_code == 200
    api.task(title="offen", course_id=c["id"])
    done = api.task(title="erledigt", course_id=c["id"])
    api.client.post(f"/tasks/{done['id']}/complete")

    r = api.client.get(f"/courses/{c['id']}").json()
    assert r["topics_total"] == 4
    assert r["topics_understood"] == 2               # Lernstand 2 und 3
    assert r["progress"] == 50                       # (3+2+1+0) / 12
    assert r["open_tasks"] == 1
    listed = api.client.get("/courses").json()[0]
    assert (listed["progress"], listed["open_tasks"]) == (50, 1)


def test_status_filter_and_order(api):
    a = make_course(api, name="Erster")
    make_course(api, name="Zweiter")
    api.client.patch(f"/courses/{a['id']}", json={"status": "completed", "grade": "1.7"})
    assert names(api.client.get("/courses")) == ["Zweiter"]
    assert names(api.client.get("/courses?status=completed")) == ["Erster"]
    assert names(api.client.get("/courses?status=all")) == ["Erster", "Zweiter"]


def test_partial_update(api):
    c = make_course(api, lecturer="Prof. Huber", kind="VO + UE")
    r = api.client.patch(f"/courses/{c['id']}", json={"lecturer": None, "color": "ol-600", "kind": "  "})
    assert r.status_code == 200
    body = r.json()
    assert body["lecturer"] is None and body["kind"] is None and body["color"] == "ol-600"
    assert body["name"] == c["name"]
    assert api.client.patch(f"/courses/{c['id']}", json={"name": None}).status_code == 422
    assert api.client.patch(f"/courses/{c['id']}", json={"status": "fertig"}).status_code == 422


def test_delete_keeps_tasks(api):
    c = make_course(api, topics=["Graphen"])
    t = api.task(title="Übungsblatt", course_id=c["id"], topic_id=c["topics"][0]["id"])
    assert api.client.delete(f"/courses/{c['id']}").status_code == 204
    assert api.client.get(f"/courses/{c['id']}").status_code == 404
    task = api.client.get(f"/tasks/{t['id']}").json()
    assert task["course_id"] is None and task["topic_id"] is None
    assert api.client.patch(f"/topics/{c['topics'][0]['id']}", json={"level": 1}).status_code == 404


# ---------- Themen ----------

def test_topic_crud_and_review_time(api):
    c = make_course(api)
    r = api.client.post(f"/courses/{c['id']}/topics", json={"title": "Hashing"})
    assert r.status_code == 201
    topic = r.json()
    assert (topic["level"], topic["position"], topic["last_reviewed_at"]) == (0, 0, None)

    second = api.client.post(f"/courses/{c['id']}/topics", json={"title": "Heaps", "level": 1}).json()
    assert second["position"] == 1
    assert datetime.fromisoformat(second["last_reviewed_at"]) == NOW      # „jetzt“ aus den Tests

    r = api.client.patch(f"/topics/{topic['id']}", json={"level": 2, "title": "Hashing & Kollisionen"})
    assert r.json()["level"] == 2 and r.json()["last_reviewed_at"] is not None
    r = api.client.patch(f"/topics/{topic['id']}", json={"level": 0})
    assert r.json()["last_reviewed_at"] is None

    for bad in [{"level": 4}, {"level": None}, {"title": ""}]:
        assert api.client.patch(f"/topics/{topic['id']}", json=bad).status_code == 422, bad

    assert api.client.delete(f"/topics/{topic['id']}").status_code == 204
    assert [t["title"] for t in api.client.get(f"/courses/{c['id']}").json()["topics"]] == ["Heaps"]


def test_weak_topics(api):
    soon = make_course(api, name="Bald", exam_at=local(16), topics=["A", "B"])
    later = make_course(api, name="Später", exam_at=local(28), topics=["C"])
    archived = make_course(api, name="Alt", topics=["D"])
    api.client.patch(f"/courses/{archived['id']}", json={"status": "archived"})
    api.client.patch(f"/topics/{soon['topics'][1]['id']}", json={"level": 3})

    r = api.client.get("/topics/weak")
    assert r.status_code == 200
    assert [(t["title"], t["course"]["name"]) for t in r.json()] == [("A", "Bald"), ("C", "Später")]
    assert len(api.client.get("/topics/weak?limit=1").json()) == 1
    assert later["id"] == r.json()[1]["course_id"]


# ---------- Trennung der Konten ----------

def test_users_cannot_touch_foreign_courses(api):
    c = make_course(api, topics=["Privat"])
    api.as_user(api.user_b)
    assert names(api.client.get("/courses?status=all")) == []
    assert api.client.get("/topics/weak").json() == []
    assert api.client.get(f"/courses/{c['id']}").status_code == 404
    assert api.client.patch(f"/courses/{c['id']}", json={"name": "x"}).status_code == 404
    assert api.client.delete(f"/courses/{c['id']}").status_code == 404
    assert api.client.post(f"/courses/{c['id']}/topics", json={"title": "x"}).status_code == 404
    assert api.client.patch(f"/topics/{c['topics'][0]['id']}", json={"level": 3}).status_code == 404
    assert api.client.delete(f"/topics/{c['topics'][0]['id']}").status_code == 404
    assert api.client.get(f"/courses/{uuid.uuid4()}").status_code == 404
