"""add discount time to products and buyer alerts about new discounts

Revision ID: 0012_deal_alerts
Revises: 0011_product_deals
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa

from app.db.base import PKBigInt


revision = "0012_deal_alerts"
down_revision = "0011_product_deals"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "shop_products", sa.Column("discounted_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.create_table(
        "deal_alerts",
        sa.Column(
            "user_id",
            PKBigInt,
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
            autoincrement=False,
        ),
        sa.Column("region", sa.String(128), nullable=False),
        sa.Column("district", sa.String(128), nullable=True),
        sa.Column("seen_until", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("deal_alerts")
    op.drop_column("shop_products", "discounted_at")
