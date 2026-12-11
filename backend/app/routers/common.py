"""Eigenes Profil lesen."""
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.errors import NotFoundError
from app.models import Profile
from app.schemas.common import ProfileOut

router = APIRouter()

UserId = Annotated[uuid.UUID, Depends(get_current_user_id)]
Db = Annotated[Session, Depends(get_db)]


@router.get("/me", response_model=ProfileOut, tags=["Konto"], summary="Eigenes Profil")
def get_me(db: Db, user_id: UserId):
    profile = db.get(Profile, user_id)
    if profile is None:
        raise NotFoundError("Profil")
    return profile
