"""Asosiy bot nomidan xabar yuborish."""

import logging
from typing import Optional

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import BufferedInputFile, InlineKeyboardMarkup

from app.core.config import settings

logger = logging.getLogger(__name__)


def create_main_bot() -> Optional[Bot]:
    token = settings.BOT_TOKEN
    if not token or "DEV_BOT_TOKEN" in token or "REPLACE_WITH_REAL" in token:
        return None
    return Bot(token=token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))


async def send_main_bot_message(
    telegram_id: int, text: str, reply_markup: Optional[InlineKeyboardMarkup] = None
) -> bool:
    bot = create_main_bot()
    if bot is None:
        return False
    try:
        await bot.send_message(chat_id=telegram_id, text=text, reply_markup=reply_markup)
        return True
    except Exception as exc:
        logger.warning("Telegram bildirishnoma yuborishda xatolik (tg=%s): %s", telegram_id, exc)
        return False
    finally:
        await bot.session.close()


async def send_main_bot_document(
    telegram_id: int, content: bytes, filename: str, caption: str
) -> bool:
    bot = create_main_bot()
    if bot is None:
        return False
    try:
        await bot.send_document(
            chat_id=telegram_id,
            document=BufferedInputFile(content, filename=filename),
            caption=caption,
        )
        return True
    except Exception as exc:
        logger.warning("Telegram orqali fayl yuborishda xatolik (tg=%s): %s", telegram_id, exc)
        return False
    finally:
        await bot.session.close()
