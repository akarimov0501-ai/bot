from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.base import utcnow
from app.models.core import Subscription, User, WalletTransaction
from app.models.erp import CompanyMember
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

    now = utcnow()
    pro_ends = _ensure_utc(sub.pro_ends_at)
    trial_ends = _ensure_utc(sub.trial_ends_at)

    if sub.plan == "pro" and pro_ends and pro_ends > now:
        return "pro", sub
    if sub.plan == "trial" and trial_ends and trial_ends > now:
        return "trial", sub
    return "free", sub


async def enforce_shop_product_limit(db: AsyncSession, shop_id: int) -> None:
    plan, _ = await get_effective_plan(db, "shop", shop_id)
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
                f"11-mahsulot va cheksiz katalog uchun hamyondan PRO tarifni ({settings.PRO_SHOP_MONTHLY_PRICE:,} so'm/oy) yoqing."
            ),
        )


async def enforce_erp_worker_limit(db: AsyncSession, company_id: int) -> None:
    plan, _ = await get_effective_plan(db, "erp", company_id)
    if plan in ("trial", "pro"):
        return

    count_res = await db.execute(
        select(func.count(CompanyMember.id)).where(
            CompanyMember.company_id == company_id,
            CompanyMember.is_active.is_(True),
        )
    )
    count = count_res.scalar_one()
    if count >= settings.ERP_FREE_WORKER_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Bepul tarifda maksimal {settings.ERP_FREE_WORKER_LIMIT} nafar faol ishchi qo'shish mumkin. "
                f"Ko'proq ishchi uchun PRO tarifni ({settings.PRO_ERP_MONTHLY_PRICE:,} so'm/oy) yoqing."
            ),
        )


async def upgrade_subscription_from_wallet(
    db: AsyncSession,
    user: User,
    module: str,
    target_id: int,
) -> Subscription:
    price = Decimal(
        settings.PRO_SHOP_MONTHLY_PRICE if module == "shop" else settings.PRO_ERP_MONTHLY_PRICE
    )
    if Decimal(user.balance) < price:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Hamyonda mablag' yetarli emas. Kerakli summa: {int(price):,} so'm, joriy balans: {int(user.balance):,} so'm.",
        )

    user.balance = Decimal(user.balance) - price
    tx = WalletTransaction(
        user_id=user.id,
        amount=-price,
        tx_type="subscription",
        description=f"{module.upper()} #{target_id} uchun 30 kunlik PRO tarif",
        reference_id=f"{module}:{target_id}",
    )
    db.add(tx)

    res = await db.execute(
        select(Subscription).where(
            Subscription.module == module,
            Subscription.target_id == target_id,
        )
    )
    sub = res.scalar_one_or_none()
    now = utcnow()
    if sub is None:
        sub = Subscription(
            owner_id=user.id,
            module=module,
            target_id=target_id,
            plan="pro",
            pro_ends_at=now + timedelta(days=30),
        )
        db.add(sub)
    else:
        base_dt = _ensure_utc(sub.pro_ends_at)
        start = base_dt if (base_dt and base_dt > now) else now
        sub.plan = "pro"
        sub.pro_ends_at = start + timedelta(days=30)

    await db.commit()
    await db.refresh(sub)
    return sub
