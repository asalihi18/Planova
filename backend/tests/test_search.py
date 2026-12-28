"""Tests für die Suche über alle Bereiche."""
from sqlalchemy import text

from app.services.search import snippet, split_words
from tests.conftest import local


def create(api, path: str, **body) -> dict:
    r = api.client.post(path, json=body)
    assert r.status_code == 201, r.text
    return r.json()


def search(api, q: str) -> dict:
    r = api.client.get("/search", params={"q": q})
    assert r.status_code == 200, r.text
    return {g["area"]: g for g in r.json()["groups"]}


def titles(api, q: str, area: str) -> list[str]:
    group = search(api, q).get(area)
    return [h["title"] for h in group["hits"]] if group else []


def test_finds_everything(api):
    course = api.course("Raft-Seminar")
    topic = api.topic(course, "Raft im Detail")
    api.task(title="Raft-Paper lesen", due_at=local(7, 18))
    create(api, "/events", title="Vortrag Raft", starts_at=local(4, 15), ends_at=local(4, 16), location="HS 7")
    create(api, "/study-blocks", title="Lernblock", topic_id=topic, starts_at=local(5, 9), ends_at=local(5, 10))
    create(api, "/notes", title="Konsens", content="## Wahl\n\nBleibt der Heartbeat aus, startet **Raft** neu.", tags=["vs"])
    create(api, "/habits", title="Raft wiederholen")

    r = api.client.get("/search", params={"q": "raft"}).json()
    groups = {g["area"]: g for g in r["groups"]}
    assert r["total"] == 7 and {a: g["total"] for a, g in groups.items()} == {
        "tasks": 1, "calendar": 2, "notes": 1, "courses": 2, "habits": 1,
    }
    event, block = groups["calendar"]["hits"]
    assert (event["kind"], event["detail"], event["course"]) == ("event", "HS 7", None)
    assert (block["kind"], block["detail"], block["course"]["name"]) == ("study_block", "Raft im Detail", "Raft-Seminar")
    note = groups["notes"]["hits"][0]
    assert note["snippet"] == "Wahl Bleibt der Heartbeat aus, startet Raft neu." and note["detail"] == "#vs"
    assert [h["kind"] for h in groups["courses"]["hits"]] == ["course", "topic"]


def test_only_own_entries(api):
    mine = api.course("Geheim")
    api.topic(mine, "Geheimes Thema")
    api.task(title="Geheime Aufgabe", subtasks=[])
    for path, body in [
        ("/events", {"starts_at": local(4)}), ("/study-blocks", {"starts_at": local(4, 9), "ends_at": local(4, 10)}),
        ("/notes", {"tags": ["geheim"]}), ("/habits", {}),
    ]:
        create(api, path, title="Geheim", **body)
    assert len(search(api, "geheim")) == 5
    assert api.as_user(api.user_b).client.get("/search", params={"q": "geheim"}).json() == {"total": 0, "groups": []}


def test_every_word_must_match_somewhere(api):
    course = api.course("Netze & Verteilte Systeme")
    api.task(title="Übung 4", course_id=course)
    api.task(title="Übung 5")
    api.task(title="Folien", description="für die Übung in Netze")
    assert set(titles(api, "netze übung", "tasks")) == {"Übung 4", "Folien"}
    assert titles(api, "ÜBUNG 5", "tasks") == ["Übung 5"]
    assert search(api, "netze übung xyz") == {}


def test_task_order_and_details(api):
    api.task(title="Protokoll Labor")
    api.task(title="Labor", due_at=local(20))
    api.task(title="Abgabe", description="Mit dem Labor-Team besprechen")
    api.task(title="Laborbericht", due_at=local(9))
    done = api.task(title="Labor vorbereiten")
    api.client.post(f"/tasks/{done['id']}/complete")
    hits = search(api, "labor")["tasks"]["hits"]
    # genau der Titel, dann Titelanfang, dann im Titel, dann im Text; Erledigtes zuletzt
    assert [h["title"] for h in hits] == ["Labor", "Laborbericht", "Protokoll Labor", "Abgabe", "Labor vorbereiten"]
    assert [h["snippet"] for h in hits] == [None, None, None, "Mit dem Labor-Team besprechen", None]
    assert hits[-1]["state"] == "done"


def test_subtasks_are_found_and_shown(api):
    task = api.task(title="Seminararbeit")
    for title in ("Gliederung schreiben", "Quellen sammeln"):
        create(api, f"/tasks/{task['id']}/subtasks", title=title)
    hit = search(api, "quellen")["tasks"]["hits"][0]
    assert hit["title"] == "Seminararbeit" and hit["detail"] == "Quellen sammeln"


def test_upcoming_events_first_and_series_show_next_date(api):
    def event(title, start, **body):
        create(api, "/events", title=title, starts_at=start, **body)

    event("VO gestern", local(3, 10), ends_at=local(3, 12))
    event("VO nächste Woche", local(11, 10))
    # Serie seit November, freitags 11:00–12:30: läuft um 11:50 gerade
    event("VO Serie", local(6, 11, month=11), ends_at=local(6, 12, 30, month=11), recurrence_rule="FREQ=WEEKLY")
    event("VO beendet", local(2, 9, month=11), recurrence_rule="FREQ=DAILY;COUNT=3")
    create(api, "/study-blocks", title="VO nacharbeiten", starts_at=local(4, 14), ends_at=local(4, 15))

    hits = search(api, "vo")["calendar"]["hits"]
    assert [h["title"] for h in hits] == ["VO Serie", "VO nacharbeiten", "VO nächste Woche", "VO gestern", "VO beendet"]
    assert hits[0]["recurring"] and hits[0]["at"] == local(4, 11)
    assert hits[4]["at"] == local(4, 9, month=11)


def test_notes_word_forms_tags_and_far_snippets(api):
    create(api, "/notes", title="Leader", content="Fülltext und mehr. " * 200 + "Hier stehen die Wahlen im Cluster. " + "Ende. " * 100)
    create(api, "/notes", title="Plan", content="x", tags=["kapitel-7"])
    assert titles(api, "Wahl", "notes") == ["Leader"]
    assert titles(api, "#kapitel-7", "notes") == ["Plan"]
    found = search(api, "cluster")["notes"]["hits"][0]["snippet"]
    assert found.startswith("… ") and found.endswith(" …") and "Wahlen im Cluster" in found and len(found) < 170


def test_topics_only_when_the_topic_itself_matches(api):
    course = api.course("Algorithmen")
    api.topic(course, "Graphen")
    api.topic(course, "Sortieren")
    assert titles(api, "algorithmen", "courses") == ["Algorithmen"]
    assert titles(api, "algorithmen graphen", "courses") == ["Graphen"]


def test_archived_entries_are_marked(api):
    course = api.course("Altes Fach")
    api.db.execute(text("update courses set status = 'completed' where id = :c"), {"c": course})
    habit = create(api, "/habits", title="Altes Training")
    api.client.patch(f"/habits/{habit['id']}", json={"archived": True})
    found = search(api, "altes")
    assert found["courses"]["hits"][0]["state"] == "done" and found["habits"]["hits"][0]["state"] == "archived"


def test_best_group_first_and_limit(api):
    for i in range(23):
        api.task(title=f"Lernplan Teil {i}")
    create(api, "/notes", title="Lernplan", content="")
    r = api.client.get("/search", params={"q": "lernplan"}).json()
    assert [g["area"] for g in r["groups"]] == ["notes", "tasks"]
    assert r["groups"][1]["total"] == 23 and len(r["groups"][1]["hits"]) == 20 and r["total"] == 24


def test_special_characters_and_limits(api):
    api.task(title="100 % fertig_machen \\o/")
    api.task(title="Anderes")
    for q in ("100 %", "fertig_", "\\o/", "'; drop"):
        assert titles(api, q, "tasks") == ([] if "drop" in q else ["100 % fertig_machen \\o/"]), q
    assert titles(api, "%", "tasks") == ["100 % fertig_machen \\o/"]
    for q in ("", "   ", "\x00"):
        assert search(api, q) == {}
    assert api.client.get("/search").status_code == 422
    assert api.client.get("/search", params={"q": "x" * 201}).status_code == 422
    assert api.client.get("/search", params={"q": "a b c d e f g h i j k"}).status_code == 200


def test_split_words_and_snippet():
    assert split_words("#Raft  Wahl Raft #") == ["Raft", "Wahl", "#"]
    assert snippet("kurz", ["x"]) == "kurz"
    long = "wort " * 60 + "Ziel " + "wort " * 60
    assert "Ziel" in snippet(long, ["ziel"])
    assert snippet("a" * 400 + "ziel", ["ziel"]).endswith("ziel")
