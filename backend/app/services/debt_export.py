"""Nasiya daftarini Excel fayliga chiqarish."""

import io
from collections.abc import Iterable
from datetime import datetime
from typing import Any

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Font
from openpyxl.worksheet.worksheet import Worksheet
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.redis import check_rate_limit
from app.models.core import User
from app.models.shop import Shop, ShopDebtEntry, ShopDebtor
from app.services.debts import TASHKENT_TZ, get_summary, today_tashkent
from app.services.telegram import send_main_bot_document

MONEY_FORMAT = "#,##0"
DATE_FORMAT = "DD.MM.YYYY"
CUSTOMER_STATUS = {"confirmed": "Tasdiqladi", "disputed": "Xato dedi"}


def _fill(sheet: Worksheet, widths: list[int], rows: Iterable[list[Any]]) -> None:
    for row_index, row in enumerate(rows, start=1):
        for col_index, value in enumerate(row, start=1):
            cell = sheet.cell(row=row_index, column=col_index)
            if isinstance(value, str):
                cell.value = ILLEGAL_CHARACTERS_RE.sub("", value)
                # "=" bilan boshlangan ism formula bo'lib ishga tushmasligi kerak
                cell.data_type = "s"
            else:
                cell.value = value
                if value is not None:
                    cell.number_format = DATE_FORMAT if hasattr(value, "year") else MONEY_FORMAT
            if row_index == 1:
                cell.font = Font(bold=True)
    for index, width in enumerate(widths):
        sheet.column_dimensions["ABCDEFGHIJ"[index]].width = width
    sheet.freeze_panes = "A2"


def _build(debtor_rows: list[list[Any]], entry_rows: list[list[Any]]) -> bytes:
    book = Workbook()
    debtors = book.active
    debtors.title = "Mijozlar"
    _fill(
        debtors,
        [28, 18, 16, 16, 14, 16],
        [["Mijoz", "Telefon", "Qoldiq", "Muddati o'tgan", "Yaqin muddat", "Chegara"], *debtor_rows],
    )
    entries = book.create_sheet("Yozuvlar")
    _fill(
        entries,
        [12, 28, 10, 16, 32, 12, 14, 16],
        [
            ["Sana", "Mijoz", "Turi", "Summa", "Izoh", "Muddati", "Mijoz javobi", "Holati"],
            *entry_rows,
        ],
    )
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _local_date(value: datetime):
    return value.astimezone(TASHKENT_TZ).date()


async def build_ledger_xlsx(db: AsyncSession, shop_id: int) -> bytes:
    summary = await get_summary(db, shop_id)
    rows = await db.execute(
        select(ShopDebtEntry, ShopDebtor.name)
        .join(ShopDebtor, ShopDebtor.id == ShopDebtEntry.debtor_id)
        .where(ShopDebtor.shop_id == shop_id)
        .order_by(ShopDebtEntry.id)
    )
    debtor_rows = [
        [d.name, d.phone, d.balance, d.overdue_amount, d.next_due_date, d.credit_limit]
        for d in summary.debtors
    ]
    entry_rows = [
        [
            _local_date(e.created_at),
            name,
            "To'lov" if e.kind == "payment" else "Nasiya",
            e.amount,
            e.note,
            e.due_date,
            CUSTOMER_STATUS.get(e.customer_status or ""),
            "Bekor qilingan" if e.cancelled_at else None,
        ]
        for e, name in rows.all()
    ]
    return await run_in_threadpool(_build, debtor_rows, entry_rows)


async def send_ledger_xlsx(db: AsyncSession, shop: Shop, user: User) -> bool:
    """Fayl botga yuboriladi: Telegram ichidagi sahifadan fayl yuklab olish ishonchsiz."""
    await check_rate_limit(f"debt_export:{user.id}", limit=5, window_seconds=60)
    content = await build_ledger_xlsx(db, shop.id)
    return await send_main_bot_document(
        user.telegram_id,
        content,
        f"nasiya-{shop.slug}-{today_tashkent().isoformat()}.xlsx",
        "📒 Nasiya daftari",
    )
