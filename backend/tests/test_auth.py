"""Prüfung der Supabase-Login-Tokens (mit selbst erzeugtem Schlüsselpaar)."""
import time
import uuid

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app import auth
from app.auth import get_current_user_id
from app.config import get_settings
from app.main import app

ISSUER = get_settings().jwt_issuer
PRIVATE = ec.generate_private_key(ec.SECP256R1())
OTHER = ec.generate_private_key(ec.SECP256R1())


@pytest.fixture
def client(api, monkeypatch):
    """Echte Anmeldeprüfung statt festem Testnutzer; Schlüssel kommt aus dem Test."""
    del app.dependency_overrides[get_current_user_id]
    monkeypatch.setattr(auth, "signing_key", lambda token, settings: PRIVATE.public_key())
    return api.client


def token(sub: uuid.UUID | str, key=PRIVATE, alg: str = "ES256", **claims) -> str:
    now = int(time.time())
    payload = {
        "sub": str(sub), "aud": "authenticated", "role": "authenticated", "iss": ISSUER,
        "iat": now, "exp": now + 3600, "email": "test@planova.test", **claims,
    }
    payload = {k: v for k, v in payload.items() if v is not None}
    return jwt.encode(payload, key, algorithm=alg)


def auth_header(tok: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {tok}"}


def test_valid_token_sees_own_tasks(api, client):
    created = client.post("/tasks", json={"title": "Meins"}, headers=auth_header(token(api.user_a)))
    assert created.status_code == 201
    r = client.get("/tasks", headers=auth_header(token(api.user_a)))
    assert r.status_code == 200
    assert [t["title"] for t in r.json()] == ["Meins"]
    # … und Nutzer B sieht sie mit seinem Token nicht
    assert client.get("/tasks", headers=auth_header(token(api.user_b))).json() == []


def test_missing_token(client):
    r = client.get("/tasks")
    assert r.status_code == 401
    assert r.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    "make, detail",
    [
        (lambda u: token(u, exp=int(time.time()) - 120), "Sitzung abgelaufen"),
        (lambda u: token(u, aud="anon"), "Ungültiges Token"),
        (lambda u: token(u, iss="https://fremd.supabase.co/auth/v1"), "Ungültiges Token"),
        (lambda u: token(u, key=OTHER), "Ungültiges Token"),                 # falsche Signatur
        (lambda u: token(u, role="anon"), "Ungültiges Token"),
        (lambda u: token(u, is_anonymous=True), "Ungültiges Token"),
        (lambda u: token(u, exp=None), "Ungültiges Token"),                  # ohne Ablaufzeit
        (lambda u: token("kein-uuid"), "Ungültiges Token"),
        (lambda u: token(u, key="geheim", alg="HS256"), "Ungültiges Token"),  # anderer Algorithmus
        (lambda u: "abc.def.ghi", "Ungültiges Token"),
    ],
)
def test_rejected_tokens(api, client, make, detail):
    r = client.get("/tasks", headers=auth_header(make(api.user_a)))
    assert r.status_code == 401
    assert r.json()["detail"] == detail


def test_wrong_scheme(api, client):
    r = client.get("/tasks", headers={"Authorization": f"Basic {token(api.user_a)}"})
    assert r.status_code == 401


def test_auth_service_unreachable(api, client, monkeypatch):
    def fail(token, settings):
        raise jwt.PyJWKClientConnectionError("down")

    monkeypatch.setattr(auth, "signing_key", fail)
    r = client.get("/tasks", headers=auth_header(token(api.user_a)))
    assert r.status_code == 503


def test_health_needs_no_login(client):
    assert client.get("/health").status_code == 200
