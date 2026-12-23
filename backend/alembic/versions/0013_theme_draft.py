"""add storefront design draft and revision to shops

Revision ID: 0013_theme_draft
Revises: 0012_deal_alerts
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0013_theme_draft"
down_revision = "0012_deal_alerts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "shops", sa.Column("theme_rev", sa.Integer(), nullable=False, server_default="0")
    )
    op.add_column(
        "shops",
        sa.Column(
            "theme_draft",
            postgresql.JSONB().with_variant(sa.JSON(), "sqlite"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("shops", "theme_draft")
    op.drop_column("shops", "theme_rev")
