"""Yangi chegirmalar haqidagi xabarni bot ichidan to'xtatish."""

from aiogram import F, Router
from aiogram.types import CallbackQuery

from app.bot.utils import get_or_create_tg_user
from app.db.session import AsyncSessionLocal
from app.services.deal_alerts import STOP_CALLBACK, delete_alert

deal_alerts_router = Router()


@deal_alerts_router.callback_query(F.data == STOP_CALLBACK)
async def handle_stop_alerts(callback: CallbackQuery) -> None:
    async with AsyncSessionLocal() as db:
        user = await get_or_create_tg_user(db, callback.from_user)
        await delete_alert(db, user.id)
    await callback.answer(
        "Xabarlar to'xtatildi. Qayta yoqish: Bozor → Arzonlashtirilgan", show_alert=True
    )
