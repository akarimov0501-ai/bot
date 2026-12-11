"""Add Stage 3 marketing tools: delivery fee, compare_at_price, promocodes, and shop staff.

Revision ID: 0004_stage3_marketing_tools
Revises: 0003_payment_invoices
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.db.base import PKBigInt

revision: str = "0004_stage3_marketing_tools"
down_revision: Union[str, None] = "0003_payment_invoices"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "shops",
        sa.Column("delivery_fee", sa.Numeric(15, 2), nullable=False, server_default="0"),
    )
    op.add_column(
        "shops",
        sa.Column("free_delivery_threshold", sa.Numeric(15, 2), nullable=True),
    )

    op.add_column(
        "shop_products",
        sa.Column("compare_at_price", sa.Numeric(15, 2), nullable=True),
    )

    op.add_column(
        "shop_orders",
        sa.Column("subtotal_amount", sa.Numeric(15, 2), nullable=False, server_default="0"),
    )
    op.add_column(
        "shop_orders",
        sa.Column("delivery_fee", sa.Numeric(15, 2), nullable=False, server_default="0"),
    )
    op.add_column(
        "shop_orders",
        sa.Column("discount_amount", sa.Numeric(15, 2), nullable=False, server_default="0"),
    )
    op.add_column(
        "shop_orders",
        sa.Column("promocode_code", sa.String(64), nullable=True),
    )
    op.execute("UPDATE shop_orders SET subtotal_amount = total_amount WHERE subtotal_amount = 0")

    op.create_table(
        "shop_promocodes",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("shop_id", PKBigInt, sa.ForeignKey("shops.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code", sa.String(64), nullable=False),
        sa.Column("discount_type", sa.String(16), nullable=False),
        sa.Column("discount_value", sa.Numeric(15, 2), nullable=False),
        sa.Column("min_order_amount", sa.Numeric(15, 2), nullable=False, server_default="0"),
        sa.Column("max_uses", sa.Integer, nullable=True),
        sa.Column("uses_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("shop_id", "code", name="uq_shop_promocodes_shop_code"),
    )
    op.create_index("ix_shop_promocodes_shop_id", "shop_promocodes", ["shop_id"])
    op.create_index("ix_shop_promocodes_code", "shop_promocodes", ["code"])

    op.create_table(
        "shop_staff",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("shop_id", PKBigInt, sa.ForeignKey("shops.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(32), nullable=False, server_default="operator"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("shop_id", "user_id", name="uq_shop_staff_shop_user"),
    )
    op.create_index("ix_shop_staff_shop_id", "shop_staff", ["shop_id"])
    op.create_index("ix_shop_staff_user_id", "shop_staff", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_shop_staff_user_id", table_name="shop_staff")
    op.drop_index("ix_shop_staff_shop_id", table_name="shop_staff")
    op.drop_table("shop_staff")

    op.drop_index("ix_shop_promocodes_code", table_name="shop_promocodes")
    op.drop_index("ix_shop_promocodes_shop_id", table_name="shop_promocodes")
    op.drop_table("shop_promocodes")

    op.drop_column("shop_orders", "promocode_code")
    op.drop_column("shop_orders", "discount_amount")
    op.drop_column("shop_orders", "delivery_fee")
    op.drop_column("shop_orders", "subtotal_amount")

    op.drop_column("shop_products", "compare_at_price")

    op.drop_column("shops", "free_delivery_threshold")
    op.drop_column("shops", "delivery_fee")
