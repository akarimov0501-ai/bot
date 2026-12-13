import base64
import hashlib
import hmac
import logging
from decimal import Decimal
from html import escape
from typing import Any, Optional
from urllib.parse import urlencode

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.base import utcnow
from app.models.core import PaymentInvoice, User, WalletTransaction

logger = logging.getLogger(__name__)


def is_provider_configured(provider: str) -> bool:
    if provider == "click":
        return bool(settings.CLICK_MERCHANT_ID and settings.CLICK_SERVICE_ID and settings.CLICK_SECRET_KEY)
    if provider == "payme":
        return bool(settings.PAYME_MERCHANT_ID and settings.PAYME_KEY)
    return False


def build_checkout_url(invoice: PaymentInvoice) -> Optional[str]:
    base_return = f"{settings.WEBHOOK_BASE_URL.rstrip('/')}/constructor"
    if invoice.provider == "click":
        if not (settings.CLICK_MERCHANT_ID and settings.CLICK_SERVICE_ID):
            return None
        qs = urlencode(
            {
                "service_id": settings.CLICK_SERVICE_ID,
                "merchant_id": settings.CLICK_MERCHANT_ID,
                "amount": f"{Decimal(invoice.amount):.2f}",
                "transaction_param": str(invoice.id),
                "return_url": base_return,
            }
        )
        return f"https://my.click.uz/services/pay?{qs}"

    if invoice.provider == "payme":
        if not settings.PAYME_MERCHANT_ID:
            return None
        amount_tiyin = int(Decimal(invoice.amount) * 100)
        raw = f"m={settings.PAYME_MERCHANT_ID};ac.invoice_id={invoice.id};a={amount_tiyin};c={base_return}"
        encoded = base64.b64encode(raw.encode("utf-8")).decode("ascii")
        return f"https://checkout.paycom.uz/{encoded}"

    return None


def compute_click_prepare_sign(
    click_trans_id: str,
    service_id: str,
    merchant_trans_id: str,
    amount: str,
    action: str,
    sign_time: str,
    secret_key: Optional[str] = None,
) -> str:
    key = secret_key if secret_key is not None else settings.CLICK_SECRET_KEY
    raw = f"{click_trans_id}{service_id}{key}{merchant_trans_id}{amount}{action}{sign_time}"
    return hashlib.md5(raw.encode("utf-8")).hexdigest()


def compute_click_complete_sign(
    click_trans_id: str,
    service_id: str,
    merchant_trans_id: str,
    merchant_prepare_id: str,
    amount: str,
    action: str,
    sign_time: str,
    secret_key: Optional[str] = None,
) -> str:
    key = secret_key if secret_key is not None else settings.CLICK_SECRET_KEY
    raw = (
        f"{click_trans_id}{service_id}{key}{merchant_trans_id}"
        f"{merchant_prepare_id}{amount}{action}{sign_time}"
    )
    return hashlib.md5(raw.encode("utf-8")).hexdigest()


def verify_payme_basic_auth(authorization: Optional[str]) -> bool:
    if not settings.PAYME_KEY or not authorization:
        return False
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "basic" or not token.strip():
        return False
    try:
        decoded = base64.b64decode(token.strip()).decode("utf-8")
    except Exception:
        return False
    login, sep, password = decoded.partition(":")
    if not sep or login != "Paycom":
        return False
    return hmac.compare_digest(password, settings.PAYME_KEY)


async def create_payment_invoice(
    db: AsyncSession,
    user: User,
    provider: str,
    amount: Decimal,
) -> PaymentInvoice:
    invoice = PaymentInvoice(
        user_id=user.id,
        provider=provider,
        amount=amount,
        status="pending",
    )
    db.add(invoice)
    await db.commit()
    await db.refresh(invoice)
    return invoice


async def notify_wallet_topup(user: User, invoice: PaymentInvoice) -> None:
    token = settings.BOT_TOKEN
    if not token or "DEV_BOT_TOKEN" in token or "REPLACE_WITH_REAL" in token:
        return
    bot = Bot(token=token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    try:
        await bot.send_message(
            chat_id=user.telegram_id,
            text=(
                f"💳 <b>Hamyon muvaffaqiyatli to'ldirildi!</b>\n\n"
                f"🧾 To'lov #{invoice.id} ({invoice.provider.upper()})\n"
                f"➕ Summa: <b>+{int(invoice.amount):,} so'm</b>\n"
                f"💰 Joriy balans: <b>{int(user.balance):,} so'm</b>"
            ),
        )
    except Exception as exc:
        logger.warning("To'lov chekini Telegramga yuborishda xatolik (user=%s): %s", user.id, exc)
    finally:
        await bot.session.close()


async def complete_payment_invoice(
    db: AsyncSession,
    invoice_id: int,
    external_id: Optional[str] = None,
) -> tuple[PaymentInvoice, bool]:
    """Idempotent to'lov tasdiqlash: qayta chaqirilsa balans ikki marta oshmaydi."""
    inv_res = await db.execute(
        select(PaymentInvoice)
        .where(PaymentInvoice.id == invoice_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    invoice = inv_res.scalar_one_or_none()
    if invoice is None:
        raise ValueError("Invoice topilmadi")

    if invoice.status == "paid":
        return invoice, False
    if invoice.status != "pending":
        raise ValueError(f"Invoice holati yakunlash uchun yaroqsiz: {invoice.status}")

    user_res = await db.execute(
        select(User)
        .where(User.id == invoice.user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    user = user_res.scalar_one()

    user.balance = Decimal(user.balance) + Decimal(invoice.amount)
    tx = WalletTransaction(
        user_id=user.id,
        amount=Decimal(invoice.amount),
        tx_type="topup",
        description=f"{invoice.provider.upper()} orqali hamyon to'ldirish (#{invoice.id})",
        reference_id=f"{invoice.provider}:{external_id or invoice.id}",
    )
    db.add(tx)

    invoice.status = "paid"
    if external_id:
        invoice.external_id = str(external_id)
    invoice.paid_at = utcnow()

    await db.commit()
    await db.refresh(invoice)
    await db.refresh(user)

    await notify_wallet_topup(user, invoice)
    return invoice, True


def get_qr_topup_config() -> dict[str, Any]:
    click_qr = settings.TOPUP_CLICK_QR_URL.strip()
    click_pay = settings.TOPUP_CLICK_PAY_URL.strip()
    paynet_qr = settings.TOPUP_PAYNET_QR_URL.strip()
    paynet_pay = settings.TOPUP_PAYNET_PAY_URL.strip()
    card_num = settings.TOPUP_CARD_NUMBER.strip()
    card_holder = settings.TOPUP_CARD_HOLDER.strip()
    admin_contact = settings.TOPUP_ADMIN_CONTACT.strip()
    enabled = bool(click_qr or click_pay or paynet_qr or paynet_pay or card_num)
    return {
        "enabled": enabled,
        "click_qr_url": click_qr or None,
        "click_pay_url": click_pay or None,
        "paynet_qr_url": paynet_qr or None,
        "paynet_pay_url": paynet_pay or None,
        "card_number": card_num or None,
        "card_holder": card_holder or None,
        "admin_contact": admin_contact or None,
    }


async def notify_admins_qr_topup(
    user: User,
    provider: str,
    amount: Decimal,
    invoice_id: Optional[int] = None,
) -> int:
    admin_ids = settings.admin_telegram_ids
    token = settings.BOT_TOKEN
    if not admin_ids or not token or "DEV_BOT_TOKEN" in token or "REPLACE_WITH_REAL" in token:
        return 0

    amt_int = int(Decimal(amount))
    provider_label = {
        "click_qr": "Click QR",
        "paynet_qr": "Paynet QR",
        "card": "Karta (P2P)",
    }.get(provider, provider.upper())
    username_line = f"@{escape(user.username)}" if user.username else "yo'q"
    phone_line = escape(user.phone) if user.phone else "yo'q"
    invoice_line = f"🧾 So'rov: <b>#{invoice_id}</b>\n" if invoice_id is not None else ""
    text = (
        f"💸 <b>Yangi QR/P2P to'lov xabari!</b>\n\n"
        f"{invoice_line}"
        f"👤 Foydalanuvchi: <b>{escape(user.full_name)}</b>\n"
        f"🆔 Telegram ID: <code>{user.telegram_id}</code> (username: {username_line})\n"
        f"📞 Telefon: {phone_line}\n"
        f"🏦 Usul: <b>{provider_label}</b>\n"
        f"💵 Summa: <b>{amt_int:,} so'm</b>\n\n"
        "Pul tushganini tekshirib, quyidagi tugma orqali tasdiqlang:"
    )
    approve_cb = (
        f"adm_topup_inv:{invoice_id}"
        if invoice_id is not None
        else f"adm_topup:{user.id}:{amt_int}"
    )
    reject_cb = (
        f"adm_topup_inv_reject:{invoice_id}"
        if invoice_id is not None
        else f"adm_topup_reject:{user.id}:{amt_int}"
    )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text=f"✅ +{amt_int:,} so'm tasdiqlash",
                    callback_data=approve_cb,
                ),
                InlineKeyboardButton(
                    text="❌ Rad etish",
                    callback_data=reject_cb,
                ),
            ]
        ]
    )

    sent = 0
    bot = Bot(token=token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    try:
        for admin_tg_id in admin_ids:
            try:
                await bot.send_message(chat_id=admin_tg_id, text=text, reply_markup=kb)
                sent += 1
            except Exception as exc:
                logger.warning("Admin QR topup xabarini yuborishda xatolik (admin=%s): %s", admin_tg_id, exc)
    finally:
        await bot.session.close()
    return sent
