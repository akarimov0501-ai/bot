"""Create payment_invoices table for Click/Payme wallet top-up.

Revision ID: 0003_payment_invoices
Revises: 0002_shop_last_order_number
Create Date: 2026-12-11
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.db.base import PKBigInt

revision: str = "0003_payment_invoices"
down_revision: Union[str, None] = "0002_shop_last_order_number"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "payment_invoices",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("user_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(32), nullable=False),
        sa.Column("amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="pending"),
        sa.Column("external_id", sa.String(128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_payment_invoices_user_id", "payment_invoices", ["user_id"])
    op.create_index("ix_payment_invoices_provider", "payment_invoices", ["provider"])
    op.create_index("ix_payment_invoices_status", "payment_invoices", ["status"])
    op.create_index("ix_payment_invoices_external_id", "payment_invoices", ["external_id"])


def downgrade() -> None:
    op.drop_index("ix_payment_invoices_external_id", table_name="payment_invoices")
    op.drop_index("ix_payment_invoices_status", table_name="payment_invoices")
    op.drop_index("ix_payment_invoices_provider", table_name="payment_invoices")
    op.drop_index("ix_payment_invoices_user_id", table_name="payment_invoices")
    op.drop_table("payment_invoices")
