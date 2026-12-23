"""Nasiya daftari: mijozning o'zi qarzini Telegramda ko'rishi va tasdiqlashi."""

import html
import secrets
from dataclasses import dataclass
from typing import Optional

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.core import User
from app.models.shop import Shop, ShopDebtEntry, ShopDebtor
from app.schemas.debts import CustomerStatus
from app.services.debts import (
    FEATURE_KEY,
    DebtState,
    calculate_debt_state,
    enforce_ledger_pro,
    format_som,
    get_debtor,
    get_entries,
    has_ledger_pro,
    today_tashkent,
)
from app.services.features import is_feature_enabled
from app.services.telegram_notice import send_tg_notice

INVITE_PREFIX = "debt_"


@dataclass
class CustomerDebt:
    shop: Shop
    debtor: ShopDebtor
    entries: list[ShopDebtEntry]
    state: DebtState


async def get_ledger_owner(db: AsyncSession, shop: Shop) -> Optional[User]:
    """Do'kon egasi, agar unga daftar ochiq bo'lsa.

    Mijozga ruxsat egasiga qarab beriladi: sinov paytida admin o'z mijozini taklif qila oladi.
    """
    owner = await db.get(User, shop.owner_id)
    if owner is None or not await is_feature_enabled(db, FEATURE_KEY, owner.telegram_id):
        return None
    return owner


async def create_invite(db: AsyncSession, shop_id: int, debtor_id: int) -> str:
    await enforce_ledger_pro(db, shop_id)
    debtor = await get_debtor(db, shop_id, debtor_id, lock=True)
    if debtor.customer_id is not None:
        raise HTTPException(status_code=400, detail="Bu mijoz Telegramga allaqachon ulangan")
    if debtor.invite_token is None:
        debtor.invite_token = secrets.token_urlsafe(16)
        await db.commit()
    return f"https://t.me/{settings.BOT_USERNAME}?start={INVITE_PREFIX}{debtor.invite_token}"


async def unlink_customer(db: AsyncSession, shop_id: int, debtor_id: int) -> None:
    """Mijozni uzadi. Eski havola ham ishlamay qoladi."""
    debtor = await get_debtor(db, shop_id, debtor_id, lock=True)
    debtor.customer_id = None
    debtor.invite_token = None
    await db.commit()


async def get_invite(
    db: AsyncSession, token: str, lock: bool = False
) -> Optional[tuple[Shop, ShopDebtor, User]]:
    stmt = select(ShopDebtor).where(ShopDebtor.invite_token == token)
    if lock:
        stmt = stmt.with_for_update()
    debtor = (await db.execute(stmt)).scalar_one_or_none()
    if debtor is None:
        return None
    shop = await db.get(Shop, debtor.shop_id)
    owner = await get_ledger_owner(db, shop)
    return None if owner is None else (shop, debtor, owner)


async def accept_invite(db: AsyncSession, token: str, user: User) -> Optional[ShopDebtor]:
    """Havola bir martalik: birinchi tasdiqlagan odam ulanadi va sotuvchiga uning kimligi aytiladi."""
    invite = await get_invite(db, token, lock=True)
    if invite is None:
        return None
    shop, debtor, owner = invite
    debtor.customer_id = user.id
    debtor.invite_token = None
    await db.commit()

    username = f" (@{html.escape(user.username)})" if user.username else ""
    await send_tg_notice(
        owner.telegram_id,
        f"🔗 <b>{html.escape(debtor.name)}</b> nasiya daftariga ulandi — {html.escape(shop.name)}\n"
        f"Telegramdagi ismi: {html.escape(user.full_name)}{username}\n\n"
        "Bu boshqa odam bo'lsa, daftarda mijozni ochib, uni uzib qo'ying.",
    )
    return debtor


async def _load_debt(db: AsyncSession, debtor: ShopDebtor) -> Optional[CustomerDebt]:
    shop = await db.get(Shop, debtor.shop_id)
    if await get_ledger_owner(db, shop) is None:
        return None
    entries = [e for e in await get_entries(db, debtor.id) if e.cancelled_at is None]
    entries.sort(key=lambda e: e.id, reverse=True)
    return CustomerDebt(shop, debtor, entries, calculate_debt_state(entries, today_tashkent()))


async def list_customer_debts(db: AsyncSession, user_id: int) -> list[CustomerDebt]:
    debtors = await db.execute(
        select(ShopDebtor).where(ShopDebtor.customer_id == user_id).order_by(ShopDebtor.id)
    )
    loaded = [await _load_debt(db, debtor) for debtor in debtors.scalars().all()]
    return [debt for debt in loaded if debt is not None]


async def get_customer_debt(db: AsyncSession, user_id: int, debtor_id: int) -> CustomerDebt:
    debtor = await db.get(ShopDebtor, debtor_id)
    debt = (
        await _load_debt(db, debtor)
        if debtor is not None and debtor.customer_id == user_id
        else None
    )
    if debt is None:
        raise HTTPException(status_code=404, detail="Nasiya topilmadi")
    return debt


async def answer_entry(
    db: AsyncSession, user: User, entry_id: int, answer: CustomerStatus
) -> ShopDebtEntry:
    """Mijoz nasiyani tasdiqlaydi yoki noto'g'ri deydi. Tasdiqlangani qaytarilmaydi."""
    row = (
        await db.execute(
            select(ShopDebtEntry, ShopDebtor)
            .join(ShopDebtor, ShopDebtor.id == ShopDebtEntry.debtor_id)
            .where(
                ShopDebtEntry.id == entry_id,
                ShopDebtEntry.kind == "debt",
                ShopDebtor.customer_id == user.id,
            )
            .with_for_update()
        )
    ).one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Yozuv topilmadi")
    entry, debtor = row
    shop = await db.get(Shop, debtor.shop_id)
    owner = await get_ledger_owner(db, shop)
    if owner is None:
        raise HTTPException(status_code=404, detail="Yozuv topilmadi")
    if entry.cancelled_at is not None:
        raise HTTPException(status_code=400, detail="Bu yozuvni do'kon bekor qilgan")
    if entry.customer_status == "confirmed":
        raise HTTPException(status_code=400, detail="Bu nasiyani allaqachon tasdiqlagansiz")
    if entry.customer_status == answer:
        return entry

    entry.customer_status = answer
    await db.commit()
    if answer == "disputed":
        note = f" · {html.escape(entry.note)}" if entry.note else ""
        await send_tg_notice(
            owner.telegram_id,
            f"❗ <b>{html.escape(debtor.name)}</b> nasiyani noto'g'ri dedi — {html.escape(shop.name)}\n"
            f"{format_som(entry.amount)}{note}\n\n"
            "Mijoz bilan gaplashing. Xato bo'lsa, yozuvni daftarda bekor qiling.",
        )
    return entry


def answer_buttons(entry_id: int, suffix: str = "") -> list[InlineKeyboardButton]:
    return [
        InlineKeyboardButton(text=f"✅ To'g'ri{suffix}", callback_data=f"mydebt:yes:{entry_id}"),
        InlineKeyboardButton(text=f"❌ Noto'g'ri{suffix}", callback_data=f"mydebt:no:{entry_id}"),
    ]


async def notify_entry(db: AsyncSession, shop: Shop, entry: ShopDebtEntry) -> None:
    """Ulangan mijozga yangi yoki bekor qilingan yozuv haqida xabar beradi."""
    debtor = await db.get(ShopDebtor, entry.debtor_id)
    if debtor.customer_id is None or not await has_ledger_pro(db, shop.id):
        return
    customer = await db.get(User, debtor.customer_id)
    if customer is None:
        return

    balance = calculate_debt_state(await get_entries(db, debtor.id), today_tashkent()).balance
    keyboard = None
    what = "nasiya" if entry.kind == "debt" else "to'lov"
    if entry.cancelled_at is not None:
        title = f"↩️ Do'kon {what}ni bekor qildi"
    elif entry.kind == "payment":
        title = "💵 To'lovingiz yozildi"
    else:
        title = "📒 Sizga nasiya yozildi"
        keyboard = InlineKeyboardMarkup(inline_keyboard=[answer_buttons(entry.id)])

    lines = [f"{title} — <b>{html.escape(shop.name)}</b>", f"Summa: <b>{format_som(entry.amount)}</b>"]
    if entry.note:
        lines.append(f"📝 {html.escape(entry.note)}")
    if entry.due_date and entry.cancelled_at is None:
        lines.append(f"📅 Qaytarish muddati: {entry.due_date:%d.%m.%Y}")
    lines.append(f"Jami qarzingiz: <b>{format_som(balance)}</b>")
    await send_tg_notice(customer.telegram_id, "\n".join(lines), keyboard)
