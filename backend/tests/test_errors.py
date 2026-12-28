"""Tests für verständliche Fehlermeldungen."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.errors import register_error_handlers


@pytest.mark.parametrize(("sql", "status"), [
    ("select * from gibt_es_nicht", 503), ("select gibt_es_nicht from tasks", 503), ("select 1 +", 500),
])
def test_missing_migration_is_explained(api, sql, status):
    app = FastAPI()
    register_error_handlers(app)
    app.get("/x")(lambda: api.db.execute(text(sql)))
    r = TestClient(app, raise_server_exceptions=False).get("/x")
    assert r.status_code == status
    assert ("alembic upgrade head" in r.text) == (status == 503)
