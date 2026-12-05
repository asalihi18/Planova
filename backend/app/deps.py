"""Kleine gemeinsame Abhängigkeiten."""
from datetime import UTC, datetime


def get_now() -> datetime:
    """Aktuelle Zeit (UTC). In Tests überschrieben, damit „heute“ fest ist."""
    return datetime.now(UTC)
