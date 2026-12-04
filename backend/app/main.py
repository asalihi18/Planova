"""Einstiegspunkt der Planova-API. Start: uvicorn app.main:app --reload"""
from fastapi import Depends, FastAPI
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_db

app = FastAPI(title="Planova API", version="0.1.0")


@app.get("/health")
def health(db: Session = Depends(get_db)) -> dict[str, str]:
    """Prüft, ob die API läuft und die Datenbank erreichbar ist."""
    db.execute(text("select 1"))
    return {"status": "ok", "database": "ok"}
