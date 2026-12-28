"""bilder in notizen

Revision ID: b27f5d90e1a4
Revises: 8e4d2a61c7b3
Create Date: 2026-12-29 00:40:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'b27f5d90e1a4'
down_revision: Union[str, Sequence[str], None] = '8e4d2a61c7b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'note_images',
        sa.Column('mime', sa.String(length=20), nullable=False),
        sa.Column('size', sa.Integer(), nullable=False),
        sa.Column('data', sa.LargeBinary(), nullable=False),
        sa.Column('unused_since', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('id', sa.Uuid(), server_default=sa.text('gen_random_uuid()'), nullable=False),
        sa.Column('user_id', sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['auth.users.id'], name=op.f('fk_note_images_user_id_users'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_note_images')),
    )
    op.create_index(op.f('ix_note_images_user_id'), 'note_images', ['user_id'], unique=False)
    op.execute("ALTER TABLE public.note_images ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('note_images')
