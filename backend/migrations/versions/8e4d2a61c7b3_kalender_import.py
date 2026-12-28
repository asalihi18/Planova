"""kalender import

Revision ID: 8e4d2a61c7b3
Revises: 3c1f0b7a9d52
Create Date: 2026-12-28 23:55:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '8e4d2a61c7b3'
down_revision: Union[str, Sequence[str], None] = '3c1f0b7a9d52'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('calendar_sources', sa.Column('category', sa.String(length=12), server_default='lecture', nullable=False))
    op.add_column('calendar_sources', sa.Column('checked_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('calendar_sources', sa.Column('last_error', sa.String(length=300), nullable=True))
    op.add_column('calendar_sources', sa.Column(
        'title_settings', postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'{}'::jsonb"), nullable=False,
    ))
    op.create_check_constraint(
        op.f('ck_calendar_sources_category'), 'calendar_sources', "category in ('lecture','appointment','private')",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(op.f('ck_calendar_sources_category'), 'calendar_sources', type_='check')
    op.drop_column('calendar_sources', 'title_settings')
    op.drop_column('calendar_sources', 'last_error')
    op.drop_column('calendar_sources', 'checked_at')
    op.drop_column('calendar_sources', 'category')
