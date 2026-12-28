"""Tests der Aufgaben-API. Heute = Fr 4.12.2026, Woche = Mo 30.11. bis So 6.12."""
import uuid

from tests.conftest import local


def titles(resp) -> list[str]:
    assert resp.status_code == 200, resp.text
    return [t["title"] for t in resp.json()]


# ---------- Anlegen & Lesen ----------

def test_create_with_defaults(api):
    t = api.task(title="  Übungsblatt 7  ")
    assert t["title"] == "Übungsblatt 7"
    assert t["priority"] == "mid"
    assert t["done"] is False and t["done_at"] is None
    assert t["course"] is None and t["subtasks"] == []
    assert t["subtasks_total"] == 0

    r = api.client.get(f"/tasks/{t['id']}")
    assert r.status_code == 200 and r.json()["id"] == t["id"]


def test_create_with_course_and_subtasks(api):
    course = api.course("Datenbanken")
    t = api.task(title="Projekt", course_id=course, priority="high", due_at=local(8, 23, 59),
                 subtasks=["ER-Modell", "SQL-Skript", "Bericht"])
    assert t["course"]["name"] == "Datenbanken"
    assert [s["title"] for s in t["subtasks"]] == ["ER-Modell", "SQL-Skript", "Bericht"]
    assert (t["subtasks_done"], t["subtasks_total"]) == (0, 3)


def test_topic_sets_course(api):
    course = api.course()
    topic = api.topic(course)
    t = api.task(title="Wiederholen", topic_id=topic)
    assert t["course_id"] == course


def test_foreign_or_unknown_course_rejected(api):
    foreign = api.course("Fremd", user=api.user_b)
    for cid in (foreign, str(uuid.uuid4())):
        r = api.client.post("/tasks", json={"title": "x", "course_id": cid})
        assert r.status_code == 422
        assert r.json()["detail"][0]["loc"] == ["body", "course_id"]


def test_topic_of_other_course_rejected(api):
    c1, c2 = api.course("A"), api.course("B")
    r = api.client.post("/tasks", json={"title": "x", "course_id": c1, "topic_id": api.topic(c2)})
    assert r.status_code == 422


def test_validation_errors(api):
    bad = [
        {"title": ""},
        {"title": "   "},
        {"title": "x" * 201},
        {"title": "x", "priority": "dringend"},
        {"title": "x", "due_at": "2026-12-04T10:00:00"},     # ohne Zeitzone
        {"title": "x", "recurrence_rule": "JEDEN MONTAG"},
    ]
    for body in bad:
        assert api.client.post("/tasks", json=body).status_code == 422, body


# ---------- Ansichten, Filter, Sortierung ----------

def _seed_views(api):
    api.task(title="Überfällig", due_at=local(2, 10))
    api.task(title="Heute", due_at=local(4, 18))
    api.task(title="Sonntag", due_at=local(6, 20))
    api.task(title="Nächste Woche", due_at=local(9, 9))
    api.task(title="Ohne Datum")
    done = api.task(title="Heute erledigt", due_at=local(4, 9))
    api.client.post(f"/tasks/{done['id']}/complete")


def test_views(api):
    _seed_views(api)
    assert titles(api.client.get("/tasks")) == ["Überfällig", "Heute", "Sonntag", "Nächste Woche", "Ohne Datum"]
    assert titles(api.client.get("/tasks?view=today")) == ["Überfällig", "Heute"]
    assert titles(api.client.get("/tasks?view=week")) == ["Überfällig", "Heute", "Sonntag"]
    assert titles(api.client.get("/tasks?view=overdue")) == ["Überfällig"]
    assert titles(api.client.get("/tasks?view=today&status=done")) == ["Heute erledigt"]
    assert titles(api.client.get("/tasks?view=today&status=all")) == ["Überfällig", "Heute", "Heute erledigt"]


def test_counts(api):
    _seed_views(api)
    api.task(title="Wichtig", priority="high")
    r = api.client.get("/tasks/counts")
    assert r.json() == {"all": 6, "today": 2, "week": 3, "overdue": 1, "high": 1}


def test_priority_filter_and_sort(api):
    api.task(title="Niedrig", priority="low", due_at=local(5))
    api.task(title="Hoch", priority="high", due_at=local(5))
    api.task(title="Mittel", due_at=local(5))
    assert titles(api.client.get("/tasks")) == ["Hoch", "Mittel", "Niedrig"]
    assert titles(api.client.get("/tasks?priority=high&priority=low")) == ["Hoch", "Niedrig"]


def test_course_filter_and_search(api):
    course = api.course()
    api.task(title="Dijkstra implementieren", course_id=course)
    api.task(title="Einkaufen", description="Milch & 100% Kakao")
    assert titles(api.client.get(f"/tasks?course_id={course}")) == ["Dijkstra implementieren"]
    assert titles(api.client.get("/tasks?q=dijkstra")) == ["Dijkstra implementieren"]
    assert titles(api.client.get("/tasks?q=100%25")) == ["Einkaufen"]
    assert titles(api.client.get("/tasks?q=_")) == []


# ---------- Ändern ----------

def test_partial_update(api):
    course = api.course()
    t = api.task(title="Alt", course_id=course, description="bleibt")
    r = api.client.patch(f"/tasks/{t['id']}", json={"title": "Neu", "course_id": None})
    assert r.status_code == 200
    body = r.json()
    assert body["title"] == "Neu" and body["course_id"] is None and body["course"] is None
    assert body["description"] == "bleibt"


def test_update_rejects_null_title_and_foreign_course(api):
    t = api.task()
    assert api.client.patch(f"/tasks/{t['id']}", json={"title": None}).status_code == 422
    foreign = api.course(user=api.user_b)
    assert api.client.patch(f"/tasks/{t['id']}", json={"course_id": foreign}).status_code == 422


def test_changing_course_drops_old_topic(api):
    c1, c2 = api.course("A"), api.course("B")
    t = api.task(topic_id=api.topic(c1))
    r = api.client.patch(f"/tasks/{t['id']}", json={"course_id": c2})
    assert r.json()["course_id"] == c2 and r.json()["topic_id"] is None


# ---------- Erledigen & Wiederholen ----------

def test_complete_and_reopen(api):
    t = api.task()
    r = api.client.post(f"/tasks/{t['id']}/complete")
    assert r.status_code == 200
    assert r.json()["task"]["done"] is True
    assert r.json()["task"]["done_at"].startswith("2026-12-04T10:50")   # 11:50 Wien = 10:50 UTC
    assert r.json()["next"] is None

    r = api.client.post(f"/tasks/{t['id']}/reopen")
    assert r.json()["done"] is False and r.json()["done_at"] is None


def move(api, task_id, status):
    r = api.client.put(f"/tasks/{task_id}/status", json={"status": status})
    assert r.status_code == 200, r.text
    return r.json()


def test_move_through_the_board(api):
    t = api.task()
    assert t["in_progress"] is False
    moved = move(api, t["id"], "doing")["task"]
    assert (moved["in_progress"], moved["done"]) == (True, False)
    done = move(api, t["id"], "done")["task"]
    assert done["done"] is True and done["done_at"].startswith("2026-12-04T10:50")
    back = move(api, t["id"], "todo")["task"]
    assert (back["in_progress"], back["done"], back["done_at"]) == (False, False, None)


def test_reopen_returns_to_the_former_column(api):
    t = api.task()
    move(api, t["id"], "doing")
    api.client.post(f"/tasks/{t['id']}/complete")
    assert api.client.post(f"/tasks/{t['id']}/reopen").json()["in_progress"] is True


def test_move_repeating_task_to_done_creates_next_as_todo(api):
    t = api.task(due_at="2026-12-04T09:00:00+01:00", recurrence_rule="FREQ=DAILY")
    move(api, t["id"], "doing")
    nxt = move(api, t["id"], "done")["next"]
    assert nxt["due_at"].startswith("2026-12-05") and nxt["in_progress"] is False
    assert move(api, t["id"], "done")["next"] is None               # zweimal erledigen legt nichts doppelt an


def test_move_rejects_unknown_column_and_foreign_task(api):
    t = api.task()
    assert api.client.put(f"/tasks/{t['id']}/status", json={"status": "later"}).status_code == 422
    r = api.as_user(api.user_b).client.put(f"/tasks/{t['id']}/status", json={"status": "doing"})
    assert r.status_code == 404


def test_weekly_recurrence_creates_next(api):
    t = api.task(title="Wochenreview", due_at=local(4, 18), recurrence_rule="FREQ=WEEKLY",
                 subtasks=["Kalender", "Inbox"])
    api.client.patch(f"/tasks/{t['id']}/subtasks/{t['subtasks'][0]['id']}", json={"done": True})

    r = api.client.post(f"/tasks/{t['id']}/complete").json()
    nxt = r["next"]
    assert nxt["title"] == "Wochenreview"
    assert nxt["due_at"].startswith("2026-12-11T17:00")                 # 18:00 Wien
    assert [s["done"] for s in nxt["subtasks"]] == [False, False]
    assert r["task"]["recurrence_rule"] is None
    assert nxt["recurrence_rule"] == "FREQ=WEEKLY"

    # zweimal erledigen erzeugt keine weitere Aufgabe
    again = api.client.post(f"/tasks/{t['id']}/complete").json()
    assert again["next"] is None
    assert titles(api.client.get("/tasks")) == ["Wochenreview"]


def test_recurrence_keeps_local_time_across_dst(api):
    t = api.task(due_at=local(26, 9, month=10), recurrence_rule="FREQ=MONTHLY")   # Okt.: Winterzeit ab 25.10.
    api.client.patch(f"/tasks/{t['id']}", json={"due_at": "2026-03-27T09:00:00+01:00"})
    nxt = api.client.post(f"/tasks/{t['id']}/complete").json()["next"]
    assert nxt["due_at"].startswith("2026-04-27T07:00")                 # 9:00 Sommerzeit = 7:00 UTC


# ---------- Unteraufgaben ----------

def test_subtask_crud(api):
    t = api.task(subtasks=["A"])
    r = api.client.post(f"/tasks/{t['id']}/subtasks", json={"title": "B"})
    assert r.status_code == 201
    subs = r.json()["subtasks"]
    assert [s["title"] for s in subs] == ["A", "B"]

    r = api.client.patch(f"/tasks/{t['id']}/subtasks/{subs[1]['id']}", json={"done": True, "title": "B2"})
    assert (r.json()["subtasks_done"], r.json()["subtasks"][1]["title"]) == (1, "B2")

    r = api.client.delete(f"/tasks/{t['id']}/subtasks/{subs[0]['id']}")
    assert [s["title"] for s in r.json()["subtasks"]] == ["B2"]

    assert api.client.delete(f"/tasks/{t['id']}/subtasks/{uuid.uuid4()}").status_code == 404


# ---------- Löschen & Trennung der Konten ----------

def test_delete(api):
    t = api.task(subtasks=["A"])
    assert api.client.delete(f"/tasks/{t['id']}").status_code == 204
    assert api.client.get(f"/tasks/{t['id']}").status_code == 404
    assert api.client.delete(f"/tasks/{t['id']}").status_code == 404


def test_users_cannot_see_each_other(api):
    t = api.task(title="Privat")
    api.as_user(api.user_b)
    assert titles(api.client.get("/tasks")) == []
    assert api.client.get("/tasks/counts").json()["all"] == 0
    assert api.client.get(f"/tasks/{t['id']}").status_code == 404
    assert api.client.patch(f"/tasks/{t['id']}", json={"title": "Gehackt"}).status_code == 404
    assert api.client.post(f"/tasks/{t['id']}/complete").status_code == 404
    assert api.client.post(f"/tasks/{t['id']}/subtasks", json={"title": "x"}).status_code == 404
    assert api.client.delete(f"/tasks/{t['id']}").status_code == 404
    api.as_user(api.user_a)
    assert titles(api.client.get("/tasks")) == ["Privat"]
