"""Add last_order_number column to shops for atomic order numbering.

Revision ID: 0002_shop_last_order_number
Revises: 0001_initial
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_shop_last_order_number"
down_revision: Union[str, None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "shops",
        sa.Column(
            "last_order_number",
            sa.Integer(),
            nullable=False,
            server_default="100",
        ),
    )
    op.execute(
        """
        UPDATE shops
        SET last_order_number = COALESCE(
            (SELECT MAX(order_number) FROM shop_orders WHERE shop_orders.shop_id = shops.id),
            100
        )
        """
    )


def downgrade() -> None:
    op.drop_column("shops", "last_order_number")
