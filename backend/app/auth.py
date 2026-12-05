"""Wer stellt die Anfrage?

Übergangslösung bis zum Login: Lokal (APP_ENV ≠ production) gilt der Nutzer aus DEV_USER_ID.
Im Login-Schritt wird das durch die Prüfung des Supabase-JWT (Authorization: Bearer …) ersetzt;
alle Router hängen nur an get_current_user_id und müssen dann nicht geändert werden.
"""
import uuid

from fastapi import Depends, HTTPException, status

from app.config import Settings, get_settings


def get_current_user_id(settings: Settings = Depends(get_settings)) -> uuid.UUID:
    if settings.dev_user_id and not settings.is_production:
        return settings.dev_user_id
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Nicht angemeldet",
        headers={"WWW-Authenticate": "Bearer"},
    )
