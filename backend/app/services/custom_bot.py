from typing import Any, Optional

import httpx
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import decrypt_token, derive_custom_webhook_secret, encrypt_token
from app.models.core import CustomBot, User
from app.models.shop import Shop
from app.services.notify import ALLOWED_UPDATES
from app.services.subscription import get_effective_plan


async def _ensure_target_access(
    db: AsyncSession,
    user: User,
    target_type: str,
    target_id: int,
) -> Optional[str]:
    """Egalikni va Trial/PRO tarifini tekshiradi. Shop slug qaytaradi."""
    if target_type != "shop":
        raise HTTPException(status_code=400, detail="Faqat do'kon uchun shaxsiy bot ulash mumkin")
    res = await db.execute(
        select(Shop).where(Shop.id == target_id, Shop.owner_id == user.id)
    )
    shop = res.scalar_one_or_none()
    if shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")
    plan, _ = await get_effective_plan(db, "shop", target_id)
    slug = shop.slug

    if plan == "unpaid":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Do'konning {settings.SHOP_TRIAL_DAYS} kunlik sinov muddati tugagan. "
                f"Avval {settings.SHOP_JOIN_FEE:,} so'mlik bir martalik Qo'shilish to'lovini amalga oshiring."
            ),
        )

    active_count = (
        await db.execute(
            select(func.count(CustomBot.id)).where(
                CustomBot.target_type == target_type,
                CustomBot.target_id == target_id,
                CustomBot.is_active.is_(True),
            )
        )
    ).scalar_one()

    limit = settings.FREE_CUSTOM_BOT_LIMIT if plan == "free" else settings.PRO_CUSTOM_BOT_LIMIT
    if active_count >= limit:
        if plan == "free":
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=(
                    f"Bepul qo'shilishda {settings.FREE_CUSTOM_BOT_LIMIT} ta shaxsiy sub-bot abadiy bepul. "
                    f"Qo'shimcha botlar uchun Do'kon ochish to'lovini ({settings.PRO_SHOP_MONTHLY_PRICE:,} so'm/oy) yoqing."
                ),
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Bir do'kon uchun maksimal {settings.PRO_CUSTOM_BOT_LIMIT} ta sub-bot ulash mumkin",
        )
    return slug


def custom_webhook_config(tg_bot_id: int) -> dict[str, Any]:
    config: dict[str, Any] = {
        "url": f"{settings.WEBHOOK_BASE_URL.rstrip('/')}/webhook/custom/{tg_bot_id}",
        "allowed_updates": ALLOWED_UPDATES,
        "drop_pending_updates": False,
    }
    secret_token = derive_custom_webhook_secret(tg_bot_id)
    if secret_token:
        config["secret_token"] = secret_token
    return config


async def register_custom_bot_service(
    db: AsyncSession,
    user: User,
    token: str,
    target_type: str,
    target_id: int,
    http_client: Optional[httpx.AsyncClient] = None,
) -> CustomBot:
    slug = await _ensure_target_access(db, user, target_type, target_id)

    clean_token = token.strip()
    if ":" not in clean_token or len(clean_token) < 20:
        raise HTTPException(status_code=400, detail="Bot token formati noto'g'ri")

    base_url = settings.WEBHOOK_BASE_URL.rstrip("/")
    if not base_url.startswith("https://"):
        raise HTTPException(
            status_code=400,
            detail="Serverda WEBHOOK_BASE_URL https:// bilan sozlanmagan",
        )

    owns_client = http_client is None
    client = http_client or httpx.AsyncClient(timeout=12.0)
    try:
        try:
            me_resp = await client.get(f"https://api.telegram.org/bot{clean_token}/getMe")
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=502,
                detail="Telegram serveri bilan bog'lanib bo'lmadi, qayta urinib ko'ring",
            ) from exc

        me_data = me_resp.json() if me_resp.headers.get("content-type", "").startswith("application/json") else {}
        if me_resp.status_code != 200 or not me_data.get("ok"):
            raise HTTPException(status_code=400, detail="Telegram bot tokeni yaroqsiz")

        bot_info = me_data["result"]
        tg_bot_id = int(bot_info["id"])
        tg_bot_username = str(bot_info.get("username") or f"bot_{tg_bot_id}")

        try:
            wh_resp = await client.post(
                f"https://api.telegram.org/bot{clean_token}/setWebhook",
                json=custom_webhook_config(tg_bot_id),
            )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=502,
                detail="Webhook o'rnatishda Telegram bilan aloqa uzildi",
            ) from exc

        wh_data = wh_resp.json() if wh_resp.headers.get("content-type", "").startswith("application/json") else {}
        if wh_resp.status_code != 200 or not wh_data.get("ok"):
            desc = wh_data.get("description") or "Webhook o'rnatib bo'lmadi"
            raise HTTPException(status_code=400, detail=f"Telegram webhook xatosi: {desc}")

        # Sub-bot menyu tugmasini to'g'ridan-to'g'ri do'kon vitrinasiga ulaymiz
        menu_url = f"{base_url}/shop/{slug}"
        try:
            await client.post(
                f"https://api.telegram.org/bot{clean_token}/setChatMenuButton",
                json={
                    "menu_button": {
                        "type": "web_app",
                        "text": "🛍 Do'konni ochish",
                        "web_app": {"url": menu_url},
                    }
                },
            )
        except httpx.HTTPError:
            pass
    finally:
        if owns_client:
            await client.aclose()

    existing_res = await db.execute(select(CustomBot).where(CustomBot.bot_id == tg_bot_id))
    custom_bot = existing_res.scalar_one_or_none()
    encrypted = encrypt_token(clean_token)
    if custom_bot is not None:
        if custom_bot.owner_id != user.id:
            raise HTTPException(status_code=409, detail="Bu bot boshqa hisobga ulangan")
        custom_bot.encrypted_token = encrypted
        custom_bot.bot_username = tg_bot_username
        custom_bot.target_type = target_type
        custom_bot.target_id = target_id
        custom_bot.is_active = True
    else:
        custom_bot = CustomBot(
            owner_id=user.id,
            bot_id=tg_bot_id,
            bot_username=tg_bot_username,
            encrypted_token=encrypted,
            target_type=target_type,
            target_id=target_id,
        )
        db.add(custom_bot)

    await db.commit()
    await db.refresh(custom_bot)
    return custom_bot


async def disconnect_custom_bot_service(
    db: AsyncSession,
    user: User,
    custom_bot_id: int,
    http_client: Optional[httpx.AsyncClient] = None,
) -> None:
    res = await db.execute(
        select(CustomBot).where(
            CustomBot.id == custom_bot_id,
            CustomBot.owner_id == user.id,
        )
    )
    custom_bot = res.scalar_one_or_none()
    if custom_bot is None:
        raise HTTPException(status_code=404, detail="Ulangan bot topilmadi")

    try:
        plain_token = decrypt_token(custom_bot.encrypted_token)
    except ValueError:
        plain_token = ""

    if plain_token:
        owns_client = http_client is None
        client = http_client or httpx.AsyncClient(timeout=8.0)
        try:
            await client.post(f"https://api.telegram.org/bot{plain_token}/deleteWebhook")
        except httpx.HTTPError:
            pass
        finally:
            if owns_client:
                await client.aclose()

    await db.delete(custom_bot)
    await db.commit()
