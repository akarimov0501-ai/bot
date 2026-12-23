"""add public_token to shop_orders

Revision ID: 0015_order_public_token
Revises: 0014_shop_domains
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa


revision = "0015_order_public_token"
down_revision = "0014_shop_domains"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("shop_orders", sa.Column("public_token", sa.String(32), nullable=True))
    op.create_index("ix_shop_orders_public_token", "shop_orders", ["public_token"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_shop_orders_public_token", table_name="shop_orders")
    op.drop_column("shop_orders", "public_token")
