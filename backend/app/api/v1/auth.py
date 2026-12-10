from decimal import Decimal

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import encrypt_token, get_current_user
from app.db.session import get_db
from app.models.core import CustomBot, User, WalletTransaction
from app.models.erp import Company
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
from app.services.subscription import get_effective_plan, upgrade_subscription_from_wallet

router = APIRouter(tags=["Core & Auth"])


@router.get("/me", response_model=UserOut)
async def get_me(user: User = Depends(get_current_user)) -> User:
    return user


@router.post("/auth/contact", response_model=UserOut)
async def save_contact(
    payload: ContactSaveIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    user.phone = payload.phone.strip()
    if payload.full_name:
        user.full_name = payload.full_name.strip()
    if payload.region is not None:
        user.region = payload.region.strip()
    if payload.district is not None:
        user.district = payload.district.strip()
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
    if module not in ("shop", "erp"):
        raise HTTPException(status_code=400, detail="Modul 'shop' yoki 'erp' bo'lishi kerak")

    if module == "shop":
        res = await db.execute(select(Shop).where(Shop.id == target_id, Shop.owner_id == user.id))
    else:
        res = await db.execute(select(Company).where(Company.id == target_id, Company.owner_id == user.id))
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
    # Egalik va PRO/Trial tarifini tekshirish
    if payload.target_type == "shop":
        res = await db.execute(
            select(Shop).where(Shop.id == payload.target_id, Shop.owner_id == user.id)
        )
        if res.scalar_one_or_none() is None:
            raise HTTPException(status_code=404, detail="Do'kon topilmadi")
        plan, _ = await get_effective_plan(db, "shop", payload.target_id)
    else:
        res = await db.execute(
            select(Company).where(Company.id == payload.target_id, Company.owner_id == user.id)
        )
        if res.scalar_one_or_none() is None:
            raise HTTPException(status_code=404, detail="Korxona topilmadi")
        plan, _ = await get_effective_plan(db, "erp", payload.target_id)

    if plan == "free":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Shaxsiy sub-bot ulash uchun Trial yoki PRO tarif faol bo'lishi kerak",
        )

    # Telegram getMe orqali tokenni tekshirish va setWebhook chaqirish
    token = payload.token.strip()
    if ":" not in token:
        raise HTTPException(status_code=400, detail="Bot token formati noto'g'ri")

    async with httpx.AsyncClient(timeout=10.0) as client:
        me_resp = await client.get(f"https://api.telegram.org/bot{token}/getMe")
        if me_resp.status_code != 200 or not me_resp.json().get("ok"):
            raise HTTPException(status_code=400, detail="Telegram bot tokeni yaroqsiz")
        bot_info = me_resp.json()["result"]
        tg_bot_id = int(bot_info["id"])
        tg_bot_username = str(bot_info.get("username") or f"bot_{tg_bot_id}")

        webhook_url = f"{settings.WEBHOOK_BASE_URL.rstrip('/')}/webhook/custom/{tg_bot_id}"
        await client.post(
            f"https://api.telegram.org/bot{token}/setWebhook",
            json={"url": webhook_url, "drop_pending_updates": False},
        )

    existing_res = await db.execute(select(CustomBot).where(CustomBot.bot_id == tg_bot_id))
    custom_bot = existing_res.scalar_one_or_none()
    encrypted = encrypt_token(token)
    if custom_bot is not None:
        if custom_bot.owner_id != user.id:
            raise HTTPException(status_code=409, detail="Bu bot boshqa hisobga ulangan")
        custom_bot.encrypted_token = encrypted
        custom_bot.bot_username = tg_bot_username
        custom_bot.target_type = payload.target_type
        custom_bot.target_id = payload.target_id
        custom_bot.is_active = True
    else:
        custom_bot = CustomBot(
            owner_id=user.id,
            bot_id=tg_bot_id,
            bot_username=tg_bot_username,
            encrypted_token=encrypted,
            target_type=payload.target_type,
            target_id=payload.target_id,
        )
        db.add(custom_bot)

    await db.commit()
    await db.refresh(custom_bot)
    return custom_bot
