"""create shop_debtors and shop_debt_entries tables

Revision ID: 0009_debt_ledger
Revises: 0008_feature_flags
Create Date: 2026-12-22
"""

from alembic import op
import sqlalchemy as sa

from app.db.base import PKBigInt


revision = "0009_debt_ledger"
down_revision = "0008_feature_flags"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "shop_debtors",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("shop_id", PKBigInt, sa.ForeignKey("shops.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("phone", sa.String(32), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("shop_id", "phone", name="uq_shop_debtors_shop_phone"),
    )
    op.create_index("ix_shop_debtors_shop_id", "shop_debtors", ["shop_id"])

    op.create_table(
        "shop_debt_entries",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column(
            "debtor_id", PKBigInt, sa.ForeignKey("shop_debtors.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("note", sa.String(255), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("request_id", sa.String(64), nullable=False),
        sa.Column(
            "created_by_id", PKBigInt, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "cancelled_by_id", PKBigInt, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("debtor_id", "request_id", name="uq_shop_debt_entries_request"),
    )
    op.create_index("ix_shop_debt_entries_debtor_id", "shop_debt_entries", ["debtor_id"])


def downgrade() -> None:
    op.drop_table("shop_debt_entries")
    op.drop_table("shop_debtors")
