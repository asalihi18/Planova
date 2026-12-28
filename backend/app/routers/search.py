"""HTTP-Endpunkt der Suche über alle Bereiche."""
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.search import SearchRepository
from app.schemas.search import SearchResult
from app.services.search import SearchService

router = APIRouter(prefix="/search", tags=["Suche"])


@router.get("", response_model=SearchResult, summary="Aufgaben, Termine, Notizen, Kurse und Routinen durchsuchen")
def search(
    q: Annotated[str, Query(max_length=200)],
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
):
    return SearchService(SearchRepository(db, user_id), now).search(q)
