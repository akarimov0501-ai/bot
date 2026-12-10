from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class CompanyCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    industry_type: Literal["poyabzal", "tikuv", "mebel", "erkin"] = "poyabzal"
    channel_id: Optional[str] = None
    daily_report_hour: int = Field(default=21, ge=0, le=23)


class CompanyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    name: str
    industry_type: str
    channel_id: Optional[str] = None
    daily_report_hour: int
    created_at: datetime


class MemberCreateIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=255)
    telegram_id: Optional[int] = None
    phone: Optional[str] = None
    role: Literal["owner", "brigadir", "usta"] = "usta"


class MemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company_id: int
    user_id: Optional[int] = None
    telegram_id: Optional[int] = None
    full_name: str
    phone: Optional[str] = None
    role: str
    is_active: bool


class StageCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    sort_order: int = 0
    rate_per_unit: Decimal = Field(ge=0)


class StageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company_id: int
    name: str
    sort_order: int
    rate_per_unit: Decimal
    is_active: bool


class ModelCatalogCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    sku: Optional[str] = None
    sale_price: Decimal = Field(ge=0, default=Decimal("0"))
    cost_price: Decimal = Field(ge=0, default=Decimal("0"))
    image_url: Optional[str] = None


class ModelCatalogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company_id: int
    name: str
    sku: Optional[str] = None
    sale_price: Decimal
    cost_price: Decimal
    image_url: Optional[str] = None
    is_active: bool


class WorkLogCreateIn(BaseModel):
    member_id: Optional[int] = None
    model_id: Optional[int] = None
    stage_id: Optional[int] = None
    quantity: int = Field(ge=1, le=100_000)
    note: Optional[str] = None


class WorkLogUpdateIn(BaseModel):
    quantity: Optional[int] = Field(default=None, ge=1, le=100_000)
    note: Optional[str] = None


class WorkLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company_id: int
    member_id: int
    model_id: Optional[int] = None
    stage_id: Optional[int] = None
    quantity: int
    unit_rate: Optional[Decimal] = None
    total_pay: Optional[Decimal] = None
    note: Optional[str] = None
    editable_until: datetime
    created_at: datetime


class AdvanceCreateIn(BaseModel):
    member_id: int
    amount: Decimal = Field(gt=0)
    note: Optional[str] = None


class AdvanceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company_id: int
    member_id: int
    amount: Decimal
    note: Optional[str] = None
    created_at: datetime


class WarehouseItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    unit: str = "dona"
    quantity: Decimal = Field(ge=0)
    min_threshold: Decimal = Field(ge=0, default=Decimal("0"))
    unit_cost: Decimal = Field(ge=0, default=Decimal("0"))


class WarehouseItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company_id: int
    name: str
    unit: str
    quantity: Decimal
    min_threshold: Decimal
    unit_cost: Optional[Decimal] = None
    updated_at: datetime


class ErpDashboardOut(BaseModel):
    company: CompanyOut
    role: str
    effective_plan: str
    today_quantity: int
    today_payroll: Optional[Decimal] = None
    today_advances: Optional[Decimal] = None
    today_estimated_profit: Optional[Decimal] = None
    my_earnings: Optional[Decimal] = None
    my_advances: Optional[Decimal] = None
    low_stock_count: int
