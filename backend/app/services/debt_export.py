"""Nasiya daftarini Excel fayl qilib, so'ragan odamning Telegramiga yuborish.

Mini App ichida fayl yuklab olish hamma telefonda ishlamaydi, shuning uchun fayl bot orqali boradi.
"""

import io
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException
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
from app.services.debts import (
    TASHKENT_TZ,
    calculate_debt_state,
    enforce_ledger_pro,
    load_ledger,
    today_tashkent,
)
from app.services.telegram_notice import send_tg_document

KIND_LABELS = {"debt": "Nasiya", "payment": "To'lov"}
ANSWER_LABELS = {"confirmed": "Tasdiqladi", "disputed": "Noto'g'ri dedi"}


def _local(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    # Excel vaqt mintaqasini saqlay olmaydi
    return dt.astimezone(TASHKENT_TZ).replace(tzinfo=None, microsecond=0)


def _fill(sheet: Worksheet, header: list[str], widths: list[int], rows: list[list[Any]]) -> None:
    for r, row in enumerate([header, *rows], start=1):
        for c, value in enumerate(row, start=1):
            if value is None:
                continue
            is_text = isinstance(value, str)
            cell = sheet.cell(r, c, ILLEGAL_CHARACTERS_RE.sub("", value) if is_text else value)
            if is_text:
                # "=" bilan boshlangan ism yoki izoh formula bo'lib ishga tushmasin
                cell.data_type = "s"
            elif isinstance(value, datetime):
                cell.number_format = "dd.mm.yyyy hh:mm"
            elif hasattr(value, "isoformat"):
                cell.number_format = "dd.mm.yyyy"
            else:
                cell.number_format = "#,##0"
    for cell in sheet[1]:
        cell.font = Font(bold=True)
    for column, width in zip("ABCDEFGHIJ", widths):
        sheet.column_dimensions[column].width = width
    sheet.freeze_panes = "A2"


def build_workbook(
    debtors: list[ShopDebtor], entries: dict[int, list[ShopDebtEntry]], authors: dict[int, str]
) -> bytes:
    today = today_tashkent()
    debtors = sorted(debtors, key=lambda d: d.name.lower())
    book = Workbook()

    balances = []
    for d in debtors:
        state = calculate_debt_state(entries.get(d.id, []), today)
        balances.append(
            [d.name, d.phone, state.balance, state.overdue_amount, state.next_due_date, d.credit_limit]
        )
    book.active.title = "Mijozlar"
    _fill(
        book.active,
        ["Mijoz", "Telefon", "Qoldiq", "Muddati o'tgan", "Eng yaqin muddat", "Nasiya chegarasi"],
        [28, 18, 16, 16, 18, 18],
        balances,
    )

    history = [
        [
            _local(e.created_at),
            d.name,
            KIND_LABELS[e.kind],
            e.amount,
            e.note,
            e.due_date,
            authors.get(e.created_by_id),
            "Bekor qilingan" if e.cancelled_at else None,
            ANSWER_LABELS.get(e.customer_status or ""),
        ]
        for d in debtors
        for e in entries.get(d.id, [])
    ]
    history.sort(key=lambda row: row[0])
    _fill(
        book.create_sheet("Yozuvlar"),
        ["Sana", "Mijoz", "Turi", "Summa", "Izoh", "Muddati", "Kim yozgan", "Holati", "Mijoz javobi"],
        [18, 28, 10, 16, 32, 14, 24, 16, 16],
        history,
    )

    buf = io.BytesIO()
    book.save(buf)
    return buf.getvalue()


async def send_ledger_export(db: AsyncSession, shop: Shop, user: User) -> None:
    await enforce_ledger_pro(db, shop.id)
    await check_rate_limit(f"debt-export:{user.id}", limit=3, window_seconds=60)
    debtors, entries = await load_ledger(db, shop.id)
    author_ids = {e.created_by_id for items in entries.values() for e in items if e.created_by_id}
    rows = await db.execute(select(User.id, User.full_name).where(User.id.in_(author_ids)))
    authors = {user_id: full_name for user_id, full_name in rows}
    data = await run_in_threadpool(build_workbook, debtors, entries, authors)
    sent = await send_tg_document(
        user.telegram_id,
        data,
        f"nasiya-{shop.slug}-{today_tashkent().isoformat()}.xlsx",
        "📒 Nasiya daftari",
    )
    if not sent:
        raise HTTPException(
            status_code=503, detail="Fayl yuborilmadi. Botni ochib /start bosing va qayta urining"
        )
