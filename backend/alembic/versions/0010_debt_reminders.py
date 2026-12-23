"""add customer link, credit limit and order reference to the debt ledger

Revision ID: 0010_debt_reminders
Revises: 0009_debt_ledger
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa

from app.db.base import PKBigInt


revision = "0010_debt_reminders"
down_revision = "0009_debt_ledger"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("shop_debtors") as batch:
        batch.add_column(sa.Column("credit_limit", sa.Numeric(15, 2), nullable=True))
        batch.add_column(sa.Column("invite_token", sa.String(32), nullable=True))
        batch.add_column(sa.Column("customer_id", PKBigInt, nullable=True))
        batch.create_unique_constraint("uq_shop_debtors_invite_token", ["invite_token"])
        batch.create_foreign_key(
            "fk_shop_debtors_customer_id", "users", ["customer_id"], ["id"], ondelete="SET NULL"
        )
        batch.create_index("ix_shop_debtors_customer_id", ["customer_id"])

    with op.batch_alter_table("shop_debt_entries") as batch:
        batch.add_column(sa.Column("order_id", PKBigInt, nullable=True))
        batch.add_column(sa.Column("customer_status", sa.String(16), nullable=True))
        batch.create_foreign_key(
            "fk_shop_debt_entries_order_id", "shop_orders", ["order_id"], ["id"], ondelete="SET NULL"
        )
        batch.create_index("ix_shop_debt_entries_order_id", ["order_id"])


def downgrade() -> None:
    with op.batch_alter_table("shop_debt_entries") as batch:
        batch.drop_index("ix_shop_debt_entries_order_id")
        batch.drop_constraint("fk_shop_debt_entries_order_id", type_="foreignkey")
        batch.drop_column("customer_status")
        batch.drop_column("order_id")

    with op.batch_alter_table("shop_debtors") as batch:
        batch.drop_index("ix_shop_debtors_customer_id")
        batch.drop_constraint("fk_shop_debtors_customer_id", type_="foreignkey")
        batch.drop_constraint("uq_shop_debtors_invite_token", type_="unique")
        batch.drop_column("customer_id")
        batch.drop_column("invite_token")
        batch.drop_column("credit_limit")
