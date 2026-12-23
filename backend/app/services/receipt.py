import html
import logging
from typing import Optional

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.redis import mark_once
from app.core.security import decrypt_token
from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, User
from app.models.messaging import OrderMessage
from app.models.shop import Shop, ShopOrder, ShopOrderItem
from app.services.notify import (
    BotRef,
    SendResult,
    SendStatus,
    bot_ref_by_id,
    edit_message,
    owner_bot_refs,
    send_to_chat,
    send_to_user,
    shop_bot_refs,
)

logger = logging.getLogger(__name__)

# Telegram xabari 4096 belgidan oshsa umuman yuborilmaydi. Mijoz kiritgan uzun matnlar qisqartiriladi,
# mahsulotlar esa ro'yxat byudjetiga sig'ganicha chiqadi (jami summa har doim ko'rinadi).
_FREE_TEXT_LIMIT = 300
_ITEMS_BUDGET = 1800


def _short(value: str, limit: int = _FREE_TEXT_LIMIT) -> str:
    value = value.strip()
    return html.escape(value if len(value) <= limit else f"{value[: limit - 1]}…")

STATUS_LABELS: dict[str, str] = {
    "new": "🆕 Yangi buyurtma",
    "accepted": "✅ Qabul qilindi",
    "preparing": "👨‍🍳 Tayyorlanmoqda",
    "on_the_way": "🚚 Yo'lda",
    "completed": "🏁 Yakunlandi / Yetkazildi",
    "cancelled": "❌ Bekor qilindi",
}


def build_order_keyboard(order_id: int, current_status: str) -> InlineKeyboardMarkup:
    buttons = [
        ("accepted", "✅ Qabul qilindi"),
        ("preparing", "👨‍🍳 Tayyorlanmoqda"),
        ("on_the_way", "🚚 Yo'lda"),
        ("completed", "🏁 Yakunlandi"),
        ("cancelled", "❌ Bekor qilish"),
    ]
    row1 = [
        InlineKeyboardButton(
            text=f"• {label}" if st == current_status else label,
            callback_data=f"order_status:{order_id}:{st}",
        )
        for st, label in buttons[:2]
    ]
    row2 = [
        InlineKeyboardButton(
            text=f"• {label}" if st == current_status else label,
            callback_data=f"order_status:{order_id}:{st}",
        )
        for st, label in buttons[2:4]
    ]
    row3 = [
        InlineKeyboardButton(
            text=f"• {label}" if st == current_status else label,
            callback_data=f"order_status:{order_id}:{st}",
        )
        for st, label in buttons[4:]
    ]
    return InlineKeyboardMarkup(inline_keyboard=[row1, row2, row3])


def format_order_receipt_html(
    shop: Shop, order: ShopOrder, items: list[ShopOrderItem]
) -> str:
    pickup_label = "🚚 Yetkazib berish" if order.pickup_type == "delivery" else "🏃 Olib ketish"
    payment_label = "💳 Kartaga o'tkazma" if order.payment_method == "card" else "💵 Naqd pul"
    status_label = STATUS_LABELS.get(order.status, order.status)

    lines = [
        f"🧾 <b>Buyurtma #{order.order_number}</b> — {html.escape(shop.name)}",
        f"📌 Holat: <b>{status_label}</b>",
        "",
        f"👤 Mijoz: <b>{html.escape(order.customer_name)}</b>",
        f"📞 Telefon: <a href=\"tel:{html.escape(order.customer_phone)}\">{html.escape(order.customer_phone)}</a>",
        f"📦 Qabul turi: {pickup_label}",
    ]
    if order.address:
        lines.append(f"📍 Manzil: {_short(order.address)}")
    if order.latitude is not None and order.longitude is not None:
        lines.append(
            f"🗺 <a href=\"https://maps.google.com/?q={order.latitude},{order.longitude}\">Xaritada ko'rish</a>"
        )
    if order.delivery_time:
        lines.append(f"⏰ Vaqt: {_short(order.delivery_time, 64)}")
    lines.append(f"💰 To'lov: {payment_label}")
    if order.payment_receipt_url:
        raw_receipt = order.payment_receipt_url.strip()
        if raw_receipt.startswith(("http://", "https://")):
            receipt_href = raw_receipt
        elif raw_receipt.startswith("/"):
            receipt_href = f"{settings.WEBHOOK_BASE_URL.rstrip('/')}{raw_receipt}"
        else:
            receipt_href = ""
        if receipt_href.startswith(("http://", "https://")):
            lines.append(
                f"📎 <a href=\"{html.escape(receipt_href, quote=True)}\">To'lov chekini ko'rish</a>"
            )
    lines.append("")
    lines.append("<b>Mahsulotlar:</b>")
    used = 0
    for idx, it in enumerate(items, start=1):
        unit_txt = f" ({html.escape(it.unit)})" if it.unit else ""
        line = (
            f"{idx}. {html.escape(it.product_name)}{unit_txt} × {it.quantity} = <b>{int(it.line_total):,} so'm</b>"
        )
        discount_line = f"\n    🏷 {html.escape(it.discount_info)}" if getattr(it, "discount_info", None) else ""
        entry = line + discount_line
        used += len(entry) + 1
        if used > _ITEMS_BUDGET and idx > 1:
            lines.append(f"… va yana {len(items) - idx + 1} ta mahsulot (to'liq ro'yxat Buyurtmalar panelida)")
            break
        lines.append(entry)
    if order.note:
        lines.append("")
        lines.append(f"💬 Izoh: <i>{_short(order.note)}</i>")
    lines.append("")
    subtotal = getattr(order, "subtotal_amount", None)
    delivery_fee = getattr(order, "delivery_fee", None) or 0
    discount_amount = getattr(order, "discount_amount", None) or 0
    promocode_code = getattr(order, "promocode_code", None)
    if subtotal and (delivery_fee > 0 or discount_amount > 0):
        lines.append(f"🧾 Mahsulotlar: {int(subtotal):,} so'm")
    if discount_amount and discount_amount > 0:
        promo_label = f" ({html.escape(promocode_code)})" if promocode_code else ""
        lines.append(f"🎟 Chegirma{promo_label}: <b>-{int(discount_amount):,} so'm</b>")
    if order.pickup_type == "delivery":
        if delivery_fee and delivery_fee > 0:
            lines.append(f"🚚 Yetkazib berish: <b>{int(delivery_fee):,} so'm</b>")
        elif getattr(shop, "delivery_fee", 0) and shop.delivery_fee > 0:
            lines.append("🚚 Yetkazib berish: <b>Bepul</b>")
    lines.append(f"💳 <b>Jami summa: {int(order.total_amount):,} so'm</b>")
    return "\n".join(lines)


async def _get_sender_bot(db: AsyncSession, target_type: str, target_id: int) -> Optional[Bot]:
    res = await db.execute(
        select(CustomBot)
        .where(
            CustomBot.target_type == target_type,
            CustomBot.target_id == target_id,
            CustomBot.is_active.is_(True),
        )
        .order_by(CustomBot.id.asc())
    )
    custom = res.scalars().first()
    token = settings.BOT_TOKEN
    if custom is not None:
        try:
            token = decrypt_token(custom.encrypted_token)
        except ValueError:
            pass
    if not token or "DEV_BOT_TOKEN" in token or "REPLACE_WITH_REAL" in token:
        return None
    return Bot(token=token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))


def set_order_status(order: ShopOrder, new_status: str) -> bool:
    """Holatni o'zgartiradi. Holat avvalgidek bo'lsa False: mijozga takror xabar yuborilmaydi."""
    if order.status == new_status:
        return False
    if order.status == "new" and order.first_response_at is None:
        order.first_response_at = utcnow()
    order.status = new_status
    return True


async def _load_order(db: AsyncSession, order_id: int) -> Optional[ShopOrder]:
    res = await db.execute(
        select(ShopOrder)
        .options(selectinload(ShopOrder.items), selectinload(ShopOrder.shop))
        .where(ShopOrder.id == order_id)
    )
    return res.scalar_one_or_none()


async def _channel_bot_names(db: AsyncSession, shop_id: int) -> str:
    res = await db.execute(
        select(CustomBot.bot_username).where(
            CustomBot.target_type == "shop",
            CustomBot.target_id == shop_id,
            CustomBot.is_active.is_(True),
        )
    )
    names = [*res.scalars().all(), settings.BOT_USERNAME]
    return " yoki ".join(f"@{name}" for name in names)


async def _warn_owner_about_channel(
    db: AsyncSession, shop: Shop, owner: User, refs: list[BotRef]
) -> None:
    if not await mark_once(f"channel_broken:{shop.id}", ttl_seconds=86400):
        return
    await send_to_user(
        db,
        owner,
        refs,
        f"⚠️ <b>{html.escape(shop.name)}</b>: Kanalga chek yuborib bo'lmadi "
        f"(<code>{html.escape(str(shop.channel_id))}</code>).\n"
        f"Kanal ID to'g'riligini tekshiring va kanalga admin qilib qo'shing: "
        f"{html.escape(await _channel_bot_names(db, shop.id))}.\n"
        "Kanal tuzalguncha cheklar shu chatga keladi.",
    )


async def deliver_order_receipt(order_id: int) -> bool:
    """Chekni kanalga, kanal yo'q yoki ishlamasa do'kon egasining shaxsiy chatiga yuboradi.

    So'rovdan tashqarida (fonda yoki workerda) ishlaydi, shuning uchun o'z sessiyasini ochadi.
    """
    async with AsyncSessionLocal() as db:
        order = await _load_order(db, order_id)
        if order is None:
            return False
        delivered = await db.execute(
            select(OrderMessage.id).where(OrderMessage.order_id == order.id).limit(1)
        )
        if delivered.scalar_one_or_none() is not None:
            return False

        shop = order.shop
        order.receipt_attempts += 1
        await db.commit()

        text = format_order_receipt_html(shop, order, list(order.items))
        markup = build_order_keyboard(order.id, order.status)

        result: Optional[SendResult] = None
        kind = "channel"
        if shop.channel_id:
            result = await send_to_chat(await shop_bot_refs(db, shop.id), shop.channel_id, text, markup)

        if result is None or not result.ok:
            owner = await db.get(User, shop.owner_id)
            if owner is None:
                return False
            refs = await owner_bot_refs(db, owner.id)
            if result is not None and result.status in (SendStatus.UNREACHABLE, SendStatus.BOT_INVALID):
                await _warn_owner_about_channel(db, shop, owner, refs)
            result = await send_to_user(db, owner, refs, text, markup)
            kind = "owner"

        if not result.ok:
            if result.status is not SendStatus.NO_BOT:
                logger.error("Buyurtma cheki hech qayerga yetmadi (order=%s)", order.id)
            return False

        db.add(
            OrderMessage(
                order_id=order.id,
                bot_id=result.bot_id,
                chat_id=result.chat_id,
                message_id=result.message_id,
                kind=kind,
            )
        )
        if kind == "channel":
            order.channel_message_id = result.message_id
        await db.commit()
        return True


async def _notify_customer(db: AsyncSession, order: ShopOrder) -> None:
    customer = await db.get(User, order.customer_id) if order.customer_id else None
    if customer is None:
        return
    status_label = STATUS_LABELS.get(order.status, order.status)
    await send_to_user(
        db,
        customer,
        await shop_bot_refs(db, order.shop_id),
        f"🔔 <b>Buyurtma #{order.order_number}</b> ({html.escape(order.shop.name)})\n"
        f"Yangi holat: <b>{status_label}</b>",
    )


async def _sync_receipts(db: AsyncSession, order: ShopOrder) -> None:
    """Chekning barcha nusxalarini yangi holat bilan tahrirlaydi."""
    text = format_order_receipt_html(order.shop, order, list(order.items))
    markup = build_order_keyboard(order.id, order.status)
    res = await db.execute(select(OrderMessage).where(OrderMessage.order_id == order.id))
    copies = list(res.scalars().all())
    for copy in copies:
        ref = await bot_ref_by_id(db, copy.bot_id)
        if ref is not None:
            await edit_message(ref, copy.chat_id, copy.message_id, text, markup)

    # order_messages'dan oldingi buyurtmalar: qaysi bot yuborgani noma'lum, navbat bilan sinaymiz
    if not copies and order.channel_message_id and order.shop.channel_id:
        for ref in await shop_bot_refs(db, order.shop_id):
            if await edit_message(ref, order.shop.channel_id, order.channel_message_id, text, markup):
                break


async def publish_order_status(order_id: int) -> None:
    """Holat o'zgargach: cheklarni yangilash va xaridorga xabar."""
    async with AsyncSessionLocal() as db:
        order = await _load_order(db, order_id)
        if order is None:
            return
        await _sync_receipts(db, order)
        await _notify_customer(db, order)


async def check_shop_channel(db: AsyncSession, shop: Shop, channel_id: str) -> tuple[bool, str]:
    """Kanalga sinov xabari yuboradi. (muvaffaqiyat, sotuvchiga ko'rsatiladigan izoh)."""
    result = await send_to_chat(
        await shop_bot_refs(db, shop.id),
        channel_id,
        f"✅ <b>{html.escape(shop.name)}</b>: kanal ulandi. Yangi buyurtma cheklari shu yerga keladi.",
    )
    if result.ok:
        return True, "Sinov xabari kanalga yuborildi."
    if result.status is SendStatus.UNREACHABLE:
        names = await _channel_bot_names(db, shop.id)
        return False, f"Bot kanalga yoza olmadi. ID ni tekshiring va kanalga admin qilib qo'shing: {names}"
    if result.status is SendStatus.BOT_INVALID:
        return False, "Bot tokeni yaroqsiz. Shaxsiy botni qaytadan ulang."
    if result.status is SendStatus.NO_BOT:
        return False, "Serverda bot tokeni sozlanmagan."
    return False, "Telegram javob bermadi. Birozdan so'ng qayta urinib ko'ring."
