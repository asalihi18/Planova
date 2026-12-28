"""aufgaben in arbeit

Revision ID: c41a8e6f2d07
Revises: b27f5d90e1a4
Create Date: 2026-12-29 01:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'c41a8e6f2d07'
down_revision: Union[str, Sequence[str], None] = 'b27f5d90e1a4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('tasks', sa.Column('in_progress', sa.Boolean(), server_default=sa.text('false'), nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('tasks', 'in_progress')
