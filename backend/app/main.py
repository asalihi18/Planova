"""Einstiegspunkt der Planova-API. Start: uvicorn app.main:app --reload"""
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.errors import register_error_handlers
from app.routers import account, calendar, calendar_sources, courses, focus, habits, note_images, notes, reminders, search, tasks

app = FastAPI(title="Planova API", version="0.13.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,   # Frontend (Vite) darf zugreifen
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
register_error_handlers(app)
app.include_router(tasks.router)
app.include_router(courses.router)
app.include_router(calendar.router)
app.include_router(calendar_sources.router)
app.include_router(focus.router)
app.include_router(habits.router)
app.include_router(note_images.router)
app.include_router(notes.router)
app.include_router(reminders.router)
app.include_router(search.router)
app.include_router(account.router)


@app.get("/health", tags=["System"])
def health(db: Session = Depends(get_db)) -> dict[str, str]:
    db.execute(text("select 1"))
    return {"status": "ok", "database": "ok"}
