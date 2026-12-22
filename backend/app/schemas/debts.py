from datetime import date, datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, Field

EntryKind = Literal["debt", "payment"]


class DebtorIn(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    phone: Optional[str] = Field(default=None, max_length=32)


class DebtEntryIn(BaseModel):
    kind: EntryKind
    amount: Decimal = Field(gt=0, le=Decimal("1000000000"), decimal_places=0)
    note: Optional[str] = Field(default=None, max_length=255)
    due_date: Optional[date] = None
    # Har bir yozuv uchun ilova yaratadigan noyob kalit: qayta yuborilsa ham bitta yozuv qoladi
    request_id: str = Field(min_length=8, max_length=64)


class DebtorOut(BaseModel):
    id: int
    name: str
    phone: Optional[str] = None
    balance: Decimal
    overdue_amount: Decimal
    next_due_date: Optional[date] = None
    last_entry_at: Optional[datetime] = None


class DebtEntryOut(BaseModel):
    id: int
    kind: EntryKind
    amount: Decimal
    note: Optional[str] = None
    due_date: Optional[date] = None
    created_at: datetime
    created_by: Optional[str] = None
    cancelled_at: Optional[datetime] = None
    cancelled_by: Optional[str] = None


class DebtSummaryOut(BaseModel):
    total_balance: Decimal
    overdue_amount: Decimal
    active_debtors: int
    debtors: list[DebtorOut]


class DebtorDetailOut(BaseModel):
    debtor: DebtorOut
    entries: list[DebtEntryOut]
