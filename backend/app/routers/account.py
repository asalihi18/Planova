"""HTTP-Endpunkte für Profil und Konto."""
import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.deps import get_now
from app.repositories.account import AccountRepository
from app.schemas.account import AccountDelete, ProfileOut, ProfileUpdate
from app.services.account import AccountService

router = APIRouter(prefix="/me", tags=["Konto"])


def get_service(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
    now: datetime = Depends(get_now),
) -> AccountService:
    return AccountService(AccountRepository(db, user_id), now)


Service = Annotated[AccountService, Depends(get_service)]


@router.get("", response_model=ProfileOut, summary="Eigenes Profil")
def get_me(service: Service):
    return service.get()


@router.patch("", response_model=ProfileOut, summary="Profil ändern")
def update_me(data: ProfileUpdate, service: Service):
    return service.update(data)


@router.get("/export", summary="Alle eigenen Daten herunterladen")
def export(service: Service, file_format: Annotated[Literal["json", "csv"], Query(alias="format")] = "json") -> Response:
    if file_format == "csv":
        content, media_type, ending = service.export_csv(), "application/zip", "zip"
    else:
        content, media_type, ending = service.export_json(), "application/json", "json"
    return Response(
        content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="planova-export.{ending}"',
            "Cache-Control": "no-store",
        },
    )


# POST statt DELETE, weil manche Server den Inhalt einer DELETE-Anfrage verwerfen
@router.post("/delete", status_code=status.HTTP_204_NO_CONTENT, summary="Konto mit allen Daten löschen")
def delete_me(data: AccountDelete, service: Service) -> Response:
    service.delete(data)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
