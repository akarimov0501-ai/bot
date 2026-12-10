from datetime import datetime
from decimal import Decimal
from typing import Any, Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, JSONBType, PKBigInt, utcnow


class Company(Base):
    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    industry_type: Mapped[str] = mapped_column(String(32))  # poyabzal | tikuv | mebel | erkin
    channel_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    daily_report_hour: Mapped[int] = mapped_column(Integer, default=21)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    members: Mapped[list["CompanyMember"]] = relationship(
        back_populates="company", cascade="all, delete-orphan"
    )
    stages: Mapped[list["ProductionStage"]] = relationship(
        back_populates="company", cascade="all, delete-orphan", order_by="ProductionStage.sort_order"
    )
    models: Mapped[list["ModelsCatalog"]] = relationship(
        back_populates="company", cascade="all, delete-orphan"
    )
    work_logs: Mapped[list["WorkLog"]] = relationship(
        back_populates="company", cascade="all, delete-orphan"
    )
    advances: Mapped[list["Advance"]] = relationship(
        back_populates="company", cascade="all, delete-orphan"
    )
    warehouse_items: Mapped[list["WarehouseItem"]] = relationship(
        back_populates="company", cascade="all, delete-orphan"
    )


class CompanyMember(Base):
    __tablename__ = "company_members"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    telegram_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True, index=True)
    full_name: Mapped[str] = mapped_column(String(255))
    phone: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    role: Mapped[str] = mapped_column(String(32), default="usta")  # owner | brigadir | usta
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    company: Mapped["Company"] = relationship(back_populates="members")


class ProductionTemplate(Base):
    __tablename__ = "production_templates"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    industry_type: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(128))
    default_stages_json: Mapped[list[dict[str, Any]]] = mapped_column(JSONBType, default=list)


class ProductionStage(Base):
    __tablename__ = "production_stages"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(128))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    rate_per_unit: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    company: Mapped["Company"] = relationship(back_populates="stages")


class ModelsCatalog(Base):
    __tablename__ = "models_catalog"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    sku: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    sale_price: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"))
    cost_price: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"))
    image_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    company: Mapped["Company"] = relationship(back_populates="models")


class WorkLog(Base):
    __tablename__ = "work_logs"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    member_id: Mapped[int] = mapped_column(
        ForeignKey("company_members.id", ondelete="CASCADE"), index=True
    )
    model_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("models_catalog.id", ondelete="SET NULL"), nullable=True
    )
    stage_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("production_stages.id", ondelete="SET NULL"), nullable=True
    )
    quantity: Mapped[int] = mapped_column(Integer)
    unit_rate: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"))
    total_pay: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"))
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    channel_message_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    editable_until: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    company: Mapped["Company"] = relationship(back_populates="work_logs")


class Advance(Base):
    __tablename__ = "advances"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    member_id: Mapped[int] = mapped_column(
        ForeignKey("company_members.id", ondelete="CASCADE"), index=True
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(15, 2))
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    given_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    company: Mapped["Company"] = relationship(back_populates="advances")


class WarehouseItem(Base):
    __tablename__ = "warehouse_items"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    unit: Mapped[str] = mapped_column(String(32), default="dona")
    quantity: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"))
    min_threshold: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"))
    unit_cost: Mapped[Decimal] = mapped_column(Numeric(15, 2), default=Decimal("0.00"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    company: Mapped["Company"] = relationship(back_populates="warehouse_items")
