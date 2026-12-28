"""erinnerungen gesehen

Revision ID: 3c1f0b7a9d52
Revises: 78168861f634
Create Date: 2026-12-28 23:20:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '3c1f0b7a9d52'
down_revision: Union[str, Sequence[str], None] = '78168861f634'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'reminder_state',
        sa.Column('user_id', sa.Uuid(), nullable=False),
        sa.Column('seen_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['auth.users.id'], name=op.f('fk_reminder_state_user_id_users'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id', name=op.f('pk_reminder_state')),
    )
    op.execute("ALTER TABLE public.reminder_state ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('reminder_state')
