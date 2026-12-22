from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import get_buyer_user, get_current_user
from app.core.uz_geo import normalize_district, normalize_region
from app.db.session import get_db
from app.models.core import CustomBot, User, WalletTransaction
from app.models.shop import Shop
from app.schemas.core import (
    ContactSaveIn,
    CustomBotCreateIn,
    CustomBotOut,
    SubscriptionOut,
    UserOut,
    WalletTopupIn,
    WalletTxOut,
)
from app.services.custom_bot import disconnect_custom_bot_service, register_custom_bot_service
from app.services.subscription import upgrade_subscription_from_wallet

router = APIRouter(tags=["Core & Auth"])


@router.get("/me", response_model=UserOut)
async def get_me(user: User = Depends(get_buyer_user)) -> User:
    return user


@router.post("/auth/contact", response_model=UserOut)
async def save_contact(
    payload: ContactSaveIn,
    user: User = Depends(get_buyer_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    user.phone = payload.phone.strip()
    if payload.full_name:
        user.full_name = payload.full_name.strip()
    if payload.region is not None:
        user.region = normalize_region(payload.region)
    if payload.district is not None:
        user.district = normalize_district(user.region or "", payload.district)
    await db.commit()
    await db.refresh(user)
    return user


@router.get("/wallet")
async def get_wallet(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    res = await db.execute(
        select(WalletTransaction)
        .where(WalletTransaction.user_id == user.id)
        .order_by(WalletTransaction.created_at.desc())
        .limit(50)
    )
    txs = [WalletTxOut.model_validate(tx) for tx in res.scalars().all()]
    return {"balance": user.balance, "transactions": txs}


@router.post("/wallet/topup", response_model=UserOut)
async def topup_wallet(
    payload: WalletTopupIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    if settings.ENV == "production" and user.telegram_id not in settings.admin_telegram_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Productionda balansni faqat administrator yoki to'lov tizimi orqali to'ldirish mumkin",
        )
    user.balance = Decimal(user.balance) + payload.amount
    tx = WalletTransaction(
        user_id=user.id,
        amount=payload.amount,
        tx_type="topup",
        description=payload.description,
    )
    db.add(tx)
    await db.commit()
    await db.refresh(user)
    return user


@router.post("/subscriptions/{module}/{target_id}/upgrade", response_model=SubscriptionOut)
async def upgrade_to_pro(
    module: str,
    target_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if module != "shop":
        raise HTTPException(status_code=400, detail="Modul 'shop' bo'lishi kerak")

    res = await db.execute(select(Shop).where(Shop.id == target_id, Shop.owner_id == user.id))
    if res.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Ob'ekt topilmadi yoki siz egasi emassiz")

    return await upgrade_subscription_from_wallet(db, user, module, target_id)


@router.get("/custom-bots", response_model=list[CustomBotOut])
async def list_custom_bots(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(CustomBot).where(CustomBot.owner_id == user.id))
    return list(res.scalars().all())


@router.post("/custom-bots", response_model=CustomBotOut, status_code=status.HTTP_201_CREATED)
async def register_custom_bot(
    payload: CustomBotCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await register_custom_bot_service(
        db=db,
        user=user,
        token=payload.token,
        target_type=payload.target_type,
        target_id=payload.target_id,
    )


@router.delete("/custom-bots/{custom_bot_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_custom_bot(
    custom_bot_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await disconnect_custom_bot_service(db=db, user=user, custom_bot_id=custom_bot_id)
