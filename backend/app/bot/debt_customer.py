"""Nasiya daftari, mijoz tomoni: havola orqali ulanish, qarzini ko'rish va tasdiqlash."""

import html
import logging

from aiogram import F, Router
from aiogram.filters import CommandStart
from aiogram.filters.command import CommandObject
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.bot.state import clear_bot_state
from app.bot.utils import get_or_create_tg_user, main_bot_only, safe_edit
from app.db.session import AsyncSessionLocal
from app.models.core import User
from app.services.debt_customers import (
    INVITE_PREFIX,
    CustomerDebt,
    accept_invite,
    answer_buttons,
    answer_entry,
    get_customer_debt,
    get_invite,
    list_customer_debts,
)
from app.services.debts import TASHKENT_TZ, format_som

logger = logging.getLogger(__name__)

SHOWN_ENTRIES = 10
MAX_ANSWER_ROWS = 5
INVITE_EXPIRED = "Bu havola ishlatilgan yoki bekor qilingan. Do'kondan yangi havola so'rang."
ANSWER_MARKS = {"confirmed": " ✅", "disputed": " ❗"}

debt_customer_router = Router()
debt_customer_router.message.filter(main_bot_only)
debt_customer_router.callback_query.filter(main_bot_only)


def _rows(*rows: list[InlineKeyboardButton]) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=list(rows))


def _button(text: str, data: str) -> InlineKeyboardButton:
    return InlineKeyboardButton(text=text, callback_data=data)


LIST_ROW = [_button("📒 Nasiyalarim", "mydebt:list")]


@debt_customer_router.message(
    CommandStart(deep_link=True, magic=F.args.startswith(INVITE_PREFIX))
)
async def handle_invite(message: Message, command: CommandObject) -> None:
    if not message.from_user:
        return
    await clear_bot_state(message.from_user.id, ["fsm", "draft"])
    token = (command.args or "").removeprefix(INVITE_PREFIX)
    async with AsyncSessionLocal() as db:
        await get_or_create_tg_user(db, message.from_user)
        invite = await get_invite(db, token)
    if invite is None:
        await message.answer(INVITE_EXPIRED)
        return
    shop, debtor, _ = invite
    # Summa hali ko'rsatilmaydi: havolani boshqa odam ochgan bo'lishi mumkin
    await message.answer(
        f"📒 <b>{html.escape(shop.name)}</b> nasiya daftarida <b>{html.escape(debtor.name)}</b> "
        "degan mijoz bor. Bu sizmisiz?\n\n"
        "Tasdiqlasangiz, qarzingizni shu yerda ko'rasiz, yangi yozuvlar va qaytarish muddati haqida "
        "xabar olasiz. Do'kon Telegramdagi ismingizni ko'radi.",
        reply_markup=_rows(
            [_button("✅ Ha, bu men", f"mydebt:join:{token}")],
            [_button("❌ Yo'q", "start:menu")],
        ),
    )


@debt_customer_router.callback_query(F.data.startswith("mydebt:"))
async def handle_my_debt_callback(callback: CallbackQuery) -> None:
    action, _, arg = (callback.data or "").removeprefix("mydebt:").partition(":")
    notice = None
    try:
        async with AsyncSessionLocal() as db:
            user = await get_or_create_tg_user(db, callback.from_user)
            if action == "list":
                await _show_list(callback, db, user)
            elif action == "join":
                debtor = await accept_invite(db, arg, user)
                if debtor is None:
                    raise HTTPException(status_code=404, detail=INVITE_EXPIRED)
                await _show_debt(callback, await get_customer_debt(db, user.id, debtor.id))
            elif action == "who":
                await _show_debt(callback, await get_customer_debt(db, user.id, int(arg)))
            elif action in ("yes", "no"):
                entry = await answer_entry(
                    db, user, int(arg), "confirmed" if action == "yes" else "disputed"
                )
                notice = "Tasdiqlandi" if action == "yes" else "Do'konga xabar berildi"
                await _show_debt(callback, await get_customer_debt(db, user.id, entry.debtor_id))
            else:
                raise ValueError(action)
    except HTTPException as exc:
        await callback.answer(str(exc.detail)[:200], show_alert=True)
        return
    except ValueError:
        logger.warning("Mijoz nasiya tugmasi bajarilmadi: %s", callback.data)
        await callback.answer("Tugma eskirgan, /start bosing")
        return
    await callback.answer(notice)


async def _show_list(callback: CallbackQuery, db: AsyncSession, user: User) -> None:
    debts = await list_customer_debts(db, user.id)
    rows = [
        [_button(f"{d.shop.name[:30]} — {format_som(d.state.balance)}", f"mydebt:who:{d.debtor.id}")]
        for d in debts
    ]
    text = "📒 <b>Nasiyalarim</b>\n\n" + (
        "Batafsil ko'rish uchun do'konni tanlang." if debts else "Sizni daftarga ulagan do'kon yo'q."
    )
    await safe_edit(callback, text, _rows(*rows, [_button("⬅️ Orqaga", "buyer:menu")]))


async def _show_debt(callback: CallbackQuery, debt: CustomerDebt) -> None:
    lines = [
        f"📒 <b>{html.escape(debt.shop.name)}</b>",
        f"Qarzingiz: <b>{format_som(debt.state.balance)}</b>",
    ]
    if debt.state.overdue_amount > 0:
        lines.append(f"🔴 Muddati o'tgan: <b>{format_som(debt.state.overdue_amount)}</b>")
    elif debt.state.next_due_date:
        lines.append(f"📅 Muddati: {debt.state.next_due_date:%d.%m.%Y}")
    lines.append("")

    unanswered = []
    for e in debt.entries[:SHOWN_ENTRIES]:
        sign = "➖ To'lov" if e.kind == "payment" else "➕ Nasiya"
        note = f" · {html.escape(e.note)}" if e.note else ""
        lines.append(
            f"{e.created_at.astimezone(TASHKENT_TZ):%d.%m} {sign} {format_som(e.amount)}{note}"
            f"{ANSWER_MARKS.get(e.customer_status or '', '')}"
        )
        if e.kind == "debt" and e.customer_status is None:
            unanswered.append(e)
    if unanswered:
        lines += ["", "Pastdagi nasiyalar to'g'ri yozilganmi?"]
    await safe_edit(
        callback,
        "\n".join(lines).strip(),
        _rows(
            *(answer_buttons(e.id, f" · {format_som(e.amount)}") for e in unanswered[:MAX_ANSWER_ROWS]),
            LIST_ROW,
        ),
    )
