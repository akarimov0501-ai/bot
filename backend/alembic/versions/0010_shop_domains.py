"""create shop_domains table

Revision ID: 0010_shop_domains
Revises: 0009_debt_ledger
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa

from app.db.base import PKBigInt


revision = "0010_shop_domains"
down_revision = "0009_debt_ledger"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "shop_domains",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("shop_id", PKBigInt, sa.ForeignKey("shops.id", ondelete="CASCADE"), nullable=False),
        sa.Column("domain", sa.String(255), nullable=False),
        sa.Column("txt_value", sa.String(64), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("shop_id", name="uq_shop_domains_shop"),
    )
    op.create_index(
        "uq_shop_domains_verified",
        "shop_domains",
        ["domain"],
        unique=True,
        postgresql_where=sa.text("verified_at IS NOT NULL"),
        sqlite_where=sa.text("verified_at IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_table("shop_domains")
