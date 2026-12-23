from datetime import date, datetime
from decimal import Decimal
from typing import Any, Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, JSONBType, PKBigInt, utcnow


def default_theme_config() -> dict[str, Any]:
    return {
        "theme": {
            "style": "classic",
            "mode": "light",
            "primary_color": "#1A6B72",
            "background_color": "#EEF2F5",
            "card_color": "#FFFFFF",
            "text_color": "#102542",
            "border_radius": "md",
            "layout": "grid_2",
        },
        "branding": {
            "logo_url": None,
            "hero_banner_url": None,
            "promo_banners": [],
        },
        "texts": {
            "hero_title": None,
            "hero_subtitle": None,
            "announcement": None,
            "add_to_cart_label": "Savatga",
            "checkout_label": "Buyurtma berish",
            "footer_note": None,
            "about_text": None,
            "faqs": [],
        },
        "blocks": [],
        "sections_order": ["hero", "announcement", "promos", "categories", "products", "info", "footer"],
        "sections_hidden": [],
        "pages": [],
    }


class Shop(Base):
    __tablename__ = "shops"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    slug: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(255))
    is_public: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    region: Mapped[str] = mapped_column(String(128), index=True)
    district: Mapped[str] = mapped_column(String(128), index=True)
    category_type: Mapped[str] = mapped_column(String(64), index=True)
    channel_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)

    payment_cash_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    payment_card_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    payment_card_number: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    payment_card_holder: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)

    work_hours_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONBType, nullable=True)
    min_prep_hours: Mapped[int] = mapped_column(Integer, default=0)
    delivery_fee: Mapped[Decimal] = mapped_column(
        Numeric(15, 2), default=Decimal("0.00"), server_default="0"
    )
    free_delivery_threshold: Mapped[Optional[Decimal]] = mapped_column(
        Numeric(15, 2), nullable=True
    )
    last_order_number: Mapped[int] = mapped_column(Integer, default=100, server_default="100")
    theme_config: Mapped[dict[str, Any]] = mapped_column(JSONBType, default=default_theme_config)
    # Chop etilgan dizayn har o'zgarganda oshadi: Tahrirxona eskirgan qoralamani shundan biladi
    theme_rev: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Tahrirxona qoralamasi: {"config", "base_rev", "saved_at"} (app/services/page_editor.py).
    # Faqat Tahrirxonaga kerak, shuning uchun do'kon bilan birga yuklanmaydi
    theme_draft: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSONBType, nullable=True, deferred=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    categories: Mapped[list["ShopCategory"]] = relationship(
        back_populates="shop", cascade="all, delete-orphan", order_by="ShopCategory.sort_order"
    )
    products: Mapped[list["ShopProduct"]] = relationship(
        back_populates="shop", cascade="all, delete-orphan", order_by="ShopProduct.sort_order"
    )
    orders: Mapped[list["ShopOrder"]] = relationship(
        back_populates="shop", cascade="all, delete-orphan", order_by="ShopOrder.created_at.desc()"
    )
    promocodes: Mapped[list["ShopPromocode"]] = relationship(
        back_populates="shop", cascade="all, delete-orphan", order_by="ShopPromocode.created_at.desc()"
    )
    staff: Mapped[list["ShopStaff"]] = relationship(
        back_populates="shop", cascade="all, delete-orphan", order_by="ShopStaff.created_at.desc()"
    )


class ShopCategory(Base):
    __tablename__ = "shop_categories"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(128))
    emoji: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    shop: Mapped["Shop"] = relationship(back_populates="categories")
    products: Mapped[list["ShopProduct"]] = relationship(back_populates="category")


class ShopProduct(Base):
    __tablename__ = "shop_products"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("shop_categories.id", ondelete="SET NULL"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(255))
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    price: Mapped[Decimal] = mapped_column(Numeric(15, 2))
    compare_at_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(15, 2), nullable=True)
    # Arzonlashtirish sababi va muddatlari, qoidalari: app/services/deals.py
    discount_reason: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    discount_note: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    discount_ends_on: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    expires_on: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    # Sabab birinchi yozilgan payt: xaridorlarga yangi chegirma sifatida xabar qilinadi
    discounted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    unit: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    image_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_urls: Mapped[Optional[list[str]]] = mapped_column(JSONBType, nullable=True, default=None)
    emoji: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    is_available: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    shop: Mapped["Shop"] = relationship(back_populates="products")
    category: Mapped[Optional["ShopCategory"]] = relationship(back_populates="products")


class DealAlert(Base):
    """Xaridorning roziligi: hududidagi yangi arzonlashtirilganlar haqida kunlik xabar."""

    __tablename__ = "deal_alerts"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    region: Mapped[str] = mapped_column(String(128))
    # Bo'sh bo'lsa, butun viloyat
    district: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    # Shu paytgacha bo'lgan chegirmalar haqida xabar berilgan
    seen_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ShopOrder(Base):
    __tablename__ = "shop_orders"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id", ondelete="CASCADE"), index=True)
    customer_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    order_number: Mapped[int] = mapped_column(Integer)
    subtotal_amount: Mapped[Decimal] = mapped_column(
        Numeric(15, 2), default=Decimal("0.00"), server_default="0"
    )
    delivery_fee: Mapped[Decimal] = mapped_column(
        Numeric(15, 2), default=Decimal("0.00"), server_default="0"
    )
    discount_amount: Mapped[Decimal] = mapped_column(
        Numeric(15, 2), default=Decimal("0.00"), server_default="0"
    )
    promocode_code: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(15, 2))
    pickup_type: Mapped[str] = mapped_column(String(16))  # pickup | delivery
    address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    delivery_time: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    payment_method: Mapped[str] = mapped_column(String(16))  # cash | card
    customer_name: Mapped[str] = mapped_column(String(255))
    customer_phone: Mapped[str] = mapped_column(String(32))
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    payment_receipt_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(32), default="new", index=True
    )  # new | accepted | preparing | on_the_way | completed | cancelled
    # Telegramsiz xaridor buyurtma holatini shu maxfiy havola orqali ko'radi
    public_token: Mapped[Optional[str]] = mapped_column(
        String(32), unique=True, index=True, nullable=True
    )
    channel_message_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    receipt_attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    first_response_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    reminded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    shop: Mapped["Shop"] = relationship(back_populates="orders")
    items: Mapped[list["ShopOrderItem"]] = relationship(
        back_populates="order", cascade="all, delete-orphan"
    )


class ShopOrderItem(Base):
    __tablename__ = "shop_order_items"

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("shop_orders.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("shop_products.id", ondelete="SET NULL"), nullable=True
    )
    product_name: Mapped[str] = mapped_column(String(255))
    unit: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(15, 2))
    quantity: Mapped[int] = mapped_column(Integer)
    line_total: Mapped[Decimal] = mapped_column(Numeric(15, 2))
    # Buyurtma paytidagi arzonlashtirish sababi
    discount_info: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)

    order: Mapped["ShopOrder"] = relationship(back_populates="items")


class ShopPromocode(Base):
    __tablename__ = "shop_promocodes"
    __table_args__ = (UniqueConstraint("shop_id", "code", name="uq_shop_promocodes_shop_code"),)

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(64), index=True)
    discount_type: Mapped[str] = mapped_column(String(16))  # percent | fixed
    discount_value: Mapped[Decimal] = mapped_column(Numeric(15, 2))
    min_order_amount: Mapped[Decimal] = mapped_column(
        Numeric(15, 2), default=Decimal("0.00"), server_default="0"
    )
    max_uses: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    uses_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    shop: Mapped["Shop"] = relationship(back_populates="promocodes")


class ShopStaff(Base):
    __tablename__ = "shop_staff"
    __table_args__ = (UniqueConstraint("shop_id", "user_id", name="uq_shop_staff_shop_user"),)

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(32), default="operator")  # manager | operator
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    shop: Mapped["Shop"] = relationship(back_populates="staff")


class ShopDebtor(Base):
    """Nasiya oluvchi mijoz. Telegram foydalanuvchisi bo'lishi shart emas."""

    __tablename__ = "shop_debtors"
    __table_args__ = (UniqueConstraint("shop_id", "phone", name="uq_shop_debtors_shop_phone"),)

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(128))
    phone: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    # Bo'sh bo'lsa, chegara yo'q
    credit_limit: Mapped[Optional[Decimal]] = mapped_column(Numeric(15, 2), nullable=True)
    # Bir martalik taklif havolasi kaliti: mijoz ulangach o'chiriladi
    invite_token: Mapped[Optional[str]] = mapped_column(String(32), unique=True, nullable=True)
    # Havola orqali o'z roziligi bilan ulangan Telegram foydalanuvchisi
    customer_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ShopDebtEntry(Base):
    """Nasiya yoki to'lov yozuvi. O'chirilmaydi, faqat bekor qilinadi."""

    __tablename__ = "shop_debt_entries"
    __table_args__ = (
        # Tarmoq uzilib qayta yuborilganda yoki tugma ikki marta bosilganda takror yozilmasligi uchun
        UniqueConstraint("debtor_id", "request_id", name="uq_shop_debt_entries_request"),
    )

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    debtor_id: Mapped[int] = mapped_column(
        ForeignKey("shop_debtors.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(16))  # debt | payment
    amount: Mapped[Decimal] = mapped_column(Numeric(15, 2))
    note: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    due_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    request_id: Mapped[str] = mapped_column(String(64))
    order_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("shop_orders.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # Mijozning javobi: confirmed | disputed, javob bermagan bo'lsa bo'sh
    customer_status: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    created_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    cancelled_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    cancelled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class ShopDomain(Base):
    """Do'konga ulangan domen. Tasdiqlanmagan domenni bir nechta do'kon kiritishi mumkin."""

    __tablename__ = "shop_domains"
    __table_args__ = (
        UniqueConstraint("shop_id", name="uq_shop_domains_shop"),
        # Begona odam domenni kiritib qo'yib, haqiqiy egasini to'sib qo'ymasligi uchun
        # yagonalik faqat tasdiqlanganlarga tegishli
        Index(
            "uq_shop_domains_verified",
            "domain",
            unique=True,
            postgresql_where=text("verified_at IS NOT NULL"),
            sqlite_where=text("verified_at IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(PKBigInt, primary_key=True, autoincrement=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id", ondelete="CASCADE"))
    domain: Mapped[str] = mapped_column(String(255))
    txt_value: Mapped[str] = mapped_column(String(64))
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
