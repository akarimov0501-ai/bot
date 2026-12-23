"""Nasiya daftarining mijoz tomoni: o'z qarzini ko'rish va yozuvlarni tasdiqlash."""

import html
import logging
from typing import Any, Optional

from aiogram import F, Router
from aiogram.filters import Command, CommandObject, CommandStart
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.bot.state import clear_bot_state
from app.bot.utils import get_or_create_tg_user, safe_edit
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, User
from app.services.debt_customers import (
    INVITE_PREFIX,
    accept_invite,
    answer_entry,
    answer_row,
    balance_line,
    get_customer_debtor,
    get_invite,
    list_customer_debtors,
    unlink_customer,
)
from app.services.debts import TASHKENT_TZ, format_som, get_debtor_detail

logger = logging.getLogger(__name__)

SHOWN_ENTRIES = 8
MARKS = {"confirmed": " ✅", "disputed": " ⚠️"}

my_debts_router = Router()


async def _main_bot_only(_: Any, custom_bot: Optional[CustomBot] = None) -> bool:
    return custom_bot is None


my_debts_router.message.filter(_main_bot_only)
my_debts_router.callback_query.filter(_main_bot_only)


def _button(text: str, data: str) -> InlineKeyboardButton:
    return InlineKeyboardButton(text=text, callback_data=data)


@my_debts_router.message(
    CommandStart(deep_link=True, magic=F.args.startswith(INVITE_PREFIX))
)
async def handle_invite(message: Message, command: CommandObject) -> None:
    if not message.from_user:
        return
    await clear_bot_state(message.from_user.id, ["fsm", "draft"])
    token = (command.args or "").removeprefix(INVITE_PREFIX)
    async with AsyncSessionLocal() as db:
        user = await get_or_create_tg_user(db, message.from_user)
        try:
            _, shop = await get_invite(db, token, user)
        except HTTPException as exc:
            await message.answer(f"⚠️ {html.escape(str(exc.detail))}")
            return
    # Qarz summasi ulangandan keyin ko'rsatiladi: havola begona qo'lga tushishi mumkin
    await message.answer(
        f"📒 <b>{html.escape(shop.name)}</b> sizni nasiya daftariga ulamoqchi.\n\n"
        "Ulansangiz, shu do'kondagi qarzingizni ko'rasiz, yozuvlarni tasdiqlaysiz va "
        "muddat yaqinlashganda eslatma olasiz. Istalgan payt uzishingiz mumkin.\n\n"
        "Agar bu do'kondan nasiya olmagan bo'lsangiz, tugmani bosmang.",
        reply_markup=InlineKeyboardMarkup(
            inline_keyboard=[[_button("✅ Ulanish", f"mydebt:link:{token}")]]
        ),
    )


async def _list_payload(db: AsyncSession, user: User) -> tuple[str, InlineKeyboardMarkup]:
    rows: list[list[InlineKeyboardButton]] = []
    for debtor, shop in await list_customer_debtors(db, user.id):
        balance = (await get_debtor_detail(db, shop.id, debtor.id)).debtor.balance
        rows.append(
            [_button(f"🏪 {shop.name[:30]} — {format_som(balance)}", f"mydebt:show:{debtor.id}")]
        )
    text = "📒 <b>Mening nasiyalarim</b>\n\n" + (
        "Do'konni tanlang:"
        if rows
        else "Siz hech bir do'konning nasiya daftariga ulanmagansiz. Havolani do'kondan so'rang."
    )
    rows.append([_button("⬅️ Bosh menyu", "start:menu")])
    return text, InlineKeyboardMarkup(inline_keyboard=rows)


@my_debts_router.message(Command("nasiya"))
async def handle_my_debts_command(message: Message) -> None:
    if not message.from_user:
        return
    async with AsyncSessionLocal() as db:
        user = await get_or_create_tg_user(db, message.from_user)
        text, kb = await _list_payload(db, user)
    await message.answer(text, reply_markup=kb)


async def _show(callback: CallbackQuery, db: AsyncSession, user: User, debtor_id: int) -> None:
    _, shop = await get_customer_debtor(db, user.id, debtor_id)
    detail = await get_debtor_detail(db, shop.id, debtor_id)
    lines = [f"📒 <b>{html.escape(shop.name)}</b>", balance_line(detail.debtor)]
    if detail.debtor.overdue_amount > 0:
        lines.append(f"🔴 Muddati o'tgan: <b>{format_som(detail.debtor.overdue_amount)}</b>")
    elif detail.debtor.next_due_date:
        lines.append(f"📅 Muddati: {detail.debtor.next_due_date:%d.%m.%Y}")
    lines.append("")

    rows: list[list[InlineKeyboardButton]] = []
    entries = [e for e in detail.entries if e.cancelled_at is None][:SHOWN_ENTRIES]
    for number, e in enumerate(entries, start=1):
        sign = "➖ To'lov" if e.kind == "payment" else "➕ Nasiya"
        note = f" · {html.escape(e.note)}" if e.note else ""
        lines.append(
            f"{number}. {e.created_at.astimezone(TASHKENT_TZ):%d.%m} {sign} "
            f"{format_som(e.amount)}{note}{MARKS.get(e.customer_status or '', '')}"
        )
        if e.customer_status is None:
            rows.append(answer_row(e.id, f"✅ {number}-yozuv to'g'ri"))
        elif e.customer_status == "disputed":
            rows.append(answer_row(e.id, f"✅ {number}-yozuv to'g'ri")[:1])
    if not entries:
        lines.append("Hozircha yozuv yo'q.")
    elif rows:
        lines += ["", "Yozuvlarni tekshiring va tasdiqlang."]
    rows.append([_button("🔕 Daftardan uzilish", f"mydebt:off:{debtor_id}:0")])
    rows.append([_button("⬅️ Mening nasiyalarim", "mydebt:list")])
    await safe_edit(callback, "\n".join(lines), InlineKeyboardMarkup(inline_keyboard=rows))


async def _off(
    callback: CallbackQuery, db: AsyncSession, user: User, debtor_id: int, confirmed: int
) -> None:
    _, shop = await get_customer_debtor(db, user.id, debtor_id)
    name = html.escape(shop.name)
    if confirmed:
        await unlink_customer(db, shop.id, debtor_id)
        await safe_edit(callback, f"🔕 <b>{name}</b> daftaridan uzildingiz. Eslatmalar kelmaydi.")
        return
    await safe_edit(
        callback,
        f"<b>{name}</b> daftaridan uzilasizmi?\n\n"
        "Qarzingiz do'kon daftarida qoladi, lekin eslatmalar kelmaydi. "
        "Qayta ulanish uchun do'kondan yangi havola kerak bo'ladi.",
        InlineKeyboardMarkup(
            inline_keyboard=[
                [
                    _button("Ha, uzilish", f"mydebt:off:{debtor_id}:1"),
                    _button("Yo'q", f"mydebt:show:{debtor_id}"),
                ]
            ]
        ),
    )


@my_debts_router.callback_query(F.data.startswith("mydebt:"))
async def handle_my_debts_callback(callback: CallbackQuery) -> None:
    _, action, *args = (callback.data or "").split(":")
    answer: Optional[str] = None
    try:
        async with AsyncSessionLocal() as db:
            user = await get_or_create_tg_user(db, callback.from_user)
            if action == "list":
                await safe_edit(callback, *await _list_payload(db, user))
            elif action == "link":
                debtor = await accept_invite(db, args[0], user)
                await _show(callback, db, user, debtor.id)
                answer = "Ulandingiz"
            elif action == "show":
                await _show(callback, db, user, int(args[0]))
            elif action == "ans":
                is_right = args[1] == "1"
                debtor = await answer_entry(
                    db, user, int(args[0]), "confirmed" if is_right else "disputed"
                )
                await _show(callback, db, user, debtor.id)
                answer = "Tasdiqlandi" if is_right else "Do'konga xabar berildi"
            elif action == "off":
                await _off(callback, db, user, int(args[0]), int(args[1]))
            else:
                raise ValueError(action)
    except HTTPException as exc:
        await callback.answer(str(exc.detail)[:200], show_alert=True)
        return
    except (IndexError, ValueError):
        logger.warning("Nasiya (mijoz) tugmasi bajarilmadi: %s", callback.data, exc_info=True)
        await callback.answer("Tugma eskirgan")
        return
    await callback.answer(answer)
