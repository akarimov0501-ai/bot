import asyncio
import html
import logging
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Optional
from zoneinfo import ZoneInfo

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.redis import mark_once, reset_memory_marks
from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, Subscription, User, WalletTransaction
from app.models.messaging import OrderMessage
from app.models.shop import Shop, ShopDebtEntry, ShopDebtor, ShopOrder
from app.services.deal_alerts import collect_digests
from app.services.deals import apply_due_deals
from app.services.debts import (
    extras_active,
    format_som,
    get_summary,
    today_tashkent,
    unpaid_debts,
)
from app.services.notify import owner_bot_refs, send_to_user
from app.services.receipt import deliver_order_receipt
from app.services.telegram import send_main_bot_message

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
TASHKENT_TZ = ZoneInfo("Asia/Tashkent")
MAX_OVERDUE_LINES = 20

# Nazorat faqat yaqindagi buyurtmalarga qaraydi: deploydan keyin eski buyurtmalar yog'ilib ketmasin
ORDER_WATCH_WINDOW = timedelta(hours=24)
RECEIPT_RETRY_BASE = timedelta(minutes=2)
UNANSWERED_AFTER = timedelta(minutes=15)


def reset_memory_reminders() -> None:
    reset_memory_marks()


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _button_markup(text: str, data: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text=text, callback_data=data)]]
    )


async def _mark_reminder_once(key: str, ttl_seconds: int = 7 * 86400) -> bool:
    """True qaytaradi agar ushbu kalit hali yuborilmagan bo'lsa (va darhol belgilaydi)."""
    return await mark_once(key, ttl_seconds=ttl_seconds)


async def _send_tg_notice(telegram_id: int, text: str) -> bool:
    async with AsyncSessionLocal() as db:
        user = (await db.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
        if user is None:
            return False
        result = await send_to_user(db, user, await owner_bot_refs(db, user.id), text)
        return result.ok


async def check_expired_trials() -> int:
    now = utcnow()
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(Subscription).where(
                Subscription.plan == "trial",
                Subscription.trial_ends_at.is_not(None),
                Subscription.trial_ends_at <= now,
            )
        )
        expired = list(res.scalars().all())
        notices: list[tuple[int, str]] = []
        for sub in expired:
            owner = (await db.execute(select(User).where(User.id == sub.owner_id))).scalar_one_or_none()
            shop = (
                (await db.execute(select(Shop).where(Shop.id == sub.target_id))).scalar_one_or_none()
                if sub.module == "shop"
                else None
            )
            shop_name = html.escape(shop.name) if shop else f"#{sub.target_id}"
            if sub.joined_at is not None or sub.pro_ends_at is not None:
                sub.plan = "free"
                msg = (
                    f"ℹ️ <b>{shop_name}</b> do'konining sinov muddati tugadi va bepul (FREE) tarifga o'tdi."
                )
            else:
                sub.plan = "unpaid"
                msg = (
                    f"⏳ <b>{shop_name}</b> do'konining {settings.SHOP_TRIAL_DAYS} kunlik sinov (Trial) muddati tugadi!\n"
                    f"Do'koningiz abadiy bepul ishlashi uchun bir martalik <b>Qo'shilish to'lovini ({settings.SHOP_JOIN_FEE:,} so'm)</b> amalga oshiring."
                )
            if owner:
                notices.append((owner.telegram_id, msg))
        if expired:
            await db.commit()
            logger.info("%s ta muddati tugagan trial qayta ishlandi", len(expired))
            for tg_id, text in notices:
                await send_main_bot_message(tg_id, text)
        return len(expired)


async def check_expiring_subscriptions() -> int:
    """Trial yoki PRO muddati tugashiga 3 kun va 1 kun qolganda sotuvchiga eslatma yuboradi."""
    now = utcnow()
    sent_count = 0
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(Subscription).where(Subscription.plan.in_(["trial", "pro"]))
        )
        subs = list(res.scalars().all())
        for sub in subs:
            ends_at = _ensure_utc(sub.pro_ends_at if sub.plan == "pro" else sub.trial_ends_at)
            if ends_at is None or ends_at <= now:
                continue

            remaining = ends_at - now
            if remaining <= timedelta(days=1):
                bucket = "1d"
                label = "1 kundan kam vaqt"
            elif remaining <= timedelta(days=3):
                bucket = "3d"
                label = "3 kundan kam vaqt"
            else:
                continue

            dedup_key = f"sub_remind:{sub.id}:{sub.plan}:{bucket}:{ends_at.date().isoformat()}"
            if not await mark_once(dedup_key):
                continue

            owner = (await db.execute(select(User).where(User.id == sub.owner_id))).scalar_one_or_none()
            if owner is None:
                continue
            shop = (
                (await db.execute(select(Shop).where(Shop.id == sub.target_id))).scalar_one_or_none()
                if sub.module == "shop"
                else None
            )
            shop_name = html.escape(shop.name) if shop else f"#{sub.target_id}"
            plan_name = "PRO" if sub.plan == "pro" else f"{settings.SHOP_TRIAL_DAYS} kunlik Trial"
            text = (
                f"⏳ <b>Obuna eslatmasi</b>\n\n"
                f"<b>{shop_name}</b> do'konining <b>{plan_name}</b> muddati tugashiga {label} qoldi "
                f"({ends_at.astimezone(TASHKENT_TZ).strftime('%d.%m.%Y %H:%M')}).\n"
                f"💰 Joriy balansingiz: <b>{int(owner.balance):,} so'm</b>."
            )
            await send_main_bot_message(owner.telegram_id, text)
            sent_count += 1
    return sent_count


async def process_expired_pro_subscriptions() -> dict[str, int]:
    """Muddati tugagan PRO obunalarni avtomatik uzaytirish yoki FREE ga o'tkazish."""
    now = utcnow()
    renewed = 0
    downgraded = 0
    notices: list[tuple[int, str]] = []

    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(Subscription).where(
                Subscription.plan == "pro",
                Subscription.pro_ends_at.is_not(None),
                Subscription.pro_ends_at <= now,
            )
        )
        expired_pros = list(res.scalars().all())
        for sub in expired_pros:
            price = Decimal(
                settings.PRO_SHOP_MONTHLY_PRICE if sub.module == "shop" else settings.PRO_ERP_MONTHLY_PRICE
            )
            owner_res = await db.execute(
                select(User)
                .where(User.id == sub.owner_id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
            owner = owner_res.scalar_one_or_none()
            shop = (
                (await db.execute(select(Shop).where(Shop.id == sub.target_id))).scalar_one_or_none()
                if sub.module == "shop"
                else None
            )
            shop_name = html.escape(shop.name) if shop else f"#{sub.target_id}"

            if owner is not None and sub.auto_renew and Decimal(owner.balance) >= price:
                owner.balance = Decimal(owner.balance) - price
                db.add(
                    WalletTransaction(
                        user_id=owner.id,
                        amount=-price,
                        tx_type="subscription",
                        description=f"{sub.module.upper()} #{sub.target_id} uchun PRO avtomatik uzaytirish (30 kun)",
                        reference_id=f"auto_renew:{sub.module}:{sub.target_id}",
                    )
                )
                sub.pro_ends_at = now + timedelta(days=30)
                sub.plan = "pro"
                await db.flush()
                # Pauza qilingan sub-botlar bo'lsa qayta faollashtiramiz
                bots_res = await db.execute(
                    select(CustomBot).where(
                        CustomBot.target_type == sub.module,
                        CustomBot.target_id == sub.target_id,
                        CustomBot.is_active.is_(False),
                    )
                )
                for cb in bots_res.scalars().all():
                    cb.is_active = True
                renewed += 1
                notices.append(
                    (
                        owner.telegram_id,
                        f"✅ <b>{shop_name}</b> do'konining Do'kon ochish to'lovi (PRO) hamyondan avtomatik 30 kunga uzaytirildi "
                        f"(-{int(price):,} so'm).\n💰 Qolgan balans: <b>{int(owner.balance):,} so'm</b>.",
                    )
                )
            else:
                sub.plan = "free"
                downgraded += 1
                if owner is not None:
                    notices.append(
                        (
                            owner.telegram_id,
                            f"⚠️ <b>{shop_name}</b> do'konining PRO muddati tugadi va bepul qo'shilishga (FREE) o'tkazildi.\n"
                            f"Hamyonda mablag' yetarli emas (kerak: {int(price):,} so'm, balans: {int(owner.balance):,} so'm).\n"
                            f"Bepul qo'shilishda {settings.SHOP_FREE_PRODUCT_LIMIT} tagacha mahsulot va {settings.FREE_CUSTOM_BOT_LIMIT} ta shaxsiy sub-bot abadiy bepul ishlashda davom etadi.",
                        )
                    )

        if expired_pros:
            await db.commit()
            logger.info("PRO obunalar qayta ishlandi: %s uzaytirildi, %s free ga o'tdi", renewed, downgraded)

    for tg_id, text in notices:
        await send_main_bot_message(tg_id, text)

    return {"renewed": renewed, "downgraded": downgraded}


async def enforce_custom_bot_grace_period() -> int:
    """PRO/Trial tugaganidan so'ng grace period (default 3 kun) o'tgach CustomBot ni pauza qiladi."""
    now = utcnow()
    grace = timedelta(days=settings.CUSTOM_BOT_GRACE_DAYS)
    paused = 0
    notices: list[tuple[int, str]] = []

    async with AsyncSessionLocal() as db:
        bots_res = await db.execute(
            select(CustomBot)
            .where(
                CustomBot.is_active.is_(True),
                CustomBot.target_type == "shop",
            )
            .order_by(CustomBot.id.asc())
        )
        active_bots = list(bots_res.scalars().all())
        seen_per_shop: dict[int, int] = {}
        for cb in active_bots:
            sub_res = await db.execute(
                select(Subscription).where(
                    Subscription.module == "shop",
                    Subscription.target_id == cb.target_id,
                )
            )
            sub = sub_res.scalar_one_or_none()

            is_joined = sub is not None and (sub.joined_at is not None or sub.pro_ends_at is not None)
            if is_joined:
                seen_per_shop[cb.target_id] = seen_per_shop.get(cb.target_id, 0) + 1
                # Qo'shilish to'lovini to'lagan do'konning 1-sub-boti abadiy bepul
                if seen_per_shop[cb.target_id] <= settings.FREE_CUSTOM_BOT_LIMIT:
                    continue

            # Faol PRO yoki Trial bo'lsa tegmaymiz
            if sub is not None:
                pro_ends = _ensure_utc(sub.pro_ends_at)
                trial_ends = _ensure_utc(sub.trial_ends_at)
                if sub.plan == "pro" and pro_ends and pro_ends > now:
                    continue
                if sub.plan == "trial" and trial_ends and trial_ends > now:
                    continue
                candidates = [dt for dt in (pro_ends, trial_ends) if dt is not None]
                expired_at = max(candidates) if candidates else _ensure_utc(cb.created_at)
            else:
                expired_at = _ensure_utc(cb.created_at)

            if expired_at is not None and now >= expired_at + grace:
                cb.is_active = False
                paused += 1
                owner = (await db.execute(select(User).where(User.id == cb.owner_id))).scalar_one_or_none()
                if owner is not None:
                    notices.append(
                        (
                            owner.telegram_id,
                            f"⏸ <b>@{html.escape(cb.bot_username)}</b> shaxsiy botingiz PRO muddati tugagani sababli "
                            f"({settings.CUSTOM_BOT_GRACE_DAYS} kunlik imtiyozli davrdan so'ng) vaqtincha to'xtatildi.\n"
                            "PRO tarifni qayta yoqqaningizda botingiz avtomatik yana faollashadi.",
                        )
                    )

        if paused:
            await db.commit()
            logger.info("%s ta CustomBot grace period tugagani sababli pauza qilindi", paused)

    for tg_id, text in notices:
        await send_main_bot_message(tg_id, text)

    return paused


async def send_debt_reminders() -> int:
    """Muddatiga 1 kun yoki kamroq qolgan qarzni mijozga, muddati o'tganini do'kon egasiga eslatadi.

    Har bir muddat uchun bir marta yuboriladi, kunda takrorlanmaydi.
    """
    today = today_tashkent()
    tomorrow = today + timedelta(days=1)
    notices: list[tuple[int, str, Optional[InlineKeyboardMarkup]]] = []

    async with AsyncSessionLocal() as db:
        due_debtor_ids = select(ShopDebtEntry.debtor_id).where(
            ShopDebtEntry.kind == "debt",
            ShopDebtEntry.cancelled_at.is_(None),
            ShopDebtEntry.due_date <= tomorrow,
        )
        rows = await db.execute(
            select(ShopDebtor, ShopDebtEntry)
            .join(ShopDebtEntry, ShopDebtEntry.debtor_id == ShopDebtor.id)
            .where(ShopDebtor.id.in_(due_debtor_ids))
            .order_by(ShopDebtor.id, ShopDebtEntry.id)
        )
        shops: dict[int, dict[int, tuple[ShopDebtor, list[ShopDebtEntry]]]] = {}
        for debtor, entry in rows.all():
            shops.setdefault(debtor.shop_id, {}).setdefault(debtor.id, (debtor, []))[1].append(entry)

        for shop_id, debtors in shops.items():
            if not await extras_active(db, shop_id):
                continue
            shop = (await db.execute(select(Shop).where(Shop.id == shop_id))).scalar_one()

            overdue_lines: list[str] = []
            for debtor, entries in debtors.values():
                overdue = Decimal("0.00")
                last_overdue: Optional[date] = None
                soon: dict[date, Decimal] = {}
                for entry, unpaid in unpaid_debts(entries):
                    due = entry.due_date
                    if due is None or due > tomorrow:
                        continue
                    if due < today:
                        overdue += unpaid
                        last_overdue = due
                    else:
                        soon[due] = soon.get(due, Decimal("0.00")) + unpaid

                if last_overdue is not None and await _mark_reminder_once(
                    f"debt_overdue:{debtor.id}:{last_overdue.isoformat()}", ttl_seconds=30 * 86400
                ):
                    overdue_lines.append(
                        f"• {html.escape(debtor.name)} — <b>{format_som(overdue)}</b> "
                        f"({last_overdue:%d.%m.%Y})"
                    )

                if debtor.customer_id is None:
                    continue
                due_lines = [
                    f"• {'Bugun' if due == today else 'Ertaga'} ({due:%d.%m.%Y}): <b>{format_som(amount)}</b>"
                    for due, amount in soon.items()
                    if await _mark_reminder_once(f"debt_due:{debtor.id}:{due.isoformat()}")
                ]
                if due_lines:
                    customer = (
                        await db.execute(select(User).where(User.id == debtor.customer_id))
                    ).scalar_one()
                    notices.append(
                        (
                            customer.telegram_id,
                            f"⏰ <b>{html.escape(shop.name)}</b>: nasiyani qaytarish muddati keldi\n"
                            + "\n".join(due_lines),
                            _button_markup("📒 Batafsil", f"mydebt:show:{debtor.id}"),
                        )
                    )

            if overdue_lines:
                owner = (await db.execute(select(User).where(User.id == shop.owner_id))).scalar_one()
                shown = overdue_lines[:MAX_OVERDUE_LINES]
                if len(overdue_lines) > len(shown):
                    shown.append(f"… va yana {len(overdue_lines) - len(shown)} ta mijoz")
                notices.append(
                    (
                        owner.telegram_id,
                        f"🔴 <b>{html.escape(shop.name)}</b>: nasiya muddati o'tdi\n" + "\n".join(shown),
                        _button_markup("📒 Nasiya daftari", f"debt:menu:{shop.id}"),
                    )
                )

    for telegram_id, text, markup in notices:
        await send_main_bot_message(telegram_id, text, markup)
        await asyncio.sleep(0.05)
    if notices:
        logger.info("%s ta nasiya eslatmasi yuborildi", len(notices))
    return len(notices)


async def _debt_report_line(db: AsyncSession, shop_id: int, day_start: datetime) -> str:
    """Kechki hisobot uchun nasiya qatori; bugun yozuv ham, qarz ham bo'lmasa, bo'sh."""
    if not await extras_active(db, shop_id):
        return ""
    rows = await db.execute(
        select(ShopDebtEntry.kind, func.sum(ShopDebtEntry.amount))
        .join(ShopDebtor, ShopDebtor.id == ShopDebtEntry.debtor_id)
        .where(
            ShopDebtor.shop_id == shop_id,
            ShopDebtEntry.cancelled_at.is_(None),
            ShopDebtEntry.created_at >= day_start,
        )
        .group_by(ShopDebtEntry.kind)
    )
    today = {kind: Decimal(total) for kind, total in rows.all()}
    total_balance = (await get_summary(db, shop_id)).total_balance
    if not today and total_balance <= 0:
        return ""
    zero = Decimal("0.00")
    return (
        f"\n📒 Nasiya: berildi <b>{format_som(today.get('debt', zero))}</b>, "
        f"qaytdi <b>{format_som(today.get('payment', zero))}</b>, "
        f"jami qarz <b>{format_som(total_balance)}</b>"
    )


async def send_daily_shop_reports() -> int:
    """Har kuni 21:00 (Asia/Tashkent) da kun davomida buyurtma olgan faol do'kon egalariga hisobot yuboradi."""
    now_local = datetime.now(TASHKENT_TZ)
    day_start_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    day_start_utc = day_start_local.astimezone(timezone.utc)
    today_iso = now_local.date().isoformat()

    sent_count = 0
    notices: list[tuple[int, str]] = []

    async with AsyncSessionLocal() as db:
        orders_res = await db.execute(
            select(ShopOrder)
            .options(selectinload(ShopOrder.items))
            .where(ShopOrder.created_at >= day_start_utc)
        )
        today_orders = list(orders_res.scalars().all())
        if not today_orders:
            return 0

        orders_by_shop: dict[int, list[ShopOrder]] = {}
        for o in today_orders:
            orders_by_shop.setdefault(o.shop_id, []).append(o)

        for shop_id, shop_orders in orders_by_shop.items():
            dedup_key = f"daily_report:{shop_id}:{today_iso}"
            if not await mark_once(dedup_key, ttl_seconds=2 * 86400):
                continue

            shop = (await db.execute(select(Shop).where(Shop.id == shop_id))).scalar_one_or_none()
            if shop is None:
                continue
            owner = (await db.execute(select(User).where(User.id == shop.owner_id))).scalar_one_or_none()
            if owner is None:
                continue

            total_count = len(shop_orders)
            cancelled_count = sum(1 for o in shop_orders if o.status == "cancelled")
            completed_count = sum(1 for o in shop_orders if o.status == "completed")
            active_orders = [o for o in shop_orders if o.status != "cancelled"]
            revenue = sum((Decimal(o.total_amount) for o in active_orders), Decimal("0.00"))
            avg_check = (revenue / len(active_orders)) if active_orders else Decimal("0.00")

            prod_counts: dict[str, int] = {}
            for o in active_orders:
                for it in o.items:
                    prod_counts[it.product_name] = prod_counts.get(it.product_name, 0) + int(it.quantity)
            top_line = ""
            if prod_counts:
                top_name, top_qty = max(prod_counts.items(), key=lambda x: x[1])
                top_line = f"\n🏆 Eng ko'p sotilgan: <b>{html.escape(top_name)}</b> ({top_qty} ta)"

            text = (
                f"📊 <b>Kunlik hisobot ({now_local.strftime('%d.%m.%Y')})</b> — {html.escape(shop.name)}\n\n"
                f"📦 Buyurtmalar: <b>{total_count} ta</b> (yakunlandi: {completed_count}, bekor: {cancelled_count})\n"
                f"💰 Kunlik tushum: <b>{int(revenue):,} so'm</b>\n"
                f"🧾 O'rtacha chek: <b>{int(avg_check):,} so'm</b>"
                f"{top_line}"
                f"{await _debt_report_line(db, shop_id, day_start_utc)}"
            )
            notices.append((owner.telegram_id, text))

    for tg_id, text in notices:
        await send_main_bot_message(tg_id, text)
        sent_count += 1
    if sent_count:
        logger.info("%s ta do'kon egasiga 21:00 kunlik hisobot yuborildi", sent_count)
    return sent_count


async def run_deal_updates() -> int:
    """Muddati kelgan chegirmalarni tugatadi, muddati o'tgan mahsulotlarni sotuvdan oladi."""
    async with AsyncSessionLocal() as db:
        changed = await apply_due_deals(db)
    if changed:
        logger.info("%s ta mahsulotning chegirmasi yoki muddati yangilandi", changed)
    return changed


async def send_deal_alerts() -> int:
    """Har kuni 11:00 da rozilik bergan xaridorlarga hududidagi yangi chegirmalarni yuboradi."""
    async with AsyncSessionLocal() as db:
        digests = await collect_digests(db)
    sent = 0
    for telegram_id, text, markup in digests:
        sent += await send_main_bot_message(telegram_id, text, markup)
        await asyncio.sleep(0.05)
    if digests:
        logger.info("Yangi chegirmalar xabari: %s tadan %s tasi yetib bordi", len(digests), sent)
    return sent


async def resend_undelivered_receipts() -> int:
    """Cheki hech qayerga bormagan yangi buyurtmalarni qayta yuboradi (2, 4, 8... daqiqa oralatib)."""
    now = utcnow()
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(ShopOrder.id, ShopOrder.created_at, ShopOrder.receipt_attempts)
            .where(
                ShopOrder.status == "new",
                ShopOrder.created_at >= now - ORDER_WATCH_WINDOW,
                ShopOrder.created_at <= now - RECEIPT_RETRY_BASE,
                ShopOrder.channel_message_id.is_(None),
                ~select(OrderMessage.id).where(OrderMessage.order_id == ShopOrder.id).exists(),
            )
            .order_by(ShopOrder.created_at.asc())
        )
        due = [
            order_id
            for order_id, created_at, attempts in res.all()
            if now - _ensure_utc(created_at) >= RECEIPT_RETRY_BASE * 2**attempts
        ]
    sent = 0
    for order_id in due:
        if await deliver_order_receipt(order_id):
            sent += 1
    if sent:
        logger.info("%s ta yetib bormagan chek qayta yuborildi", sent)
    return sent


def _parse_hhmm(value: Any) -> Optional[int]:
    try:
        hours, minutes = str(value).split(":")[:2]
        return int(hours) * 60 + int(minutes)
    except ValueError:
        return None


def is_shop_open(work_hours: Optional[dict[str, Any]], now_local: datetime) -> bool:
    """Ish vaqti sozlanmagan bo'lsa 08:00–22:00 deb olinadi, kechasi eslatma yuborilmaydi.

    Ochilish va yopilish bir xil bo'lsa (00:00–00:00), do'kon 24 soat ishlaydi.
    """
    wh = work_hours if isinstance(work_hours, dict) and work_hours.get("enabled") else {}
    opens = _parse_hhmm(wh.get("open"))
    closes = _parse_hhmm(wh.get("close"))
    if opens is None or closes is None:
        opens, closes = 8 * 60, 22 * 60
    days = wh.get("days") or [1, 2, 3, 4, 5, 6, 7]
    today = now_local.isoweekday()
    yesterday = 7 if today == 1 else today - 1
    minute = now_local.hour * 60 + now_local.minute
    if closes > opens:
        return today in days and opens <= minute < closes
    # Yarim tundan o'tadigan smena: ertalabki qismi kechagi ish kuniga tegishli
    return (today in days and minute >= opens) or (yesterday in days and minute < closes)


async def remind_unanswered_orders(now: Optional[datetime] = None) -> int:
    """15 daqiqa javobsiz qolgan buyurtmalar uchun har bir do'kon egasiga bitta umumiy eslatma."""
    now = (now or utcnow()).astimezone(timezone.utc)
    cutoff = now - UNANSWERED_AFTER
    sent = 0
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(ShopOrder)
            .options(selectinload(ShopOrder.shop))
            .where(
                ShopOrder.status == "new",
                ShopOrder.reminded_at.is_(None),
                ShopOrder.created_at >= now - ORDER_WATCH_WINDOW,
                ShopOrder.created_at <= cutoff,
                # Chek kechikib borgan bo'lsa, sotuvchiga javob berish uchun vaqt qoldiramiz
                ~select(OrderMessage.id)
                .where(OrderMessage.order_id == ShopOrder.id, OrderMessage.created_at > cutoff)
                .exists(),
            )
            .order_by(ShopOrder.created_at.asc())
        )
        by_shop: dict[int, list[ShopOrder]] = {}
        for order in res.scalars().all():
            by_shop.setdefault(order.shop_id, []).append(order)

        for orders in by_shop.values():
            shop = orders[0].shop
            if not is_shop_open(shop.work_hours_json, now.astimezone(TASHKENT_TZ)):
                continue
            owner = await db.get(User, shop.owner_id)
            if owner is None:
                continue
            lines = [
                f"• <b>#{o.order_number}</b> — {int(o.total_amount):,} so'm, "
                f"{int((now - _ensure_utc(o.created_at)).total_seconds() // 60)} daqiqa oldin"
                for o in orders[:10]
            ]
            if len(orders) > 10:
                lines.append(f"… va yana {len(orders) - 10} ta")
            # Avval belgilaymiz: yuborishdagi xato har 5 daqiqada takroriy eslatmaga aylanmasin
            for o in orders:
                o.reminded_at = now
            await db.commit()
            ok = await _send_tg_notice(
                owner.telegram_id,
                f"⏰ <b>{html.escape(shop.name)}</b>: {len(orders)} ta buyurtma javob kutmoqda\n\n"
                + "\n".join(lines),
            )
            sent += int(ok)
    return sent


async def watch_orders() -> None:
    await resend_undelivered_receipts()
    await remind_unanswered_orders()
async def run_subscription_maintenance() -> None:
    await check_expired_trials()
    await process_expired_pro_subscriptions()
    await check_expiring_subscriptions()
    await enforce_custom_bot_grace_period()


async def main() -> None:
    scheduler = AsyncIOScheduler(timezone=TASHKENT_TZ)
    scheduler.add_job(run_subscription_maintenance, CronTrigger(minute=15))
    scheduler.add_job(send_daily_shop_reports, CronTrigger(hour=21, minute=0, timezone=TASHKENT_TZ))
    scheduler.add_job(run_deal_updates, CronTrigger(hour=0, minute=1, timezone=TASHKENT_TZ))
    scheduler.add_job(send_debt_reminders, CronTrigger(hour=10, minute=0, timezone=TASHKENT_TZ))
    scheduler.add_job(send_deal_alerts, CronTrigger(hour=11, minute=0, timezone=TASHKENT_TZ))
    scheduler.add_job(watch_orders, CronTrigger(minute="*/5"))
    scheduler.start()
    logger.info("Do'kon Worker ishga tushdi (Trial, PRO auto-renew, Eslatmalar, CustomBot grace, nasiya eslatmalari, chegirma muddatlari va xabarlari, 21:00 hisobot)")
    try:
        while True:
            await asyncio.sleep(3600)
    except (KeyboardInterrupt, SystemExit):
        scheduler.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
