"""add discount reason, expiry and end date to products

Revision ID: 0011_product_deals
Revises: 0010_debt_reminders
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa


revision = "0011_product_deals"
down_revision = "0010_debt_reminders"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("shop_products", sa.Column("discount_reason", sa.String(16), nullable=True))
    op.add_column("shop_products", sa.Column("discount_note", sa.String(255), nullable=True))
    op.add_column("shop_products", sa.Column("discount_ends_on", sa.Date(), nullable=True))
    op.add_column("shop_products", sa.Column("expires_on", sa.Date(), nullable=True))
    op.add_column("shop_order_items", sa.Column("discount_info", sa.String(512), nullable=True))


def downgrade() -> None:
    op.drop_column("shop_order_items", "discount_info")
    op.drop_column("shop_products", "expires_on")
    op.drop_column("shop_products", "discount_ends_on")
    op.drop_column("shop_products", "discount_note")
    op.drop_column("shop_products", "discount_reason")
