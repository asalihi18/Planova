"""Einstellungen aus backend/.env (bzw. Umgebungsvariablen)."""
import os
import uuid
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


@dataclass(frozen=True)
class Settings:
    database_url: str
    app_env: str                      # development | production
    dev_user_id: uuid.UUID | None     # nur lokal: fester Nutzer, solange es keinen Login gibt
    cors_origins: list[str]

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"


@lru_cache
def get_settings() -> Settings:
    dev_user = os.environ.get("DEV_USER_ID", "").strip()
    origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173")
    return Settings(
        database_url=os.environ["DATABASE_URL"],
        app_env=os.environ.get("APP_ENV", "development").strip().lower(),
        dev_user_id=uuid.UUID(dev_user) if dev_user else None,
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
    )
