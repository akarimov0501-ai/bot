"""Nasiya daftarining mijoz tomoni: Telegramga ulash, tasdiqlash va xabarlar."""

import html
import secrets
from typing import Optional

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.core import User
from app.models.shop import Shop, ShopDebtEntry, ShopDebtor, ShopStaff
from app.schemas.debts import CustomerStatus, DebtorOut
from app.services.debts import (
    TASHKENT_TZ,
    extras_active,
    format_som,
    get_debtor_detail,
    get_locked_debtor,
    reminders_enabled,
)
from app.services.telegram import send_main_bot_message

INVITE_PREFIX = "debt_"


def entry_line(entry: ShopDebtEntry) -> str:
    sign = "➖ To'lov" if entry.kind == "payment" else "➕ Nasiya"
    note = f" · {html.escape(entry.note)}" if entry.note else ""
    return f"{sign}: <b>{format_som(entry.amount)}</b>{note}"


def answer_row(entry_id: int, label: str = "✅ To'g'ri") -> list[InlineKeyboardButton]:
    return [
        InlineKeyboardButton(text=label, callback_data=f"mydebt:ans:{entry_id}:1"),
        InlineKeyboardButton(text="❌ Xato", callback_data=f"mydebt:ans:{entry_id}:0"),
    ]


def balance_line(debtor: DebtorOut) -> str:
    return f"Umumiy qarzingiz: <b>{format_som(debtor.balance)}</b>"


async def create_invite_link(db: AsyncSession, shop_id: int, debtor_id: int) -> str:
    debtor = await get_locked_debtor(db, shop_id, debtor_id)
    if debtor.customer_id is not None:
        raise HTTPException(status_code=409, detail="Mijoz Telegramga allaqachon ulangan")
    if debtor.invite_token is None:
        debtor.invite_token = secrets.token_urlsafe(16)
        await db.commit()
    return f"https://t.me/{settings.BOT_USERNAME}?start={INVITE_PREFIX}{debtor.invite_token}"


async def unlink_customer(db: AsyncSession, shop_id: int, debtor_id: int) -> None:
    debtor = await get_locked_debtor(db, shop_id, debtor_id)
    debtor.customer_id = None
    debtor.invite_token = None
    await db.commit()


async def get_invite(
    db: AsyncSession, token: str, user: User, lock: bool = False
) -> tuple[ShopDebtor, Shop]:
    stmt = select(ShopDebtor).where(ShopDebtor.invite_token == token)
    if lock:
        # Havolani ikki kishi bir vaqtda bossa, faqat birinchisi ulanadi
        stmt = stmt.with_for_update()
    debtor = (await db.execute(stmt)).scalar_one_or_none()
    if debtor is None or not await extras_active(db, debtor.shop_id):
        raise HTTPException(
            status_code=404, detail="Havola ishlatilgan yoki eskirgan. Do'kondan yangisini so'rang"
        )
    shop = (await db.execute(select(Shop).where(Shop.id == debtor.shop_id))).scalar_one()
    staff_id = (
        await db.execute(
            select(ShopStaff.id).where(ShopStaff.shop_id == shop.id, ShopStaff.user_id == user.id)
        )
    ).scalar_one_or_none()
    if shop.owner_id == user.id or staff_id is not None:
        raise HTTPException(
            status_code=400, detail="Bu havola mijoz uchun. Uni mijozingizga yuboring"
        )
    return debtor, shop


async def accept_invite(db: AsyncSession, token: str, user: User) -> ShopDebtor:
    debtor, _ = await get_invite(db, token, user, lock=True)
    debtor.customer_id = user.id
    debtor.invite_token = None
    await db.commit()
    return debtor


async def list_customer_debtors(db: AsyncSession, user_id: int) -> list[tuple[ShopDebtor, Shop]]:
    """Do'konning PRO tarifi tugasa ham mijoz o'z qarzini ko'radi va daftardan uzila oladi."""
    rows = await db.execute(
        select(ShopDebtor, Shop)
        .join(Shop, Shop.id == ShopDebtor.shop_id)
        .where(ShopDebtor.customer_id == user_id)
        .order_by(ShopDebtor.id)
    )
    return [(d, s) for d, s in rows.all() if await reminders_enabled(db, s.id)]


async def get_customer_debtor(
    db: AsyncSession, user_id: int, debtor_id: int
) -> tuple[ShopDebtor, Shop]:
    for debtor, shop in await list_customer_debtors(db, user_id):
        if debtor.id == debtor_id:
            return debtor, shop
    raise HTTPException(status_code=404, detail="Nasiya daftari topilmadi")


async def answer_entry(
    db: AsyncSession, user: User, entry_id: int, status: CustomerStatus
) -> ShopDebtor:
    entry = (
        await db.execute(select(ShopDebtEntry).where(ShopDebtEntry.id == entry_id))
    ).scalar_one_or_none()
    if entry is None:
        raise HTTPException(status_code=404, detail="Yozuv topilmadi")
    debtor, shop = await get_customer_debtor(db, user.id, entry.debtor_id)
    if entry.cancelled_at is not None:
        raise HTTPException(status_code=400, detail="Bu yozuvni do'kon bekor qilgan")
    # Tasdiqlangan yozuv sotuvchi uchun dalil, keyin qaytarib bo'lmaydi
    if entry.customer_status in ("confirmed", status):
        return debtor

    entry.customer_status = status
    await db.commit()
    if status == "disputed":
        owner_telegram_id = (
            await db.execute(select(User.telegram_id).where(User.id == shop.owner_id))
        ).scalar_one()
        await send_main_bot_message(
            owner_telegram_id,
            f"⚠️ <b>{html.escape(debtor.name)}</b> nasiya yozuvini xato dedi "
            f"({html.escape(shop.name)}):\n"
            f"{entry.created_at.astimezone(TASHKENT_TZ):%d.%m.%Y} {entry_line(entry)}\n\n"
            "Mijoz bilan gaplashib ko'ring. Xato bo'lsa, yozuvni daftarda bekor qiling.",
            InlineKeyboardMarkup(
                inline_keyboard=[
                    [
                        InlineKeyboardButton(
                            text="👤 Mijozni ochish", callback_data=f"debt:who:{shop.id}:{debtor.id}"
                        )
                    ]
                ]
            ),
        )
    return debtor


async def notify_customer(
    db: AsyncSession, shop: Shop, entry: Optional[ShopDebtEntry], cancelled: bool = False
) -> None:
    """Ulangan mijozga yangi yoki bekor qilingan yozuv haqida xabar beradi."""
    if entry is None:
        return
    telegram_id = (
        await db.execute(
            select(User.telegram_id)
            .join(ShopDebtor, ShopDebtor.customer_id == User.id)
            .where(ShopDebtor.id == entry.debtor_id)
        )
    ).scalar_one_or_none()
    if telegram_id is None or not await extras_active(db, shop.id):
        return

    debtor = (await get_debtor_detail(db, shop.id, entry.debtor_id)).debtor
    title = "yozuvni bekor qildi" if cancelled else "nasiya daftariga yozdi"
    lines = [f"📒 <b>{html.escape(shop.name)}</b> {title}:", entry_line(entry)]
    if entry.due_date and not cancelled:
        lines.append(f"📅 Muddati: {entry.due_date:%d.%m.%Y}")
    lines += ["", balance_line(debtor)]
    keyboard = None if cancelled else InlineKeyboardMarkup(inline_keyboard=[answer_row(entry.id)])
    await send_main_bot_message(telegram_id, "\n".join(lines), keyboard)
