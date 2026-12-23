"""AWS deploy vaqtida asosiy Super-Bot webhook va Menu Button'ni avtomatik sozlash."""
import asyncio
import logging

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import BotCommand, MenuButtonWebApp, WebAppInfo

from app.core.config import settings
from app.services.notify import ALLOWED_UPDATES

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


async def register_main_webhook() -> None:
    token = settings.BOT_TOKEN
    if not token or "DEV_BOT_TOKEN" in token or "REPLACE_WITH" in token:
        logger.warning("Haqiqiy BOT_TOKEN o'rnatilmagan, webhook o'rnatish o'tkazib yuborildi.")
        return

    base = settings.WEBHOOK_BASE_URL.rstrip("/")
    if not base.startswith("https://"):
        logger.warning("WEBHOOK_BASE_URL https:// bilan boshlanishi shart (%s)", base)
        return

    webhook_url = f"{base}/webhook/main"
    bot = Bot(token=token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    try:
        await bot.set_webhook(
            url=webhook_url,
            secret_token=settings.WEBHOOK_SECRET or None,
            allowed_updates=ALLOWED_UPDATES,
            drop_pending_updates=False,
        )
        await bot.set_my_commands(
            commands=[
                BotCommand(command="start", description="🏠 Bosh menyu"),
                BotCommand(command="tutorial", description="📖 Qo'llanma (14 ta asosiy funksiya)"),
                BotCommand(command="help", description="❓ Yordam va qo'llanma"),
            ]
        )
        await bot.set_chat_menu_button(
            menu_button=MenuButtonWebApp(
                text="🛍 Ilovani ochish",
                web_app=WebAppInfo(url=f"{base}/catalog"),
            )
        )
        me = await bot.get_me()
        logger.info(
            "Webhook muvaffaqiyatli o'rnatildi: @%s -> %s", me.username, webhook_url
        )
    finally:
        await bot.session.close()


if __name__ == "__main__":
    asyncio.run(register_main_webhook())
