"""Xabar yetkazish: bot_contacts, order_messages va shop_orders nazorat ustunlari.

Revision ID: 0008_notification_delivery
Revises: 0007_product_image_urls
Create Date: 2026-12-22
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.db.base import PKBigInt

revision: str = "0008_notification_delivery"
down_revision: Union[str, None] = "0007_product_image_urls"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "bot_contacts",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("user_id", PKBigInt, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("bot_id", sa.BigInteger(), nullable=False),
        sa.Column("can_message", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("blocked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "bot_id", name="uq_bot_contacts_user_bot"),
    )
    op.create_index("ix_bot_contacts_user_id", "bot_contacts", ["user_id"])
    op.create_index("ix_bot_contacts_bot_id", "bot_contacts", ["bot_id"])

    op.create_table(
        "order_messages",
        sa.Column("id", PKBigInt, primary_key=True, autoincrement=True),
        sa.Column("order_id", PKBigInt, sa.ForeignKey("shop_orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column("bot_id", sa.BigInteger(), nullable=False),
        sa.Column("chat_id", sa.BigInteger(), nullable=False),
        sa.Column("message_id", sa.BigInteger(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_order_messages_order_id", "order_messages", ["order_id"])

    op.add_column(
        "shop_orders",
        sa.Column("receipt_attempts", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column("shop_orders", sa.Column("first_response_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("shop_orders", sa.Column("reminded_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("shop_orders", "reminded_at")
    op.drop_column("shop_orders", "first_response_at")
    op.drop_column("shop_orders", "receipt_attempts")
    op.drop_index("ix_order_messages_order_id", table_name="order_messages")
    op.drop_table("order_messages")
    op.drop_index("ix_bot_contacts_bot_id", table_name="bot_contacts")
    op.drop_index("ix_bot_contacts_user_id", table_name="bot_contacts")
    op.drop_table("bot_contacts")
