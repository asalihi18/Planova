"""HTTP-Endpunkte für Notizen."""
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.notes import NoteRepository
from app.schemas.notes import LinkCreate, LinkTarget, NoteCreate, NoteList, NoteOut, NoteUpdate, TagOut
from app.services.notes import NoteService

router = APIRouter(prefix="/notes", tags=["Notizen"])

Search = Annotated[str | None, Query(max_length=200)]


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
) -> NoteService:
    return NoteService(NoteRepository(db, user_id), now)


Service = Annotated[NoteService, Depends(get_service)]


@router.get("", response_model=NoteList, summary="Notizen mit Vorschau; angeheftete zuerst, dann zuletzt geändert")
def list_notes(
    service: Service,
    q: Search = None,
    pinned: bool | None = None,
    course_id: uuid.UUID | None = None,
    tag: Annotated[str | None, Query(max_length=50)] = None,
):
    return service.list(q, pinned, course_id, tag)


@router.get("/tags", response_model=list[TagOut], summary="Verwendete Tags, häufigste zuerst")
def tags(service: Service):
    return service.tags()


@router.post("", response_model=NoteOut, status_code=status.HTTP_201_CREATED, summary="Notiz anlegen")
def create(data: NoteCreate, service: Service):
    return service.create(data)


@router.get("/{note_id}", response_model=NoteOut, summary="Notiz mit Inhalt und Verknüpfungen")
def get(note_id: uuid.UUID, service: Service):
    return service.get(note_id)


@router.patch("/{note_id}", response_model=NoteOut, summary="Notiz ändern (auch automatisches Speichern)")
def update(note_id: uuid.UUID, data: NoteUpdate, service: Service):
    return service.update(note_id, data)


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Notiz löschen")
def delete(note_id: uuid.UUID, service: Service) -> Response:
    service.delete(note_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{note_id}/link-targets", response_model=list[LinkTarget], summary="Vorschläge zum Verknüpfen")
def link_targets(note_id: uuid.UUID, service: Service, q: Search = None):
    return service.targets(note_id, q)


@router.post(
    "/{note_id}/links", response_model=NoteOut, status_code=status.HTTP_201_CREATED, summary="Eintrag verknüpfen"
)
def add_link(note_id: uuid.UUID, data: LinkCreate, service: Service):
    return service.add_link(note_id, data)


@router.delete("/{note_id}/links/{link_id}", response_model=NoteOut, summary="Verknüpfung entfernen")
def delete_link(note_id: uuid.UUID, link_id: uuid.UUID, service: Service):
    return service.delete_link(note_id, link_id)
