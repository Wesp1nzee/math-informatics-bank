from __future__ import annotations

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "a79e1f8a552e"
down_revision: str | None = "b6032912fafc"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "seo_changes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("host", sa.String(length=253), nullable=False),
        sa.Column("path", sa.String(length=512), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("reason", sa.String(), nullable=False),
        sa.Column(
            "before",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column(
            "after",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("applied", sa.DateTime(), nullable=True),
        sa.Column(
            "results",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_seo_changes")),
    )
    op.create_index(op.f("ix_seo_changes_path"), "seo_changes", ["path"], unique=False)
    op.create_index(op.f("ix_seo_changes_status"), "seo_changes", ["status"], unique=False)
    op.create_table(
        "seo_snapshots",
        sa.Column("feed", sa.String(length=32), nullable=False),
        sa.Column("host", sa.String(length=253), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column(
            "data",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("feed", "host", "day", name=op.f("pk_seo_snapshots")),
    )
    op.create_table(
        "seo_state",
        sa.Column("key", sa.String(length=320), nullable=False),
        sa.Column(
            "value",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_seo_state")),
    )
    op.create_table(
        "seo_usage",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("created", sa.DateTime(), nullable=False),
        sa.Column("signature", sa.String(length=64), nullable=False),
        sa.Column("micro_usd", sa.Integer(), nullable=False),
        sa.Column("tokens", sa.Integer(), nullable=True),
        sa.Column(
            "response",
            sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"),
            nullable=True,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_seo_usage")),
    )
    op.create_index(op.f("ix_seo_usage_created"), "seo_usage", ["created"], unique=False)
    op.create_index(op.f("ix_seo_usage_signature"), "seo_usage", ["signature"], unique=False)
    op.add_column("tutor_leads", sa.Column("landing_path", sa.String(length=512), nullable=True))
    op.add_column("tutor_leads", sa.Column("landing_host", sa.String(length=253), nullable=True))


def downgrade() -> None:
    op.drop_column("tutor_leads", "landing_path")
    op.drop_column("tutor_leads", "landing_host")
    op.drop_index(op.f("ix_seo_usage_signature"), table_name="seo_usage")
    op.drop_index(op.f("ix_seo_usage_created"), table_name="seo_usage")
    op.drop_table("seo_usage")
    op.drop_table("seo_state")
    op.drop_table("seo_snapshots")
    op.drop_index(op.f("ix_seo_changes_status"), table_name="seo_changes")
    op.drop_index(op.f("ix_seo_changes_path"), table_name="seo_changes")
    op.drop_table("seo_changes")
