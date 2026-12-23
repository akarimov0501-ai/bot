from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, PKBigInt, utcnow


class BotContact(Base):
    """Foydalanuvchiga qaysi bot yoza olishi. bot_id — Telegram'dagi raqam (asosiy bot ham shu yerda)."""

    __tablename__ = "bot_contacts"
    __table_args__ = (UniqueConstraint("user_id", "bot_id", name="uq_bot_contacts_user_bot"),)

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    bot_id: Mapped[int] = mapped_column(BigInteger, index=True)
    can_message: Mapped[bool] = mapped_column(Boolean, default=True)
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    blocked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class OrderMessage(Base):
    """Buyurtma chekining har bir nusxasi. Telegram xabarni faqat uni yuborgan botga tahrirlatadi."""

    __tablename__ = "order_messages"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("shop_orders.id", ondelete="CASCADE"), index=True)
    bot_id: Mapped[int] = mapped_column(BigInteger)
    chat_id: Mapped[int] = mapped_column(BigInteger)
    message_id: Mapped[int] = mapped_column(BigInteger)
    kind: Mapped[str] = mapped_column(String(16))  # channel | owner
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
