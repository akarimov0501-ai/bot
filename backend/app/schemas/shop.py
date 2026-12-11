from datetime import datetime
from decimal import Decimal
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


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


class ThemeConfigUpdateIn(BaseModel):
    theme_config: dict[str, Any]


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
    unit: Optional[str] = Field(default=None, max_length=64)
    image_url: Optional[str] = None
    emoji: Optional[str] = Field(default=None, max_length=16)
    is_available: bool = True
    sort_order: int = 0


class ProductUpdateIn(BaseModel):
    category_id: Optional[int] = None
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    price: Optional[Decimal] = Field(default=None, gt=0)
    unit: Optional[str] = Field(default=None, max_length=64)
    image_url: Optional[str] = None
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
    unit: Optional[str] = None
    image_url: Optional[str] = None
    emoji: Optional[str] = None
    is_available: bool
    sort_order: int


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
    theme_config: dict[str, Any]
    created_at: datetime


class StorefrontResponse(BaseModel):
    shop: ShopOut
    categories: list[CategoryOut]
    products: list[ProductOut]
    effective_plan: str
    trial_ends_at: Optional[datetime] = None
    pro_ends_at: Optional[datetime] = None


class OrderItemCreateIn(BaseModel):
    product_id: int
    quantity: int = Field(ge=1, le=500)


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


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    shop_id: int
    shop_name: Optional[str] = None
    shop_slug: Optional[str] = None
    order_number: int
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
    status: str
    created_at: datetime
    items: list[OrderItemOut] = []
