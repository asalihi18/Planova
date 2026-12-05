"""Testaufbau: Jeder Test läuft in einer Transaktion, die am Ende zurückgerollt wird.

Die Tests laufen gegen die echte Datenbank (Supabase), hinterlassen dort aber nichts.
"Jetzt" ist fest auf Freitag, 4. Dezember 2026, 11:50 Uhr Wiener Zeit gesetzt.
"""
import uuid
from collections.abc import Iterator
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import engine, get_db
from app.deps import get_now
from app.main import app

VIENNA = ZoneInfo("Europe/Vienna")
NOW = datetime(2026, 12, 4, 11, 50, tzinfo=VIENNA)


def local(day: int, hour: int = 12, minute: int = 0, month: int = 12) -> str:
    """ISO-Zeitpunkt in Wiener Zeit, z. B. local(4, 18) → 4.12.2026 18:00."""
    return datetime(2026, month, day, hour, minute, tzinfo=VIENNA).isoformat()


@pytest.fixture
def db() -> Iterator[Session]:
    conn = engine.connect()
    outer = conn.begin()
    session = Session(bind=conn, join_transaction_mode="create_savepoint", expire_on_commit=False)
    try:
        yield session
    finally:
        session.close()
        outer.rollback()
        conn.close()


def _make_user(db: Session, name: str) -> uuid.UUID:
    uid = uuid.uuid4()
    db.execute(
        text("""
            insert into auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
            values (:id, 'authenticated', 'authenticated', :email, jsonb_build_object('first_name', cast(:name as text)), now(), now())
        """),
        {"id": uid, "email": f"test-{uid}@planova.test", "name": name},
    )
    return uid


class Api:
    """Testclient mit umschaltbarem Nutzer."""

    def __init__(self, db: Session):
        self.db = db
        self.user_a = _make_user(db, "Anna")
        self.user_b = _make_user(db, "Ben")
        self.user = self.user_a
        app.dependency_overrides[get_db] = lambda: db
        app.dependency_overrides[get_current_user_id] = lambda: self.user
        app.dependency_overrides[get_now] = lambda: NOW
        self.client = TestClient(app)

    def as_user(self, uid: uuid.UUID) -> "Api":
        self.user = uid
        return self

    def course(self, name: str = "Algorithmen", user: uuid.UUID | None = None) -> str:
        cid = self.db.execute(
            text("insert into courses (user_id, name, color) values (:u, :n, 'ol-600') returning id"),
            {"u": user or self.user, "n": name},
        ).scalar_one()
        return str(cid)

    def topic(self, course_id: str, title: str = "Graphen", user: uuid.UUID | None = None) -> str:
        tid = self.db.execute(
            text("insert into topics (user_id, course_id, title) values (:u, :c, :t) returning id"),
            {"u": user or self.user, "c": course_id, "t": title},
        ).scalar_one()
        return str(tid)

    def task(self, **body) -> dict:
        body.setdefault("title", "Aufgabe")
        r = self.client.post("/tasks", json=body)
        assert r.status_code == 201, r.text
        return r.json()


@pytest.fixture
def api(db: Session) -> Iterator[Api]:
    yield Api(db)
    app.dependency_overrides.clear()
