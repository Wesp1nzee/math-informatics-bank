"""One-to-one lessons with a single, revocable guest slot."""
import sqlalchemy as sa
from alembic import op

from app.db.base import UUIDType

revision = "1f9ce035b7aa"
down_revision = "b6032912fafc"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "lessons",
        sa.Column("id", UUIDType(), primary_key=True),
        sa.Column("owner_id", UUIDType(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("invitation", sa.String(64)),
        sa.Column("ended_at", sa.DateTime()),
        sa.Column("request_id", UUIDType()),
        sa.Column("guest_name", sa.String(64)),
        sa.Column("guest_hash", sa.String(64)),
        sa.Column("admitted", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_lessons_owner_id", "lessons", ["owner_id"])


def downgrade() -> None:
    op.drop_table("lessons")
