import logging
from datetime import datetime
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.features import FEATURES, FeatureMode
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.core import CustomBot, Subscription, User, WalletTransaction
from app.models.shop import Shop, ShopOrder, ShopProduct
from app.services.features import get_feature_modes, set_feature_mode
from app.services.subscription import get_effective_plan

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin", tags=["Super-Admin Paneli"])


async def require_super_admin(user: User = Depends(get_current_user)) -> User:
    if user.telegram_id not in settings.admin_telegram_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Faqat platforma super-admini ushbu bo'limga kira oladi",
        )
    return user


class AdminStatsOut(BaseModel):
    total_users: int
    total_shops: int
    public_shops: int
    active_pro_shops: int
    active_trial_shops: int
    total_orders: int
    total_gmv: Decimal
    active_custom_bots: int


class AdminShopRowOut(BaseModel):
    id: int
    slug: str
    name: str
    is_public: bool
    region: str
    district: str
    category_type: str
    owner_id: int
    owner_telegram_id: int
    owner_name: str
    effective_plan: str
    products_count: int
    orders_count: int
    created_at: datetime


class AdminShopVisibilityIn(BaseModel):
    is_public: bool
    reason: Optional[str] = Field(default=None, max_length=255)


class AdminWalletTopupIn(BaseModel):
    telegram_id: int = Field(gt=0)
    amount: Decimal = Field(gt=0, le=Decimal("100000000"))
    reason: str = Field(min_length=3, max_length=255)


class AdminAuditTxOut(BaseModel):
    id: int
    user_id: int
    telegram_id: int
    user_name: str
    amount: Decimal
    tx_type: str
    description: str
    reference_id: Optional[str] = None
    created_at: datetime


class AdminFeatureOut(BaseModel):
    key: str
    name: str
    description: str
    mode: FeatureMode


class AdminFeatureModeIn(BaseModel):
    mode: FeatureMode


@router.get("/stats", response_model=AdminStatsOut)
async def admin_platform_stats(
    _: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    total_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    total_shops = (await db.execute(select(func.count(Shop.id)))).scalar_one()
    public_shops = (
        await db.execute(select(func.count(Shop.id)).where(Shop.is_public.is_(True)))
    ).scalar_one()
    total_orders = (await db.execute(select(func.count(ShopOrder.id)))).scalar_one()
    total_gmv = (
        await db.execute(
            select(func.coalesce(func.sum(ShopOrder.total_amount), 0)).where(
                ShopOrder.status != "cancelled"
            )
        )
    ).scalar_one()
    active_custom_bots = (
        await db.execute(select(func.count(CustomBot.id)).where(CustomBot.is_active.is_(True)))
    ).scalar_one()

    shop_ids = list((await db.execute(select(Shop.id))).scalars().all())
    active_pro = 0
    active_trial = 0
    for sid in shop_ids:
        plan, _ = await get_effective_plan(db, "shop", sid)
        if plan == "pro":
            active_pro += 1
        elif plan == "trial":
            active_trial += 1

    return AdminStatsOut(
        total_users=int(total_users),
        total_shops=int(total_shops),
        public_shops=int(public_shops),
        active_pro_shops=active_pro,
        active_trial_shops=active_trial,
        total_orders=int(total_orders),
        total_gmv=Decimal(total_gmv),
        active_custom_bots=int(active_custom_bots),
    )


@router.get("/shops", response_model=list[AdminShopRowOut])
async def admin_list_shops(
    q: Optional[str] = Query(default=None),
    is_public: Optional[bool] = Query(default=None),
    _: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Shop, User).join(User, User.id == Shop.owner_id)
    if is_public is not None:
        stmt = stmt.where(Shop.is_public.is_(is_public))
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Shop.name.ilike(pat),
                Shop.slug.ilike(pat),
                User.full_name.ilike(pat),
            )
        )
    stmt = stmt.order_by(Shop.created_at.desc()).limit(200)
    rows = (await db.execute(stmt)).all()

    out: list[AdminShopRowOut] = []
    for shop, owner in rows:
        plan, _ = await get_effective_plan(db, "shop", shop.id)
        prods_cnt = (
            await db.execute(select(func.count(ShopProduct.id)).where(ShopProduct.shop_id == shop.id))
        ).scalar_one()
        orders_cnt = (
            await db.execute(select(func.count(ShopOrder.id)).where(ShopOrder.shop_id == shop.id))
        ).scalar_one()
        out.append(
            AdminShopRowOut(
                id=shop.id,
                slug=shop.slug,
                name=shop.name,
                is_public=shop.is_public,
                region=shop.region,
                district=shop.district,
                category_type=shop.category_type,
                owner_id=owner.id,
                owner_telegram_id=owner.telegram_id,
                owner_name=owner.full_name,
                effective_plan=plan,
                products_count=int(prods_cnt),
                orders_count=int(orders_cnt),
                created_at=shop.created_at,
            )
        )
    return out


@router.patch("/shops/{shop_id}/visibility", response_model=AdminShopRowOut)
async def admin_set_shop_visibility(
    shop_id: int,
    payload: AdminShopVisibilityIn,
    admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    row = (
        await db.execute(
            select(Shop, User).join(User, User.id == Shop.owner_id).where(Shop.id == shop_id)
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")
    shop, owner = row
    shop.is_public = payload.is_public
    await db.commit()
    await db.refresh(shop)

    logger.info(
        "ADMIN_AUDIT visibility shop_id=%s slug=%s is_public=%s by_tg=%s reason=%s",
        shop.id,
        shop.slug,
        shop.is_public,
        admin.telegram_id,
        payload.reason or "-",
    )

    plan, _ = await get_effective_plan(db, "shop", shop.id)
    prods_cnt = (
        await db.execute(select(func.count(ShopProduct.id)).where(ShopProduct.shop_id == shop.id))
    ).scalar_one()
    orders_cnt = (
        await db.execute(select(func.count(ShopOrder.id)).where(ShopOrder.shop_id == shop.id))
    ).scalar_one()
    return AdminShopRowOut(
        id=shop.id,
        slug=shop.slug,
        name=shop.name,
        is_public=shop.is_public,
        region=shop.region,
        district=shop.district,
        category_type=shop.category_type,
        owner_id=owner.id,
        owner_telegram_id=owner.telegram_id,
        owner_name=owner.full_name,
        effective_plan=plan,
        products_count=int(prods_cnt),
        orders_count=int(orders_cnt),
        created_at=shop.created_at,
    )


@router.post("/wallet/topup", response_model=AdminAuditTxOut)
async def admin_manual_topup(
    payload: AdminWalletTopupIn,
    admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    target_res = await db.execute(
        select(User)
        .where(User.telegram_id == payload.telegram_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    target = target_res.scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=404, detail="Foydalanuvchi topilmadi")

    target.balance = Decimal(target.balance) + payload.amount
    tx = WalletTransaction(
        user_id=target.id,
        amount=payload.amount,
        tx_type="admin_topup",
        description=f"Admin ({admin.telegram_id}): {payload.reason.strip()}",
        reference_id=f"admin:{admin.telegram_id}",
    )
    db.add(tx)
    await db.commit()
    await db.refresh(tx)

    logger.info(
        "ADMIN_AUDIT wallet_topup target_tg=%s amount=%s by_tg=%s reason=%s",
        target.telegram_id,
        payload.amount,
        admin.telegram_id,
        payload.reason.strip(),
    )

    return AdminAuditTxOut(
        id=tx.id,
        user_id=target.id,
        telegram_id=target.telegram_id,
        user_name=target.full_name,
        amount=tx.amount,
        tx_type=tx.tx_type,
        description=tx.description,
        reference_id=tx.reference_id,
        created_at=tx.created_at,
    )


@router.get("/audit-logs", response_model=list[AdminAuditTxOut])
async def admin_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    _: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(WalletTransaction, User)
            .join(User, User.id == WalletTransaction.user_id)
            .order_by(WalletTransaction.created_at.desc())
            .limit(limit)
        )
    ).all()
    return [
        AdminAuditTxOut(
            id=tx.id,
            user_id=u.id,
            telegram_id=u.telegram_id,
            user_name=u.full_name,
            amount=tx.amount,
            tx_type=tx.tx_type,
            description=tx.description,
            reference_id=tx.reference_id,
            created_at=tx.created_at,
        )
        for tx, u in rows
    ]


@router.get("/features", response_model=list[AdminFeatureOut])
async def admin_list_features(
    _: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    modes = await get_feature_modes(db)
    return [
        AdminFeatureOut(key=f.key, name=f.name, description=f.description, mode=modes[f.key])
        for f in FEATURES.values()
    ]


@router.put("/features/{key}", response_model=AdminFeatureOut)
async def admin_set_feature_mode(
    key: str,
    payload: AdminFeatureModeIn,
    admin: User = Depends(require_super_admin),
    db: AsyncSession = Depends(get_db),
):
    feature = FEATURES.get(key)
    if feature is None:
        raise HTTPException(status_code=404, detail="Funksiya topilmadi")
    await set_feature_mode(db, key, payload.mode, admin.telegram_id)
    logger.info("ADMIN_AUDIT feature key=%s mode=%s by_tg=%s", key, payload.mode, admin.telegram_id)
    return AdminFeatureOut(
        key=feature.key, name=feature.name, description=feature.description, mode=payload.mode
    )
