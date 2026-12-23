"""discount reason, best-before and discount end dates

Revision ID: 0013_discount_reasons
Revises: 0012_debt_customers
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa


revision = "0013_discount_reasons"
down_revision = "0012_debt_customers"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("shop_products", sa.Column("discount_reason", sa.String(32), nullable=True))
    op.add_column("shop_products", sa.Column("discount_note", sa.String(200), nullable=True))
    op.add_column("shop_products", sa.Column("best_before", sa.Date(), nullable=True))
    op.add_column("shop_products", sa.Column("discount_ends_on", sa.Date(), nullable=True))
    op.add_column("shop_order_items", sa.Column("discount_text", sa.String(300), nullable=True))


def downgrade() -> None:
    op.drop_column("shop_order_items", "discount_text")
    op.drop_column("shop_products", "discount_ends_on")
    op.drop_column("shop_products", "best_before")
    op.drop_column("shop_products", "discount_note")
    op.drop_column("shop_products", "discount_reason")
