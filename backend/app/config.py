"""Einstellungen aus backend/.env (bzw. Umgebungsvariablen)."""
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


@dataclass(frozen=True)
class Settings:
    database_url: str
    supabase_url: str                 # https://<projekt>.supabase.co
    cors_origins: list[str]

    @property
    def jwt_issuer(self) -> str:
        return f"{self.supabase_url}/auth/v1"

    @property
    def jwks_url(self) -> str:
        """Öffentliche Schlüssel, mit denen Supabase die Login-Tokens signiert."""
        return f"{self.supabase_url}/auth/v1/.well-known/jwks.json"


@lru_cache
def get_settings() -> Settings:
    origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173")
    return Settings(
        database_url=os.environ["DATABASE_URL"],
        supabase_url=os.environ["SUPABASE_URL"].strip().rstrip("/"),
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
    )
