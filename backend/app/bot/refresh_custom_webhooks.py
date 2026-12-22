"""Ulangan shaxsiy botlarning webhook'ini qayta o'rnatadi.

allowed_updates bot ulangan paytda Telegram'ga yoziladi. Ro'yxatga yangi tur qo'shilganda (masalan
my_chat_member) avval ulangan botlar uni o'zidan-o'zi olmaydi. Qayta ishga tushirish xavfsiz.
"""
import asyncio
import logging

from aiogram import Bot
from sqlalchemy import select

from app.core.config import settings
from app.core.security import decrypt_token
from app.db.session import AsyncSessionLocal, engine
from app.models.core import CustomBot
from app.services.custom_bot import custom_webhook_config

logger = logging.getLogger(__name__)


async def refresh_custom_webhooks() -> tuple[int, int]:
    """(yangilandi, xato) sonini qaytaradi."""
    if not settings.WEBHOOK_BASE_URL.startswith("https://"):
        logger.warning("WEBHOOK_BASE_URL https:// emas, shaxsiy botlar yangilanmadi")
        return 0, 0
    async with AsyncSessionLocal() as db:
        res = await db.execute(select(CustomBot).where(CustomBot.is_active.is_(True)))
        bots = list(res.scalars().all())

    updated = failed = 0
    for custom_bot in bots:
        try:
            bot = Bot(token=decrypt_token(custom_bot.encrypted_token))
            try:
                await bot.set_webhook(**custom_webhook_config(custom_bot.bot_id), request_timeout=15)
            finally:
                await bot.session.close()
            updated += 1
        except Exception as exc:
            failed += 1
            logger.warning("@%s webhook'i yangilanmadi: %s", custom_bot.bot_username, exc)
    logger.info("Shaxsiy botlar webhook'i: %s ta yangilandi, %s ta xato", updated, failed)
    return updated, failed


async def main() -> None:
    try:
        await refresh_custom_webhooks()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
