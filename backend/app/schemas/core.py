from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    telegram_id: int
    full_name: str
    username: Optional[str] = None
    phone: Optional[str] = None
    region: Optional[str] = None
    district: Optional[str] = None
    balance: Decimal
    created_at: datetime


class ContactSaveIn(BaseModel):
    phone: str = Field(min_length=7, max_length=32)
    full_name: Optional[str] = None
    region: Optional[str] = None
    district: Optional[str] = None


class WalletTopupIn(BaseModel):
    amount: Decimal = Field(gt=0, le=100_000_000)
    description: str = "Hamyonni to'ldirish"


class WalletTxOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    amount: Decimal
    tx_type: str
    description: str
    reference_id: Optional[str] = None
    created_at: datetime


class CustomBotCreateIn(BaseModel):
    token: str = Field(min_length=20, max_length=128)
    target_type: Literal["shop", "company"]
    target_id: int


class CustomBotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    bot_id: int
    bot_username: str
    target_type: str
    target_id: int
    is_active: bool
    created_at: datetime


class SubscriptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    module: str
    target_id: int
    plan: str
    trial_ends_at: Optional[datetime] = None
    joined_at: Optional[datetime] = None
    pro_ends_at: Optional[datetime] = None
    auto_renew: bool
