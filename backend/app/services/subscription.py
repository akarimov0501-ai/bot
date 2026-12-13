from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.base import utcnow
from app.models.core import CustomBot, Subscription, User, WalletTransaction
from app.models.shop import ShopProduct


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


async def create_initial_trial(
    db: AsyncSession,
    owner_id: int,
    module: str,
    target_id: int,
) -> Subscription:
    days = settings.SHOP_TRIAL_DAYS if module == "shop" else settings.ERP_TRIAL_DAYS
    sub = Subscription(
        owner_id=owner_id,
        module=module,
        target_id=target_id,
        plan="trial",
        trial_ends_at=utcnow() + timedelta(days=days),
        auto_renew=True,
    )
    db.add(sub)
    await db.flush()
    return sub


def _resolve_plan_from_sub(sub: Optional[Subscription], now: datetime) -> str:
    if sub is None:
        return "free"
    pro_ends = _ensure_utc(sub.pro_ends_at)
    trial_ends = _ensure_utc(sub.trial_ends_at)
    if sub.plan == "pro" and pro_ends and pro_ends > now:
        return "pro"
    if sub.plan == "trial" and trial_ends and trial_ends > now:
        return "trial"
    if sub.joined_at is not None or sub.pro_ends_at is not None:
        return "free"
    return "unpaid"


async def get_effective_plan(
    db: AsyncSession, module: str, target_id: int
) -> tuple[str, Optional[Subscription]]:
    res = await db.execute(
        select(Subscription).where(
            Subscription.module == module,
            Subscription.target_id == target_id,
        )
    )
    sub = res.scalar_one_or_none()
    if sub is None:
        return "free", None
    return _resolve_plan_from_sub(sub, utcnow()), sub


async def filter_active_shop_ids(db: AsyncSession, shop_ids: list[int]) -> set[int]:
    """'unpaid' bo'lmagan (katalogda ko'rsatish mumkin bo'lgan) do'kon ID larini bitta so'rovda qaytaradi."""
    if not shop_ids:
        return set()
    now = utcnow()
    res = await db.execute(
        select(Subscription).where(
            Subscription.module == "shop",
            Subscription.target_id.in_(shop_ids),
        )
    )
    subs_by_shop = {sub.target_id: sub for sub in res.scalars().all()}
    return {
        sid
        for sid in shop_ids
        if _resolve_plan_from_sub(subs_by_shop.get(sid), now) != "unpaid"
    }


async def enforce_shop_active_or_joined(db: AsyncSession, shop_id: int) -> str:
    plan, _ = await get_effective_plan(db, "shop", shop_id)
    if plan == "unpaid":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Do'konning {settings.SHOP_TRIAL_DAYS} kunlik sinov muddati tugagan. "
                f"Do'kon abadiy bepul ishlashi uchun {settings.SHOP_JOIN_FEE:,} so'mlik bir martalik Qo'shilish to'lovini amalga oshiring."
            ),
        )
    return plan


async def enforce_shop_product_limit(db: AsyncSession, shop_id: int) -> None:
    plan = await enforce_shop_active_or_joined(db, shop_id)
    if plan in ("trial", "pro"):
        return

    count_res = await db.execute(
        select(func.count(ShopProduct.id)).where(ShopProduct.shop_id == shop_id)
    )
    count = count_res.scalar_one()
    if count >= settings.SHOP_FREE_PRODUCT_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Bepul tarifda maksimal {settings.SHOP_FREE_PRODUCT_LIMIT} ta mahsulot qo'shish mumkin. "
                f"11-mahsulot va cheksiz katalog uchun PRO tarifni ({settings.PRO_SHOP_MONTHLY_PRICE:,} so'm/oy) yoqing."
            ),
        )


async def get_shop_upgrade_price(db: AsyncSession, shop_id: int) -> tuple[int, bool]:
    """(summa, is_join_fee) qaytaradi: birinchi marta Qo'shilish to'lovi (15 000), keyin PRO (40 000/oy)."""
    res = await db.execute(
        select(Subscription.joined_at, Subscription.pro_ends_at).where(
            Subscription.module == "shop",
            Subscription.target_id == shop_id,
        )
    )
    row = res.one_or_none()
    if row is None or (row[0] is None and row[1] is None):
        return settings.SHOP_JOIN_FEE, True
    return settings.PRO_SHOP_MONTHLY_PRICE, False


async def upgrade_subscription_from_wallet(
    db: AsyncSession,
    user: User,
    module: str,
    target_id: int,
) -> Subscription:
    res = await db.execute(
        select(Subscription).where(
            Subscription.module == module,
            Subscription.target_id == target_id,
        )
    )
    sub = res.scalar_one_or_none()
    is_join_fee = module == "shop" and (sub is None or (sub.joined_at is None and sub.pro_ends_at is None))
    if module == "shop":
        price = Decimal(settings.SHOP_JOIN_FEE if is_join_fee else settings.PRO_SHOP_MONTHLY_PRICE)
    else:
        price = Decimal(settings.PRO_ERP_MONTHLY_PRICE)

    if Decimal(user.balance) < price:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Hamyonda mablag' yetarli emas. Kerakli summa: {int(price):,} so'm, joriy balans: {int(user.balance):,} so'm.",
        )

    user.balance = Decimal(user.balance) - price
    tx_desc = (
        f"SHOP #{target_id} uchun bir martalik Qo'shilish to'lovi (Abadiy Bepul tarif)"
        if is_join_fee
        else f"{module.upper()} #{target_id} uchun 30 kunlik PRO tarif"
    )
    tx = WalletTransaction(
        user_id=user.id,
        amount=-price,
        tx_type="subscription",
        description=tx_desc,
        reference_id=f"{module}:{target_id}",
    )
    db.add(tx)

    now = utcnow()
    if sub is None:
        sub = Subscription(
            owner_id=user.id,
            module=module,
            target_id=target_id,
            plan="free" if is_join_fee else "pro",
            joined_at=now,
            pro_ends_at=None if is_join_fee else now + timedelta(days=30),
        )
        db.add(sub)
    elif is_join_fee:
        sub.joined_at = now
        sub.plan = "free"
    else:
        base_dt = _ensure_utc(sub.pro_ends_at)
        start = base_dt if (base_dt and base_dt > now) else now
        if sub.joined_at is None:
            sub.joined_at = now
        sub.plan = "pro"
        sub.pro_ends_at = start + timedelta(days=30)

    # Agar avval pauza qilingan shaxsiy sub-botlar bo'lsa, qayta faollashtiramiz
    paused_bots_res = await db.execute(
        select(CustomBot).where(
            CustomBot.target_type == module,
            CustomBot.target_id == target_id,
            CustomBot.is_active.is_(False),
        )
    )
    for cb in paused_bots_res.scalars().all():
        cb.is_active = True

    await db.commit()
    await db.refresh(sub)
    return sub
