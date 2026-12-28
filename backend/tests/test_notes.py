"""Notizen-API. Heute = Freitag, 4.12.2026."""
import uuid

import pytest
from sqlalchemy import text

from app.services.notes import excerpt
from tests.conftest import local


def note(api, **body) -> dict:
    r = api.client.post("/notes", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def listed(api, **params) -> dict:
    r = api.client.get("/notes", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def titles(api, **params) -> list[str]:
    return [n["title"] for n in listed(api, **params)["items"]]


def age(api, note_id: str, days: int) -> None:
    """now() ist innerhalb einer Transaktion fest, daher das Änderungsdatum von Hand setzen."""
    api.db.execute(
        text("update notes set updated_at = now() - make_interval(days => :d) where id = :id"),
        {"d": days, "id": note_id},
    )
    api.db.expire_all()


def test_excerpt():
    md = ("## Leader Election\n\nJeder Knoten ist **Follower** oder *Leader*, siehe [Paper](https://x.at).\n\n"
          "- [x] gelesen\n- `AppendEntries` in snake_case_name\n\n---\n1. Ende \\* 2 &lt; 3")
    assert excerpt(md) == ("Leader Election Jeder Knoten ist Follower oder Leader, siehe Paper. gelesen "
                           "AppendEntries in snake_case_name Ende * 2 < 3")
    assert excerpt("") == ""
    long = excerpt("Wort " * 100)
    assert long.endswith("Wort …") and len(long) <= 162


def test_create_empty_and_full(api):
    empty = note(api)
    assert empty["title"] == "" and empty["content"] == "" and empty["tags"] == [] and empty["links"] == []
    course = api.course()
    full = note(api, title="  Raft \n Konsens ", content="# Hallo\n", pinned=True, course_id=course,
                tags=["#Prüfung", "Kapitel 7", "prüfung", " "])
    assert full["title"] == "Raft Konsens" and full["content"] == "# Hallo\n"
    assert full["tags"] == ["kapitel-7", "prüfung"] and full["course_id"] == course
    data = listed(api)
    assert (data["total"], data["pinned_total"]) == (2, 1)
    assert data["items"][0]["excerpt"] == "Hallo"


@pytest.mark.parametrize("body", [
    {"title": "x" * 201},
    {"content": "x" * 200_001},
    {"tags": ["x" * 51]},
    {"tags": [str(i) for i in range(21)]},
    {"course_id": str(uuid.uuid4())},
])
def test_create_rejects(api, body):
    assert api.client.post("/notes", json=body).status_code == 422


def test_order_and_filters(api):
    course = api.course()
    a = note(api, title="A", tags=["prüfung"])
    b = note(api, title="B", course_id=course)
    c = note(api, title="C", pinned=True, tags=["prüfung", "idee"])
    age(api, a["id"], 1)
    age(api, b["id"], 2)
    age(api, c["id"], 9)
    assert titles(api) == ["C", "A", "B"]
    assert titles(api, pinned=True) == ["C"]
    assert titles(api, course_id=course) == ["B"]
    assert titles(api, tag="prüfung") == ["C", "A"]
    assert listed(api, tag="gibtsnicht") == {"total": 3, "pinned_total": 1, "items": []}
    assert api.client.get("/notes/tags").json() == [{"name": "prüfung", "count": 2}, {"name": "idee", "count": 1}]


def test_search(api):
    note(api, title="Konsens", content="Der Candidate gewinnt die Wahlen nach einem zufälligen Timeout.")
    note(api, title="Prolog", content="100% Logik", tags=["kapitel7"])
    assert titles(api, q="Wahl") == ["Konsens"]
    assert titles(api, q="zufälliges") == ["Konsens"]            # Wortstamm
    assert titles(api, q="olog") == ["Prolog"]                   # Wortteil
    assert titles(api, q="#kapitel") == ["Prolog"]
    assert titles(api, q="100%") == ["Prolog"]
    assert titles(api, q="0%L") == []                            # % ist kein Platzhalter
    assert titles(api, q="\"' & | !(") == []                     # Sonderzeichen sind harmlos


def test_update_text_and_metadata(api):
    n = note(api, title="Alt", content="eins", tags=["a"])
    age(api, n["id"], 3)
    before = api.client.get(f"/notes/{n['id']}").json()["updated_at"]

    # Anheften, Kurs und Tags ändern das Datum nicht
    course = api.course()
    r = api.client.patch(f"/notes/{n['id']}", json={"pinned": True, "course_id": course, "tags": ["b"]})
    assert r.status_code == 200, r.text
    assert r.json()["pinned"] and r.json()["tags"] == ["b"] and r.json()["updated_at"] == before
    assert [t["name"] for t in api.client.get("/notes/tags").json()] == ["b"]
    assert api.db.scalar(text("select count(*) from tags where user_id = :u"), {"u": api.user_a}) == 1

    # gleicher Text ändert nichts, neuer Text schon
    assert api.client.patch(f"/notes/{n['id']}", json={"content": "eins"}).json()["updated_at"] == before
    r = api.client.patch(f"/notes/{n['id']}", json={"content": "zwei", "title": ""})
    assert r.json()["content"] == "zwei" and r.json()["title"] == "" and r.json()["updated_at"] > before
    for bad in ({"title": None}, {"content": None}, {"tags": None}):
        assert api.client.patch(f"/notes/{n['id']}", json=bad).status_code == 422


def test_links_to_everything(api):
    n = note(api, title="Raft")
    other = note(api, title="Paxos")
    task = api.task(title="Folien lesen", due_at=local(7))
    event = api.client.post("/events", json={"title": "VO Netze", "starts_at": local(7, 10),
                                             "recurrence_rule": "FREQ=WEEKLY"}).json()
    block = api.client.post("/study-blocks", json={"title": "Lernblock", "starts_at": local(4, 15),
                                                   "ends_at": local(4, 16)}).json()
    url = f"/notes/{n['id']}/links"
    for kind, target in (("task", task), ("event", event), ("study_block", block), ("note", other)):
        r = api.client.post(url, json={"kind": kind, "target_id": target["id"]})
        assert r.status_code == 201, r.text
    assert len(api.client.post(url, json={"kind": "task", "target_id": task["id"]}).json()["links"]) == 4   # doppelt

    links = {x["kind"]: x for x in r.json()["links"]}
    assert links["task"]["title"] == "Folien lesen" and not links["task"]["done"]
    assert links["event"]["recurring"] and links["study_block"]["at"]

    # Notizen sind von beiden Seiten verknüpft und lassen sich von beiden Seiten lösen
    back = api.client.get(f"/notes/{other['id']}").json()["links"]
    assert [(x["kind"], x["title"]) for x in back] == [("note", "Raft")]
    r = api.client.post(f"/notes/{other['id']}/links", json={"kind": "note", "target_id": n["id"]})
    assert len(r.json()["links"]) == 1
    assert api.client.delete(f"/notes/{other['id']}/links/{back[0]['id']}").json()["links"] == []
    assert len(api.client.get(f"/notes/{n['id']}").json()["links"]) == 3

    # gelöschte Aufgabe verschwindet aus den Verknüpfungen
    api.client.delete(f"/tasks/{task['id']}")
    api.db.expire_all()
    assert "task" not in {x["kind"] for x in api.client.get(f"/notes/{n['id']}").json()["links"]}


def test_link_rejects(api):
    n = note(api, title="Raft")
    url = f"/notes/{n['id']}/links"
    assert api.client.post(url, json={"kind": "note", "target_id": n["id"]}).status_code == 422
    assert api.client.post(url, json={"kind": "task", "target_id": str(uuid.uuid4())}).status_code == 422
    assert api.client.post(url, json={"kind": "course", "target_id": n["id"]}).status_code == 422
    assert api.client.delete(f"{url}/{uuid.uuid4()}").status_code == 404


def test_link_targets(api):
    n = note(api, title="Raft")
    note(api, title="Paxos")
    note(api)                                                     # ohne Titel: kein Vorschlag
    task = api.task(title="Folien Kapitel 7")
    api.task(title="Einkaufen")
    url = f"/notes/{n['id']}/link-targets"
    assert {t["title"] for t in api.client.get(url).json()} == {"Paxos", "Folien Kapitel 7", "Einkaufen"}
    assert [t["title"] for t in api.client.get(url, params={"q": "kapitel"}).json()] == ["Folien Kapitel 7"]
    api.client.post(f"/notes/{n['id']}/links", json={"kind": "task", "target_id": task["id"]})
    assert api.client.get(url, params={"q": "kapitel"}).json() == []


def test_delete_and_course_delete(api):
    course = api.course()
    n = note(api, title="Raft", course_id=course, tags=["x"])
    api.client.delete(f"/courses/{course}")
    api.db.expire_all()
    assert api.client.get(f"/notes/{n['id']}").json()["course_id"] is None      # Notiz bleibt
    assert api.client.delete(f"/notes/{n['id']}").status_code == 204
    assert api.client.get(f"/notes/{n['id']}").status_code == 404
    assert api.client.get("/notes/tags").json() == []


def test_other_users_are_isolated(api):
    n = note(api, title="Geheim", tags=["privat"])
    m = note(api, title="Zwei")
    task = api.task(title="Meine Aufgabe")
    link = api.client.post(f"/notes/{n['id']}/links", json={"kind": "note", "target_id": m["id"]}).json()["links"][0]
    course = api.course()
    api.as_user(api.user_b)
    assert listed(api) == {"total": 0, "pinned_total": 0, "items": []}
    assert titles(api, q="Geheim") == [] and api.client.get("/notes/tags").json() == []
    url = f"/notes/{n['id']}"
    assert api.client.get(url).status_code == 404
    assert api.client.patch(url, json={"title": "x"}).status_code == 404
    assert api.client.delete(url).status_code == 404
    assert api.client.get(f"{url}/link-targets").status_code == 404
    assert api.client.delete(f"{url}/links/{link['id']}").status_code == 404
    mine = note(api, title="Ben", tags=["privat"])
    assert api.client.post("/notes", json={"course_id": course}).status_code == 422
    for kind, target in (("note", n["id"]), ("task", task["id"])):
        r = api.client.post(f"/notes/{mine['id']}/links", json={"kind": kind, "target_id": target})
        assert r.status_code == 422
    assert api.client.get(f"/notes/{mine['id']}/link-targets").json() == []
    api.as_user(api.user_a)
    assert api.client.get(url).json()["tags"] == ["privat"]


def test_search_sees_text_not_markdown_escapes(api):
    """Der Editor speichert Sonderzeichen maskiert (a\\_b, &lt;); gesucht wird, was man auf dem Bildschirm sieht."""
    note(api, title="Code", content="snake\\_case und 2 \\* 3 &lt; 7 &amp; \\alpha")
    # Angefangene Wörter: die findet die Volltextsuche nicht, nur der Vergleich mit dem sichtbaren Text
    for q in ("snake_c", "2 * 3 < 7 & ", "nake_ca", "\\alph"):
        assert titles(api, q=q) == ["Code"], q
