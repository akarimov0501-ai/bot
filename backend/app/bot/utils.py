from typing import Any, Optional

from aiogram.exceptions import TelegramBadRequest
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.core import CustomBot, User


async def main_bot_only(_: Any, custom_bot: Optional[CustomBot] = None) -> bool:
    """Router filtri: sotuvchilarning shaxsiy botlarida ishlamaydi."""
    return custom_bot is None


def mini_app_url(path: str = "") -> str:
    base = settings.WEBHOOK_BASE_URL.rstrip("/")
    return base if not path else f"{base}{path}"


def chunk_buttons(
    buttons: list[InlineKeyboardButton], cols: int = 2
) -> list[list[InlineKeyboardButton]]:
    return [buttons[i : i + cols] for i in range(0, len(buttons), cols)]


async def get_or_create_tg_user(db: AsyncSession, tg_user: Any) -> User:
    res = await db.execute(select(User).where(User.telegram_id == tg_user.id))
    user = res.scalar_one_or_none()
    if user is None:
        full_name = (
            f"{tg_user.first_name or ''} {tg_user.last_name or ''}".strip()
            or f"User {tg_user.id}"
        )
        user = User(
            telegram_id=tg_user.id,
            full_name=full_name,
            username=tg_user.username,
        )
        db.add(user)
        try:
            await db.commit()
        except IntegrityError:
            # Mini App so'rovi shu foydalanuvchini bir vaqtda yaratib ulgurgan
            await db.rollback()
            res = await db.execute(select(User).where(User.telegram_id == tg_user.id))
            return res.scalar_one()
        await db.refresh(user)
    return user


async def safe_edit(
    callback: CallbackQuery,
    text: str,
    reply_markup: Optional[InlineKeyboardMarkup] = None,
) -> None:
    if callback.message is None:
        return
    try:
        await callback.message.edit_text(
            text=text,
            reply_markup=reply_markup,
            disable_web_page_preview=True,
        )
    except TelegramBadRequest as exc:
        msg = str(exc).lower()
        if "message is not modified" in msg:
            return
        await callback.message.answer(
            text=text,
            reply_markup=reply_markup,
            disable_web_page_preview=True,
        )
