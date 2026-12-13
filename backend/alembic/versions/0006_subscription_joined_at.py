"""add joined_at to subscriptions

Revision ID: 0006_subscription_joined_at
Revises: 0005_drop_legacy_unused_tables
Create Date: 2026-12-13
"""

from alembic import op
import sqlalchemy as sa


revision = "0006_subscription_joined_at"
down_revision = "0005_drop_legacy_unused_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "subscriptions",
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=True),
    )
    # Mavjud pro yoki avvaldan free bo'lgan do'konlarni joined deb belgilaymiz
    op.execute(
        "UPDATE subscriptions SET joined_at = created_at "
        "WHERE pro_ends_at IS NOT NULL OR plan IN ('pro', 'free')"
    )


def downgrade() -> None:
    op.drop_column("subscriptions", "joined_at")
