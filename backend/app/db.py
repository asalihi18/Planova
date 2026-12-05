"""Datenbank-Grundlagen: Basisklasse für Modelle, Verbindung und Session."""
from collections.abc import Iterator

from sqlalchemy import Column, MetaData, Table, Uuid, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

# Einheitliche Namen für Indizes und Constraints, damit Migrationen stabil bleiben
NAMING = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING)


# Login-Tabelle von Supabase (Schema "auth"). Sie gehört Supabase, wir legen sie nie an;
# sie steht hier nur, damit unsere Tabellen per Fremdschlüssel darauf verweisen können.
auth_users = Table("users", Base.metadata, Column("id", Uuid, primary_key=True), schema="auth")

engine = create_engine(get_settings().database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """FastAPI-Abhängigkeit: eine Session pro Anfrage."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
