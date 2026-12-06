"""Kurse und eigenes Profil lesen. Anlegen und Bearbeiten folgen mit dem Bereich „Lernen“."""
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.errors import NotFoundError
from app.models import Course, Profile
from app.schemas.common import CourseOut, ProfileOut

router = APIRouter()

UserId = Annotated[uuid.UUID, Depends(get_current_user_id)]
Db = Annotated[Session, Depends(get_db)]


@router.get("/courses", response_model=list[CourseOut], tags=["Kurse"], summary="Eigene Kurse")
def list_courses(
    db: Db,
    user_id: UserId,
    status: Annotated[Literal["active", "completed", "archived", "all"], Query()] = "active",
):
    stmt = select(Course).where(Course.user_id == user_id)
    if status != "all":
        stmt = stmt.where(Course.status == status)
    return db.scalars(stmt.order_by(Course.position, Course.name)).all()


@router.get("/me", response_model=ProfileOut, tags=["Konto"], summary="Eigenes Profil")
def get_me(db: Db, user_id: UserId):
    profile = db.get(Profile, user_id)
    if profile is None:
        raise NotFoundError("Profil")
    return profile
