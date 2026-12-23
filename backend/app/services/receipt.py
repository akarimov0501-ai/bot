import html
import logging
from typing import Optional

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import decrypt_token
from app.models.core import CustomBot, User
from app.models.shop import Shop, ShopOrder, ShopOrderItem

logger = logging.getLogger(__name__)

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
        lines.append(f"📍 Manzil: {html.escape(order.address)}")
    if order.latitude is not None and order.longitude is not None:
        lines.append(
            f"🗺 <a href=\"https://maps.google.com/?q={order.latitude},{order.longitude}\">Xaritada ko'rish</a>"
        )
    if order.delivery_time:
        lines.append(f"⏰ Vaqt: {html.escape(order.delivery_time)}")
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
    for idx, it in enumerate(items, start=1):
        unit_txt = f" ({html.escape(it.unit)})" if it.unit else ""
        lines.append(
            f"{idx}. {html.escape(it.product_name)}{unit_txt} × {it.quantity} = <b>{int(it.line_total):,} so'm</b>"
        )
        if it.discount_text:
            lines.append(f"   🏷 <i>{html.escape(it.discount_text)}</i>")
    if order.note:
        lines.append("")
        lines.append(f"💬 Izoh: <i>{html.escape(order.note)}</i>")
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


async def send_order_receipt_to_channel(
    db: AsyncSession,
    shop: Shop,
    order: ShopOrder,
    items: list[ShopOrderItem],
) -> Optional[int]:
    if not shop.channel_id:
        return None
    bot = await _get_sender_bot(db, "shop", shop.id)
    if bot is None:
        return None

    text = format_order_receipt_html(shop, order, items)
    markup = build_order_keyboard(order.id, order.status)
    try:
        msg = await bot.send_message(
            chat_id=shop.channel_id,
            text=text,
            reply_markup=markup,
            disable_web_page_preview=True,
        )
        return msg.message_id
    except Exception as exc:
        logger.warning("Kanalga chek yuborishda xatolik (shop=%s): %s", shop.id, exc)
        return None
    finally:
        await bot.session.close()


async def notify_customer_order_status(
    db: AsyncSession,
    shop: Shop,
    order: ShopOrder,
) -> None:
    if not order.customer_id:
        return
    user_res = await db.execute(select(User).where(User.id == order.customer_id))
    customer = user_res.scalar_one_or_none()
    if customer is None:
        return

    bot = await _get_sender_bot(db, "shop", shop.id)
    if bot is None:
        return

    status_label = STATUS_LABELS.get(order.status, order.status)
    text = (
        f"🔔 <b>Buyurtma #{order.order_number}</b> ({html.escape(shop.name)})\n"
        f"Yangi holat: <b>{status_label}</b>"
    )
    try:
        await bot.send_message(chat_id=customer.telegram_id, text=text)
    except Exception as exc:
        logger.warning("Xaridorga xabar yuborishda xatolik (order=%s): %s", order.id, exc)
    finally:
        await bot.session.close()


async def sync_channel_order_message(
    db: AsyncSession,
    shop: Shop,
    order: ShopOrder,
    items: list[ShopOrderItem],
) -> None:
    if not shop.channel_id or not order.channel_message_id:
        return
    bot = await _get_sender_bot(db, "shop", shop.id)
    if bot is None:
        return
    try:
        await bot.edit_message_text(
            chat_id=shop.channel_id,
            message_id=order.channel_message_id,
            text=format_order_receipt_html(shop, order, items),
            reply_markup=build_order_keyboard(order.id, order.status),
            disable_web_page_preview=True,
        )
    except Exception as exc:
        logger.warning("Kanaldagi chekni yangilashda xatolik (order=%s): %s", order.id, exc)
    finally:
        await bot.session.close()
