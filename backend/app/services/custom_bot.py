from typing import Optional

import httpx
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import decrypt_token, encrypt_token
from app.models.core import CustomBot, User
from app.models.erp import Company
from app.models.shop import Shop
from app.services.subscription import get_effective_plan


async def _ensure_target_access(
    db: AsyncSession,
    user: User,
    target_type: str,
    target_id: int,
) -> Optional[str]:
    """Egalikni va Trial/PRO tarifini tekshiradi. Shop bo'lsa slug qaytaradi."""
    if target_type == "shop":
        res = await db.execute(
            select(Shop).where(Shop.id == target_id, Shop.owner_id == user.id)
        )
        shop = res.scalar_one_or_none()
        if shop is None:
            raise HTTPException(status_code=404, detail="Do'kon topilmadi")
        plan, _ = await get_effective_plan(db, "shop", target_id)
        slug = shop.slug
    else:
        res = await db.execute(
            select(Company).where(Company.id == target_id, Company.owner_id == user.id)
        )
        if res.scalar_one_or_none() is None:
            raise HTTPException(status_code=404, detail="Korxona topilmadi")
        plan, _ = await get_effective_plan(db, "erp", target_id)
        slug = None

    if plan == "free":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Shaxsiy sub-bot ulash uchun Trial yoki PRO tarif faol bo'lishi kerak",
        )
    return slug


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

        webhook_url = f"{base_url}/webhook/custom/{tg_bot_id}"
        try:
            wh_resp = await client.post(
                f"https://api.telegram.org/bot{clean_token}/setWebhook",
                json={
                    "url": webhook_url,
                    "allowed_updates": ["message", "callback_query"],
                    "drop_pending_updates": False,
                },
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

        # Sub-bot menyu tugmasini to'g'ridan-to'g'ri do'kon yoki ERP vitrinasiga ulaymiz
        menu_url = f"{base_url}/shop/{slug}" if target_type == "shop" and slug else f"{base_url}/erp?company_id={target_id}"
        try:
            await client.post(
                f"https://api.telegram.org/bot{clean_token}/setChatMenuButton",
                json={
                    "menu_button": {
                        "type": "web_app",
                        "text": "🛍 Do'konni ochish" if target_type == "shop" else "🏭 Sex ERP",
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
