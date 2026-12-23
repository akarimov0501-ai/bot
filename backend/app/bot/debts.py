"""Nasiya daftari: botning o'zida tez yozish."""

import html
import logging
import re
import uuid
from datetime import timedelta
from decimal import Decimal
from typing import Any, Optional
from urllib.parse import quote, urlencode

from aiogram import F, Router
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.shops import _get_shop_with_access
from app.bot.state import clear_bot_state, get_bot_state, patch_bot_state
from app.bot.utils import mini_app_url, safe_edit
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, User
from app.models.shop import Shop, ShopDebtor
from app.schemas.debts import DebtorOut
from app.services.debt_customers import create_invite_link, notify_customer
from app.services.debt_export import send_ledger_xlsx
from app.services.debts import (
    FEATURE_KEY,
    TASHKENT_TZ,
    add_entry,
    create_debtor,
    enforce_extras_plan,
    extras_active,
    format_som,
    get_debtor_detail,
    get_summary,
    has_extras_plan,
    reminders_enabled,
    today_tashkent,
)
from app.services.features import is_feature_enabled

logger = logging.getLogger(__name__)

MAX_AMOUNT = Decimal("1000000000")
MENU_DEBTORS = 8
MAX_NAME_MATCHES = 5
CUSTOMER_MARKS = {"confirmed": " ✅", "disputed": " ⚠️ mijoz xato dedi"}
UNITS = {"ming": 1_000, "k": 1_000, "mln": 1_000_000, "million": 1_000_000}
DUE_OPTIONS = ((0, "Muddatsiz"), (7, "1 hafta"), (15, "15 kun"), (30, "30 kun"))

_AMOUNT = (
    r"(?P<num>\d{1,3}(?:[ .,]\d{3})+(?!\d)|\d+(?:[.,]\d{1,2})?)"
    r"\s*(?P<unit>ming|million|mln|k)?(?!\w)"
    r"\s*(?:so['‘’ʻ`]?m|sum)?(?!\w)"
)
_AMOUNT_NOTE_RE = re.compile(rf"^{_AMOUNT}[\s,.:;-]*(?P<note>.*)$", re.IGNORECASE | re.DOTALL)
_QUICK_RE = re.compile(rf"^(?P<name>\D+?)[\s,:;-]+{_AMOUNT}[\s,.:;-]*(?P<note>.*)$", re.IGNORECASE | re.DOTALL)

debts_router = Router()


async def _main_bot_only(_: Any, custom_bot: Optional[CustomBot] = None) -> bool:
    return custom_bot is None


debts_router.message.filter(_main_bot_only)
debts_router.callback_query.filter(_main_bot_only)


async def _in_debt_flow(message: Message) -> bool | dict[str, Any]:
    if not message.from_user or not message.text or message.text.startswith("/"):
        return False
    state = await get_bot_state(message.from_user.id)
    if state.get("fsm") not in ("debt_quick", "debt_amount"):
        return False
    return {"fsm": state["fsm"], "draft": dict(state.get("draft") or {})}


def _parse_amount(match: re.Match[str]) -> Optional[Decimal]:
    num = match["num"]
    if re.fullmatch(r"\d{1,3}(?:[ .,]\d{3})+", num):
        value = Decimal(re.sub(r"[ .,]", "", num))
    else:
        value = Decimal(num.replace(",", "."))
    value *= UNITS.get((match["unit"] or "").lower(), 1)
    # Tiyin yozilmaydi: ilovadagi kabi faqat butun so'm
    if value != value.to_integral_value() or not 0 < value <= MAX_AMOUNT:
        return None
    return value.quantize(Decimal(1))


def parse_quick_entry(text: str) -> Optional[tuple[str, Decimal, str]]:
    """'Akmal aka 50 ming un va yog'' -> (ism, summa, izoh)."""
    match = _QUICK_RE.match(text.strip())
    if match is None:
        return None
    amount = _parse_amount(match)
    name = " ".join(match["name"].split())
    if amount is None or not name or len(name) > 128:
        return None
    return name, amount, match["note"].strip()[:255]


def parse_amount_note(text: str) -> Optional[tuple[Decimal, str]]:
    match = _AMOUNT_NOTE_RE.match(text.strip())
    amount = _parse_amount(match) if match else None
    return None if amount is None else (amount, match["note"].strip()[:255])


def _button(text: str, data: str) -> InlineKeyboardButton:
    return InlineKeyboardButton(text=text, callback_data=data)


def _keyboard(*rows: list[InlineKeyboardButton]) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=list(rows))


def _cancel_row(shop_id: int) -> list[InlineKeyboardButton]:
    return [_button("❌ Bekor qilish", f"debt:menu:{shop_id}")]


async def _open_ledger(db: AsyncSession, telegram_id: int, shop_id: int) -> tuple[User, Shop]:
    user = (
        await db.execute(select(User).where(User.telegram_id == telegram_id))
    ).scalar_one_or_none()
    shop = (await db.execute(select(Shop).where(Shop.id == shop_id))).scalar_one_or_none()
    if user is None or shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")
    if not await is_feature_enabled(db, FEATURE_KEY, telegram_id):
        raise HTTPException(status_code=404, detail="Bu funksiya hozircha mavjud emas")
    await _get_shop_with_access(db, shop.slug, user, allowed_roles=("owner", "manager"))
    return user, shop


async def _open_extras(db: AsyncSession, telegram_id: int, shop_id: int) -> tuple[User, Shop]:
    user, shop = await _open_ledger(db, telegram_id, shop_id)
    if not await reminders_enabled(db, shop_id):
        raise HTTPException(status_code=404, detail="Bu funksiya hozircha mavjud emas")
    await enforce_extras_plan(db, shop_id)
    return user, shop


async def _pro_label(db: AsyncSession, shop_id: int, text: str) -> str:
    """Tarifda yo'q imkoniyat tugmasi ko'rinadi, bosilganda narxi aytiladi."""
    return text if await has_extras_plan(db, shop_id) else f"{text} (PRO)"


def _debtor_status(debtor: DebtorOut) -> str:
    lines = [f"Qoldiq: <b>{format_som(debtor.balance)}</b>"]
    if debtor.overdue_amount > 0:
        lines.append(f"🔴 Muddati o'tgan: <b>{format_som(debtor.overdue_amount)}</b>")
    elif debtor.next_due_date:
        lines.append(f"📅 Muddati: {debtor.next_due_date:%d.%m.%Y}")
    return "\n".join(lines)


@debts_router.callback_query(F.data.startswith("debt:"))
async def handle_debt_callback(callback: CallbackQuery) -> None:
    if not callback.data:
        return
    _, action, *args = callback.data.split(":")
    handler = _CALLBACKS.get(action)
    try:
        if handler is None:
            raise ValueError(action)
        numbers = [int(a) for a in args]
        async with AsyncSessionLocal() as db:
            await handler(callback, db, *numbers)
    except HTTPException as exc:
        await callback.answer(str(exc.detail)[:200], show_alert=True)
        return
    except (TypeError, ValueError):
        logger.warning("Nasiya tugmasi bajarilmadi: %s", callback.data, exc_info=True)
        await callback.answer("Tugma eskirgan, daftarni qayta oching")
        return
    await callback.answer()


async def _show_menu(callback: CallbackQuery, db: AsyncSession, shop_id: int) -> None:
    await clear_bot_state(callback.from_user.id, ["fsm", "draft"])
    _, shop = await _open_ledger(db, callback.from_user.id, shop_id)
    summary = await get_summary(db, shop.id)
    active = [d for d in summary.debtors if d.balance > 0]

    text = (
        f"📒 <b>Nasiya daftari — {html.escape(shop.name)}</b>\n\n"
        f"Jami qarz: <b>{format_som(summary.total_balance)}</b> ({summary.active_debtors} mijoz)\n"
    )
    if summary.overdue_amount > 0:
        text += f"🔴 Muddati o'tgan: <b>{format_som(summary.overdue_amount)}</b>\n"
    if not active:
        text += "\nHozircha hech kim qarzdor emas."
    elif len(active) > MENU_DEBTORS:
        text += f"\nEng muhim {MENU_DEBTORS} mijoz. Hammasi ilovada."

    rows = [[_button("➕ Nasiya yozish", f"debt:new:{shop.id}")]]
    for d in active[:MENU_DEBTORS]:
        mark = "🔴 " if d.overdue_amount > 0 else ""
        rows.append(
            [_button(f"{mark}{d.name[:30]} — {format_som(d.balance)}", f"debt:who:{shop.id}:{d.id}")]
        )
    rows.append(
        [
            InlineKeyboardButton(
                text="📒 To'liq daftar (ilovada)",
                web_app=WebAppInfo(url=mini_app_url(f"/debts/{shop.slug}?role=seller")),
            )
        ]
    )
    if summary.debtors and await reminders_enabled(db, shop.id):
        rows.append([_button(await _pro_label(db, shop.id, "📊 Excel fayl"), f"debt:xlsx:{shop.id}")])
    rows.append([_button("⬅️ Sotuvchi menyusi", f"seller:shop:{shop.id}")])
    await safe_edit(callback, text, _keyboard(*rows))


async def _start_quick(callback: CallbackQuery, db: AsyncSession, shop_id: int) -> None:
    await _open_ledger(db, callback.from_user.id, shop_id)
    await patch_bot_state(callback.from_user.id, fsm="debt_quick", draft={"shop_id": shop_id})
    await safe_edit(
        callback,
        "➕ <b>Yangi nasiya</b>\n\n"
        "Bitta xabarda yozing: <b>ism, summa, izoh</b>\n\n"
        "Masalan:\n<code>Akmal aka 50 ming un va yog'</code>\n<code>Dilnoza 120000</code>",
        _keyboard(_cancel_row(shop_id)),
    )


async def _show_debtor(
    callback: CallbackQuery, db: AsyncSession, shop_id: int, debtor_id: int
) -> None:
    await clear_bot_state(callback.from_user.id, ["fsm", "draft"])
    await _open_ledger(db, callback.from_user.id, shop_id)
    detail = await get_debtor_detail(db, shop_id, debtor_id)
    lines = [f"👤 <b>{html.escape(detail.debtor.name)}</b>"]
    if detail.debtor.phone:
        lines.append(f"📞 {detail.debtor.phone}")
    lines.append(_debtor_status(detail.debtor))
    extras = await reminders_enabled(db, shop_id)
    if detail.debtor.credit_limit is not None and await extras_active(db, shop_id):
        lines.append(f"🚧 Chegara: {format_som(detail.debtor.credit_limit)}")
    if extras and detail.debtor.telegram_linked:
        lines.append("🔔 Telegramga ulangan")
    lines.append("")
    for e in [e for e in detail.entries if e.cancelled_at is None][:5]:
        sign = "➖ To'lov" if e.kind == "payment" else "➕ Nasiya"
        note = f" · {html.escape(e.note)}" if e.note else ""
        mark = CUSTOMER_MARKS.get(e.customer_status or "", "") if extras else ""
        lines.append(
            f"{e.created_at.astimezone(TASHKENT_TZ):%d.%m} {sign} {format_som(e.amount)}{note}{mark}"
        )

    actions = [_button("➕ Nasiya", f"debt:add:{shop_id}:{debtor_id}:0")]
    if detail.debtor.balance > 0:
        actions.append(_button("💵 To'lov", f"debt:add:{shop_id}:{debtor_id}:1"))
    invite = []
    if extras and not detail.debtor.telegram_linked:
        label = await _pro_label(db, shop_id, "🔗 Telegramga ulash")
        invite.append([_button(label, f"debt:invite:{shop_id}:{debtor_id}")])
    await safe_edit(
        callback,
        "\n".join(lines).strip(),
        _keyboard(actions, *invite, [_button("⬅️ Daftar", f"debt:menu:{shop_id}")]),
    )


async def _show_invite(
    callback: CallbackQuery, db: AsyncSession, shop_id: int, debtor_id: int
) -> None:
    _, shop = await _open_extras(db, callback.from_user.id, shop_id)
    link = await create_invite_link(db, shop_id, debtor_id)
    debtor = (await get_debtor_detail(db, shop_id, debtor_id)).debtor
    share_url = "https://t.me/share/url?" + urlencode(
        {"url": link, "text": f"{shop.name}: nasiya daftaringiz"}, quote_via=quote
    )
    await safe_edit(
        callback,
        f"🔗 <b>{html.escape(debtor.name)}</b> uchun havola:\n\n<code>{link}</code>\n\n"
        "Uni faqat shu mijozga yuboring. Havola bir marta ishlaydi: mijoz ulangach, o'z qarzini "
        "ko'radi, yozuvlarni tasdiqlaydi va muddatdan oldin eslatma oladi.",
        _keyboard(
            [InlineKeyboardButton(text="📤 Mijozga yuborish", url=share_url)],
            [_button("⬅️ Orqaga", f"debt:who:{shop_id}:{debtor_id}")],
        ),
    )


async def _send_excel(callback: CallbackQuery, db: AsyncSession, shop_id: int) -> None:
    user, shop = await _open_extras(db, callback.from_user.id, shop_id)
    if not await send_ledger_xlsx(db, shop, user):
        raise HTTPException(status_code=502, detail="Faylni yuborib bo'lmadi, qayta urinib ko'ring")


async def _start_amount(
    callback: CallbackQuery, db: AsyncSession, shop_id: int, debtor_id: int, is_payment: int
) -> None:
    await _open_ledger(db, callback.from_user.id, shop_id)
    debtor = (await get_debtor_detail(db, shop_id, debtor_id)).debtor
    draft = {
        "shop_id": shop_id,
        "debtor_id": debtor_id,
        "kind": "payment" if is_payment else "debt",
    }
    await patch_bot_state(callback.from_user.id, fsm="debt_amount", draft=draft)
    title = "💵 <b>To'lov</b>" if is_payment else "➕ <b>Nasiya</b>"
    await safe_edit(
        callback,
        f"{title}: {html.escape(debtor.name)}\n{_debtor_status(debtor)}\n\n"
        "Summani yozing, xohlasangiz izoh bilan. Masalan: <code>50 ming naqd</code>",
        _keyboard(_cancel_row(shop_id)),
    )


@debts_router.message(_in_debt_flow)
async def handle_debt_text(message: Message, fsm: str, draft: dict[str, Any]) -> None:
    shop_id = int(draft["shop_id"])
    try:
        async with AsyncSessionLocal() as db:
            await _open_ledger(db, message.from_user.id, shop_id)
            if fsm == "debt_quick":
                parsed = parse_quick_entry(message.text)
                if parsed is None:
                    await message.answer(
                        "Tushunmadim. Avval ism, keyin summani yozing, masalan: "
                        "<code>Akmal aka 50 ming non</code>",
                        reply_markup=_keyboard(_cancel_row(shop_id)),
                    )
                    return
                name, amount, note = parsed
                draft = {"shop_id": shop_id, "kind": "debt", "name": name}
            else:
                parsed_amount = parse_amount_note(message.text)
                if parsed_amount is None:
                    await message.answer(
                        "Summani raqam bilan yozing, masalan: <code>50000</code>",
                        reply_markup=_keyboard(_cancel_row(shop_id)),
                    )
                    return
                amount, note = parsed_amount
            draft |= {"amount": str(amount), "note": note, "request_id": uuid.uuid4().hex}
            await patch_bot_state(message.from_user.id, fsm=fsm, draft=draft)

            if fsm == "debt_quick":
                matches = await _find_by_name(db, shop_id, draft["name"])
                if matches:
                    rows = [
                        [
                            _button(
                                f"👤 {d.name[:30]}{f' ({d.phone[-4:]})' if d.phone else ''}",
                                f"debt:pick:{d.id}",
                            )
                        ]
                        for d in matches
                    ]
                    await message.answer(
                        f"Daftarda <b>{html.escape(draft['name'])}</b> bor. Shu mijozmi?",
                        reply_markup=_keyboard(
                            *rows, [_button("➕ Yo'q, yangi mijoz", "debt:pick:0")], _cancel_row(shop_id)
                        ),
                    )
                    return
            text, kb = await _confirm_payload(db, draft)
            await message.answer(text, reply_markup=kb)
    except HTTPException as exc:
        await message.answer(f"⚠️ {html.escape(str(exc.detail))}")


async def _find_by_name(db: AsyncSession, shop_id: int, name: str) -> list[ShopDebtor]:
    debtors = (
        (await db.execute(select(ShopDebtor).where(ShopDebtor.shop_id == shop_id))).scalars().all()
    )
    return [d for d in debtors if d.name.casefold() == name.casefold()][:MAX_NAME_MATCHES]


async def _confirm_payload(
    db: AsyncSession, draft: dict[str, Any]
) -> tuple[str, InlineKeyboardMarkup]:
    shop_id = int(draft["shop_id"])
    if draft.get("debtor_id"):
        debtor = (await get_debtor_detail(db, shop_id, int(draft["debtor_id"]))).debtor
        who = f"{html.escape(debtor.name)} (hozirgi qoldiq {format_som(debtor.balance)})"
    else:
        who = f"{html.escape(draft['name'])} (yangi mijoz)"
    is_payment = draft["kind"] == "payment"
    text = (
        f"{'💵 To‘lov' if is_payment else '➕ Nasiya'}: <b>{format_som(Decimal(draft['amount']))}</b>\n"
        f"👤 {who}"
    )
    if draft.get("note"):
        text += f"\n📝 {html.escape(draft['note'])}"

    if is_payment:
        return f"{text}\n\nTo'g'rimi?", _keyboard(
            [_button("✅ Saqlash", "debt:ok:0")], _cancel_row(shop_id)
        )
    options = [_button(label, f"debt:ok:{days}") for days, label in DUE_OPTIONS]
    return f"{text}\n\nTo'g'ri bo'lsa, qaytarish muddatini tanlang:", _keyboard(
        options[:2], options[2:], _cancel_row(shop_id)
    )


async def _get_pending(telegram_id: int) -> dict[str, Any]:
    draft = dict((await get_bot_state(telegram_id)).get("draft") or {})
    if not draft.get("request_id"):
        raise ValueError("draft")
    return draft


async def _pick_debtor(callback: CallbackQuery, db: AsyncSession, debtor_id: int) -> None:
    draft = await _get_pending(callback.from_user.id)
    await _open_ledger(db, callback.from_user.id, int(draft["shop_id"]))
    draft["debtor_id"] = debtor_id or None
    text, kb = await _confirm_payload(db, draft)
    await patch_bot_state(callback.from_user.id, draft=draft)
    await safe_edit(callback, text, kb)


async def _save(callback: CallbackQuery, db: AsyncSession, due_days: int) -> None:
    if due_days not in dict(DUE_OPTIONS):
        raise ValueError(due_days)
    draft = await _get_pending(callback.from_user.id)
    # Tugma ikki marta bosilsa, ikkinchisi yozadigan narsa topmasligi uchun avval tozalaymiz
    await clear_bot_state(callback.from_user.id, ["fsm", "draft"])
    shop_id = int(draft["shop_id"])
    user, shop = await _open_ledger(db, callback.from_user.id, shop_id)

    debtor_id = draft.get("debtor_id")
    if not debtor_id:
        debtor_id = (await create_debtor(db, shop_id, draft["name"], None)).id
    entry = await add_entry(
        db,
        shop_id=shop_id,
        debtor_id=int(debtor_id),
        user_id=user.id,
        kind=draft["kind"],
        amount=Decimal(draft["amount"]),
        note=draft.get("note"),
        due_date=today_tashkent() + timedelta(days=due_days) if due_days else None,
        request_id=draft["request_id"],
    )
    await notify_customer(db, shop, entry)
    debtor = (await get_debtor_detail(db, shop_id, int(debtor_id))).debtor
    await safe_edit(
        callback,
        f"✅ Yozildi: {format_som(Decimal(draft['amount']))}\n\n"
        f"👤 <b>{html.escape(debtor.name)}</b>\n{_debtor_status(debtor)}",
        _keyboard(
            [
                _button("➕ Yana nasiya", f"debt:new:{shop_id}"),
                _button("📒 Daftar", f"debt:menu:{shop_id}"),
            ]
        ),
    )


_CALLBACKS = {
    "menu": _show_menu,
    "new": _start_quick,
    "who": _show_debtor,
    "add": _start_amount,
    "invite": _show_invite,
    "xlsx": _send_excel,
    "pick": _pick_debtor,
    "ok": _save,
}
