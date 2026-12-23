"""link debtors to telegram customers, credit limits and order debts

Revision ID: 0012_debt_customers
Revises: 0011_order_public_token
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa

from app.db.base import PKBigInt


revision = "0012_debt_customers"
down_revision = "0011_order_public_token"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("shop_debtors") as batch:
        batch.add_column(sa.Column("credit_limit", sa.Numeric(15, 2), nullable=True))
        batch.add_column(sa.Column("invite_token", sa.String(32), nullable=True))
        batch.add_column(
            sa.Column(
                "customer_id",
                PKBigInt,
                sa.ForeignKey("users.id", ondelete="SET NULL", name="fk_shop_debtors_customer"),
                nullable=True,
            )
        )
    op.create_index("ix_shop_debtors_invite_token", "shop_debtors", ["invite_token"], unique=True)
    op.create_index("ix_shop_debtors_customer_id", "shop_debtors", ["customer_id"])

    with op.batch_alter_table("shop_debt_entries") as batch:
        batch.add_column(sa.Column("customer_status", sa.String(16), nullable=True))
        batch.add_column(
            sa.Column(
                "order_id",
                PKBigInt,
                sa.ForeignKey("shop_orders.id", ondelete="SET NULL", name="fk_shop_debt_entries_order"),
                nullable=True,
            )
        )
    op.create_index("ix_shop_debt_entries_order_id", "shop_debt_entries", ["order_id"])
    op.create_index("ix_shop_debt_entries_due_date", "shop_debt_entries", ["due_date"])


def downgrade() -> None:
    op.drop_index("ix_shop_debt_entries_due_date", table_name="shop_debt_entries")
    op.drop_index("ix_shop_debt_entries_order_id", table_name="shop_debt_entries")
    with op.batch_alter_table("shop_debt_entries") as batch:
        batch.drop_column("order_id")
        batch.drop_column("customer_status")
    op.drop_index("ix_shop_debtors_customer_id", table_name="shop_debtors")
    op.drop_index("ix_shop_debtors_invite_token", table_name="shop_debtors")
    with op.batch_alter_table("shop_debtors") as batch:
        batch.drop_column("customer_id")
        batch.drop_column("invite_token")
        batch.drop_column("credit_limit")
