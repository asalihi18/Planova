"""Wer stellt die Anfrage?

Das Frontend meldet sich bei Supabase an und schickt das Zugangs-Token (JWT) bei jeder
Anfrage mit: `Authorization: Bearer <token>`. Hier wird geprüft, dass das Token
- von unserem Supabase-Projekt signiert ist (öffentlicher Schlüssel, ES256),
- noch gültig ist und für angemeldete Nutzer ausgestellt wurde.
Die Nutzer-ID steht im Feld `sub`. Alle Router hängen nur an get_current_user_id.
"""
import uuid
from functools import lru_cache
from typing import Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings, get_settings

ALGORITHMS = ["ES256", "RS256"]
AUDIENCE = "authenticated"

bearer = HTTPBearer(auto_error=False, description="Supabase-Zugangs-Token")


def _unauthorized(detail: str = "Nicht angemeldet") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


@lru_cache
def _jwks_client(url: str) -> jwt.PyJWKClient:
    # Schlüssel werden zwischengespeichert; bei einem neuen Schlüssel (kid) wird nachgeladen
    return jwt.PyJWKClient(url, cache_keys=True, lifespan=3600, timeout=5)


def signing_key(token: str, settings: Settings) -> Any:
    """Passenden öffentlichen Schlüssel für das Token holen (in Tests ersetzt)."""
    return _jwks_client(settings.jwks_url).get_signing_key_from_jwt(token).key


def decode_token(token: str, settings: Settings) -> dict[str, Any]:
    try:
        key = signing_key(token, settings)
    except jwt.PyJWKClientConnectionError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Anmeldedienst nicht erreichbar") from exc
    except jwt.PyJWTError as exc:
        raise _unauthorized("Ungültiges Token") from exc
    try:
        claims = jwt.decode(
            token,
            key,
            algorithms=ALGORITHMS,
            audience=AUDIENCE,
            issuer=settings.jwt_issuer,
            leeway=30,
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise _unauthorized("Sitzung abgelaufen") from exc
    except jwt.PyJWTError as exc:
        raise _unauthorized("Ungültiges Token") from exc
    if claims.get("role") != "authenticated" or claims.get("is_anonymous"):
        raise _unauthorized("Ungültiges Token")
    return claims


def get_current_user_id(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    settings: Settings = Depends(get_settings),
) -> uuid.UUID:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()
    claims = decode_token(credentials.credentials, settings)
    try:
        return uuid.UUID(claims["sub"])
    except (ValueError, TypeError) as exc:
        raise _unauthorized("Ungültiges Token") from exc
