import hmac
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.bot.main_bot import feed_update
from app.core.config import settings
from app.core.security import decrypt_token, derive_custom_webhook_secret
from app.db.session import get_db
from app.models.core import CustomBot

router = APIRouter(prefix="/webhook", tags=["Telegram Webhooks"])


@router.post("/main")
async def main_bot_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: Optional[str] = Header(default=None),
) -> dict[str, bool]:
    if (
        settings.WEBHOOK_SECRET
        and settings.ENV == "production"
        and (
            not x_telegram_bot_api_secret_token
            or not hmac.compare_digest(x_telegram_bot_api_secret_token, settings.WEBHOOK_SECRET)
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Webhook secret token yaroqsiz",
        )

    payload = await request.json()
    await feed_update(settings.BOT_TOKEN, payload)
    return {"ok": True}


@router.post("/custom/{bot_id}")
async def custom_bot_webhook(
    bot_id: int,
    request: Request,
    x_telegram_bot_api_secret_token: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    expected_secret = derive_custom_webhook_secret(bot_id)
    if (
        expected_secret
        and settings.ENV == "production"
        and (
            not x_telegram_bot_api_secret_token
            or not hmac.compare_digest(x_telegram_bot_api_secret_token, expected_secret)
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Custom bot webhook secret token yaroqsiz",
        )

    res = await db.execute(
        select(CustomBot).where(
            CustomBot.bot_id == bot_id,
            CustomBot.is_active.is_(True),
        )
    )
    custom_bot = res.scalar_one_or_none()
    if custom_bot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Custom bot topilmadi yoki faol emas",
        )

    try:
        plain_token = decrypt_token(custom_bot.encrypted_token)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Bot tokenini ochib bo'lmadi",
        ) from exc

    payload = await request.json()
    await feed_update(plain_token, payload, custom_bot=custom_bot)
    return {"ok": True}
