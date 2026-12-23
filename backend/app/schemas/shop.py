from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

DiscountReason = Literal[
    "expiring", "season_end", "last_items", "defect", "packaging", "display", "other"
]


class ShopCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    slug: Optional[str] = Field(default=None, min_length=2, max_length=128)
    is_public: bool = False
    region: str = Field(min_length=2, max_length=128)
    district: str = Field(min_length=2, max_length=128)
    category_type: str = Field(min_length=2, max_length=64)
    channel_id: Optional[str] = None


class ShopUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    is_public: Optional[bool] = None
    region: Optional[str] = None
    district: Optional[str] = None
    category_type: Optional[str] = None
    channel_id: Optional[str] = None
    payment_cash_enabled: Optional[bool] = None
    payment_card_enabled: Optional[bool] = None
    payment_card_number: Optional[str] = None
    payment_card_holder: Optional[str] = None
    work_hours_json: Optional[dict[str, Any]] = None
    min_prep_hours: Optional[int] = Field(default=None, ge=0, le=720)
    delivery_fee: Optional[Decimal] = Field(default=None, ge=0)
    free_delivery_threshold: Optional[Decimal] = Field(default=None, ge=0)


class ChannelTestIn(BaseModel):
    channel_id: str = Field(min_length=2, max_length=128)


class ChannelTestOut(BaseModel):
    ok: bool
    message: str


class ThemeConfigUpdateIn(BaseModel):
    theme_config: dict[str, Any]


class PageEditIn(ThemeConfigUpdateIn):
    """`base_rev`: tahrirlash boshlangandagi chop etilgan dizayn raqami."""

    base_rev: int


class PageDraftOut(BaseModel):
    config: dict[str, Any]
    base_rev: int
    saved_at: datetime


class PageEditorOut(BaseModel):
    theme_config: dict[str, Any]
    theme_rev: int
    draft: Optional[PageDraftOut] = None


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    emoji: Optional[str] = Field(default=None, max_length=16)
    sort_order: int = 0


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    shop_id: int
    name: str
    emoji: Optional[str] = None
    sort_order: int


class ProductCreateIn(BaseModel):
    category_id: Optional[int] = None
    name: str = Field(min_length=1, max_length=255)
    description: Optional[str] = None
    price: Decimal = Field(gt=0)
    compare_at_price: Optional[Decimal] = Field(default=None, gt=0)
    discount_reason: Optional[DiscountReason] = None
    discount_note: Optional[str] = Field(default=None, max_length=255)
    discount_ends_on: Optional[date] = None
    expires_on: Optional[date] = None
    unit: Optional[str] = Field(default=None, max_length=64)
    image_url: Optional[str] = None
    image_urls: Optional[list[str]] = None
    emoji: Optional[str] = Field(default=None, max_length=16)
    is_available: bool = True
    sort_order: int = 0


class ProductUpdateIn(BaseModel):
    category_id: Optional[int] = None
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    price: Optional[Decimal] = Field(default=None, gt=0)
    compare_at_price: Optional[Decimal] = Field(default=None, gt=0)
    discount_reason: Optional[DiscountReason] = None
    discount_note: Optional[str] = Field(default=None, max_length=255)
    discount_ends_on: Optional[date] = None
    expires_on: Optional[date] = None
    unit: Optional[str] = Field(default=None, max_length=64)
    image_url: Optional[str] = None
    image_urls: Optional[list[str]] = None
    emoji: Optional[str] = Field(default=None, max_length=16)
    is_available: Optional[bool] = None
    sort_order: Optional[int] = None


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    shop_id: int
    category_id: Optional[int] = None
    name: str
    description: Optional[str] = None
    price: Decimal
    compare_at_price: Optional[Decimal] = None
    discount_reason: Optional[str] = None
    discount_note: Optional[str] = None
    discount_ends_on: Optional[date] = None
    expires_on: Optional[date] = None
    unit: Optional[str] = None
    image_url: Optional[str] = None
    image_urls: Optional[list[str]] = None
    emoji: Optional[str] = None
    is_available: bool
    sort_order: int


class MarketShopOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    slug: str
    name: str
    region: str
    district: str


class MarketProductOut(ProductOut):
    shop: MarketShopOut


class MarketPageOut(BaseModel):
    items: list[MarketProductOut]
    has_more: bool


class DealAlertIn(BaseModel):
    region: str = Field(max_length=128)
    district: Optional[str] = Field(default=None, max_length=128)


class DealAlertOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    region: str
    district: Optional[str] = None


class ShopOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    slug: str
    name: str
    is_public: bool
    region: str
    district: str
    category_type: str
    channel_id: Optional[str] = None
    payment_cash_enabled: bool
    payment_card_enabled: bool
    payment_card_number: Optional[str] = None
    payment_card_holder: Optional[str] = None
    work_hours_json: Optional[dict[str, Any]] = None
    min_prep_hours: int
    delivery_fee: Decimal = Decimal("0.00")
    free_delivery_threshold: Optional[Decimal] = None
    theme_config: dict[str, Any]
    created_at: datetime
    access_role: Optional[str] = None


class StorefrontResponse(BaseModel):
    shop: ShopOut
    categories: list[CategoryOut]
    products: list[ProductOut]
    effective_plan: str
    trial_ends_at: Optional[datetime] = None
    joined_at: Optional[datetime] = None
    pro_ends_at: Optional[datetime] = None


class OrderItemCreateIn(BaseModel):
    product_id: int
    quantity: int = Field(ge=1, le=500)
    # Xaridor ko'rgan narx: undan qimmatroq bo'lib qolgan bo'lsa, buyurtma qabul qilinmaydi
    expected_price: Optional[Decimal] = None


class OrderCreateIn(BaseModel):
    items: list[OrderItemCreateIn] = Field(min_length=1)
    pickup_type: Literal["pickup", "delivery"]
    address: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    delivery_time: Optional[str] = None
    payment_method: Literal["cash", "card"] = "cash"
    customer_name: str = Field(min_length=1, max_length=255)
    customer_phone: str = Field(min_length=7, max_length=32)
    note: Optional[str] = None
    payment_receipt_url: Optional[str] = None
    promocode: Optional[str] = Field(default=None, max_length=64)


class OrderStatusUpdateIn(BaseModel):
    status: Literal["new", "accepted", "preparing", "on_the_way", "completed", "cancelled"]


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: Optional[int] = None
    product_name: str
    unit: Optional[str] = None
    unit_price: Decimal
    quantity: int
    line_total: Decimal
    discount_info: Optional[str] = None


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    shop_id: int
    shop_name: Optional[str] = None
    shop_slug: Optional[str] = None
    order_number: int
    subtotal_amount: Decimal = Decimal("0.00")
    delivery_fee: Decimal = Decimal("0.00")
    discount_amount: Decimal = Decimal("0.00")
    promocode_code: Optional[str] = None
    total_amount: Decimal
    pickup_type: str
    address: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    delivery_time: Optional[str] = None
    payment_method: str
    customer_name: str
    customer_phone: str
    note: Optional[str] = None
    payment_receipt_url: Optional[str] = None
    promocode: Optional[str] = Field(default=None, max_length=64)
    status: str
    created_at: datetime
    items: list[OrderItemOut] = []


class OrderCreatedOut(OrderOut):
    public_token: Optional[str] = None


class OrderTrackOut(BaseModel):
    """Havolani bilgan har kim ko'radi, shuning uchun ism, telefon va manzil yo'q."""

    model_config = ConfigDict(from_attributes=True)

    order_number: int
    status: str
    created_at: datetime
    pickup_type: str
    payment_method: str
    subtotal_amount: Decimal
    delivery_fee: Decimal
    discount_amount: Decimal
    total_amount: Decimal
    items: list[OrderItemOut]


class AnalyticsDailyPoint(BaseModel):
    date: str
    orders_count: int
    revenue: Decimal


class AnalyticsTopProduct(BaseModel):
    product_id: Optional[int] = None
    product_name: str
    quantity: int
    revenue: Decimal


class ShopAnalyticsOut(BaseModel):
    period: str
    total_revenue: Decimal
    orders_count: int
    completed_orders_count: int
    cancelled_orders_count: int
    cancelled_rate: float
    average_check: Decimal
    daily: list[AnalyticsDailyPoint] = []
    top_products: list[AnalyticsTopProduct] = []


class PromocodeCreateIn(BaseModel):
    code: str = Field(min_length=2, max_length=64)
    discount_type: Literal["percent", "fixed"]
    discount_value: Decimal = Field(gt=0)
    min_order_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    max_uses: Optional[int] = Field(default=None, ge=1)
    expires_at: Optional[datetime] = None
    is_active: bool = True


class PromocodeUpdateIn(BaseModel):
    discount_type: Optional[Literal["percent", "fixed"]] = None
    discount_value: Optional[Decimal] = Field(default=None, gt=0)
    min_order_amount: Optional[Decimal] = Field(default=None, ge=0)
    max_uses: Optional[int] = Field(default=None, ge=1)
    expires_at: Optional[datetime] = None
    is_active: Optional[bool] = None


class PromocodeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    shop_id: int
    code: str
    discount_type: str
    discount_value: Decimal
    min_order_amount: Decimal
    max_uses: Optional[int] = None
    uses_count: int
    expires_at: Optional[datetime] = None
    is_active: bool
    created_at: datetime


class PromocodeValidateIn(BaseModel):
    code: str = Field(min_length=1, max_length=64)
    subtotal: Decimal = Field(ge=0)


class PromocodeValidateOut(BaseModel):
    valid: bool
    code: str
    discount_type: Optional[str] = None
    discount_value: Optional[Decimal] = None
    discount_amount: Decimal = Decimal("0.00")
    message: str


class ShopCustomerOut(BaseModel):
    user_id: Optional[int] = None
    telegram_id: Optional[int] = None
    name: str
    phone: str
    orders_count: int
    total_spent: Decimal
    last_order_at: datetime
    can_message: bool = False


class BroadcastIn(BaseModel):
    message: str = Field(min_length=3, max_length=2000)


class BroadcastOut(BaseModel):
    total_recipients: int
    sent_count: int
    failed_count: int


class StaffAddIn(BaseModel):
    telegram_id: int = Field(gt=0)
    role: Literal["manager", "operator"] = "operator"


class StaffOut(BaseModel):
    id: int
    shop_id: int
    user_id: int
    telegram_id: int
    full_name: str
    username: Optional[str] = None
    role: str
    created_at: datetime
