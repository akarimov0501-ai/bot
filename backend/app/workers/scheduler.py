import asyncio
import html
import logging
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional
from zoneinfo import ZoneInfo

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.redis import get_redis
from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, Subscription, User, WalletTransaction
from app.models.shop import Shop, ShopDebtEntry, ShopDebtor, ShopOrder
from app.services.debt_customers import get_ledger_owner
from app.services.debts import (
    calculate_debt_state,
    format_som,
    has_ledger_pro,
    load_ledger,
    today_tashkent,
    unpaid_debts,
)
from app.services.telegram_notice import send_tg_notice as _send_tg_notice

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
TASHKENT_TZ = ZoneInfo("Asia/Tashkent")
MAX_OVERDUE_LINES = 20

# Redis bo'lmagan muhit/testlar uchun takroriy xabar yubormaslik kesh to'plami
_memory_sent_reminders: set[str] = set()


def reset_memory_reminders() -> None:
    _memory_sent_reminders.clear()


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


async def _mark_reminder_once(key: str, ttl_seconds: int = 7 * 86400) -> bool:
    """True qaytaradi agar ushbu kalit hali yuborilmagan bo'lsa (va darhol belgilaydi)."""
    redis_client = await get_redis()
    if redis_client is not None:
        try:
            inserted = await redis_client.set(key, "1", ex=ttl_seconds, nx=True)
            return bool(inserted)
        except Exception as exc:
            logger.warning("Redis reminder dedup xatosi: %s", exc)
    if key in _memory_sent_reminders:
        return False
    _memory_sent_reminders.add(key)
    return True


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
                await _send_tg_notice(tg_id, text)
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
            if not await _mark_reminder_once(dedup_key):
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
            await _send_tg_notice(owner.telegram_id, text)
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
        await _send_tg_notice(tg_id, text)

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
        await _send_tg_notice(tg_id, text)

    return paused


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
            if not await _mark_reminder_once(dedup_key, ttl_seconds=2 * 86400):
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
                f"{await _debt_report_line(db, shop, day_start_utc)}"
            )
            notices.append((owner.telegram_id, text))

    for tg_id, text in notices:
        await _send_tg_notice(tg_id, text)
        sent_count += 1
    if sent_count:
        logger.info("%s ta do'kon egasiga 21:00 kunlik hisobot yuborildi", sent_count)
    return sent_count


async def _debt_report_line(db: AsyncSession, shop: Shop, day_start_utc: datetime) -> str:
    """Kechki hisobotdagi nasiya qatori. Daftar ishlatilmasa, bo'sh."""
    if await get_ledger_owner(db, shop) is None or not await has_ledger_pro(db, shop.id):
        return ""
    _, entries_by_debtor = await load_ledger(db, shop.id)
    entries = [e for items in entries_by_debtor.values() for e in items if e.cancelled_at is None]
    if not entries:
        return ""
    today_total = {"debt": Decimal("0.00"), "payment": Decimal("0.00")}
    for e in entries:
        if (_ensure_utc(e.created_at) or day_start_utc) >= day_start_utc:
            today_total[e.kind] += Decimal(e.amount)
    balance = calculate_debt_state(entries, today_tashkent()).balance
    return (
        f"\n📒 Nasiya: bugun berildi {format_som(today_total['debt'])}, "
        f"qaytdi {format_som(today_total['payment'])}, jami qarz <b>{format_som(balance)}</b>"
    )


async def send_debt_reminders() -> int:
    """Mijozga muddatdan bir kun oldin, sotuvchiga muddat o'tgach bir marta eslatadi."""
    today = today_tashkent()
    # Worker bir-ikki kun ishlamay qolsa ham, o'tkazib yuborilgan eslatmalar ketadi
    oldest, tomorrow = today - timedelta(days=3), today + timedelta(days=1)
    notices: list[tuple[int, str]] = []

    async with AsyncSessionLocal() as db:
        due_debtor_ids = (
            select(ShopDebtEntry.debtor_id)
            .where(
                ShopDebtEntry.kind == "debt",
                ShopDebtEntry.cancelled_at.is_(None),
                ShopDebtEntry.due_date.between(oldest, tomorrow),
            )
            .distinct()
        )
        debtors = (
            (await db.execute(select(ShopDebtor).where(ShopDebtor.id.in_(due_debtor_ids))))
            .scalars()
            .all()
        )
        entries_by_debtor: dict[int, list[ShopDebtEntry]] = defaultdict(list)
        entry_rows = await db.execute(
            select(ShopDebtEntry).where(ShopDebtEntry.debtor_id.in_(due_debtor_ids))
        )
        for entry in entry_rows.scalars().all():
            entries_by_debtor[entry.debtor_id].append(entry)
        debtors_by_shop: dict[int, list[ShopDebtor]] = defaultdict(list)
        for debtor in debtors:
            debtors_by_shop[debtor.shop_id].append(debtor)

        for shop_id, shop_debtors in debtors_by_shop.items():
            shop = await db.get(Shop, shop_id)
            owner = await get_ledger_owner(db, shop)
            if owner is None or not await has_ledger_pro(db, shop_id):
                continue

            overdue_lines: list[str] = []
            for debtor in shop_debtors:
                unpaid_by_due: dict[date, Decimal] = defaultdict(Decimal)
                for entry, unpaid in unpaid_debts(entries_by_debtor[debtor.id]):
                    if entry.due_date is not None and oldest <= entry.due_date <= tomorrow:
                        unpaid_by_due[entry.due_date] += unpaid
                customer = await db.get(User, debtor.customer_id) if debtor.customer_id else None
                for due, amount in sorted(unpaid_by_due.items()):
                    key = f"{debtor.id}:{due.isoformat()}"
                    if due < today:
                        if await _mark_reminder_once(f"debt_overdue:{key}", ttl_seconds=30 * 86400):
                            phone = f" · {debtor.phone}" if debtor.phone else ""
                            overdue_lines.append(
                                f"• <b>{html.escape(debtor.name)}</b> — {format_som(amount)} "
                                f"({due:%d.%m}){phone}"
                            )
                    elif customer is not None and await _mark_reminder_once(
                        f"debt_due:{key}", ttl_seconds=30 * 86400
                    ):
                        when = "bugun" if due == today else "ertaga"
                        notices.append(
                            (
                                customer.telegram_id,
                                f"⏰ <b>{html.escape(shop.name)}</b>: {when} ({due:%d.%m.%Y}) "
                                f"<b>{format_som(amount)}</b> nasiyani qaytarish muddati.",
                            )
                        )

            if overdue_lines:
                shown = overdue_lines[:MAX_OVERDUE_LINES]
                if len(overdue_lines) > len(shown):
                    shown.append(f"va yana {len(overdue_lines) - len(shown)} ta, hammasi daftarda")
                notices.append(
                    (
                        owner.telegram_id,
                        f"🔴 <b>Nasiya muddati o'tdi</b> — {html.escape(shop.name)}\n\n"
                        + "\n".join(shown),
                    )
                )

    for tg_id, text in notices:
        await _send_tg_notice(tg_id, text)
    if notices:
        logger.info("%s ta nasiya eslatmasi yuborildi", len(notices))
    return len(notices)


async def run_subscription_maintenance() -> None:
    await check_expired_trials()
    await process_expired_pro_subscriptions()
    await check_expiring_subscriptions()
    await enforce_custom_bot_grace_period()


async def main() -> None:
    scheduler = AsyncIOScheduler(timezone=TASHKENT_TZ)
    scheduler.add_job(run_subscription_maintenance, CronTrigger(minute=15))
    scheduler.add_job(send_daily_shop_reports, CronTrigger(hour=21, minute=0, timezone=TASHKENT_TZ))
    scheduler.add_job(send_debt_reminders, CronTrigger(hour=10, minute=0, timezone=TASHKENT_TZ))
    scheduler.start()
    logger.info("Do'kon Worker ishga tushdi (Trial, PRO auto-renew, Eslatmalar, CustomBot grace, 21:00 hisobot, nasiya eslatmalari)")
    try:
        while True:
            await asyncio.sleep(3600)
    except (KeyboardInterrupt, SystemExit):
        scheduler.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
