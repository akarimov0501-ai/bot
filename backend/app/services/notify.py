"""Telegram xabarlarini yuborishning yagona yo'li.

Har bir xabar uchun nomzod botlar ro'yxati bor (odatda do'konning shaxsiy boti, keyin asosiy bot).
Keyingi botga faqat Telegram aniq rad etganda o'tiladi. Timeout yoki 5xx'da o'tilmaydi: xabar
yetib borgan bo'lishi mumkin va ikkinchi bot uni takrorlab qo'yadi.
"""
import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import timedelta, timezone
from enum import Enum
from typing import Any, Optional, Union

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.enums import ParseMode
from aiogram.exceptions import (
    TelegramBadRequest,
    TelegramForbiddenError,
    TelegramMigrateToChat,
    TelegramNotFound,
    TelegramRetryAfter,
    TelegramUnauthorizedError,
)
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import decrypt_token
from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, User
from app.models.messaging import BotContact

logger = logging.getLogger(__name__)

ALLOWED_UPDATES = ["message", "callback_query", "my_chat_member"]

_REQUEST_TIMEOUT_SECONDS = 10
_MAX_RETRY_AFTER_SECONDS = 30
_MAX_RETRIES = 2
_CONTACT_TOUCH_INTERVAL = timedelta(hours=1)

# Bot aynan shu chatga yoza olmasligini bildiruvchi 400 xatolar; boshqa bot yoza olishi mumkin
_UNREACHABLE_MARKERS = (
    "chat not found",
    "not enough rights",
    "need administrator rights",
    "have no rights",
    "chat_write_forbidden",
    "chat_admin_required",
    "peer_id_invalid",
    "user not found",
    "bot is not a member",
    "group chat was deactivated",
)


class SendStatus(str, Enum):
    SENT = "sent"
    UNREACHABLE = "unreachable"  # bu bot bu chatga yoza olmaydi
    BOT_INVALID = "bot_invalid"  # token bekor qilingan
    FAILED = "failed"  # natija noma'lum yoki xabarning o'zi yaroqsiz
    NO_BOT = "no_bot"  # haqiqiy token yo'q (dev muhit)


_TRY_NEXT_BOT = {SendStatus.UNREACHABLE, SendStatus.BOT_INVALID}


@dataclass(frozen=True)
class BotRef:
    bot_id: int
    token: str

    def __repr__(self) -> str:  # token logga tushmasin
        return f"BotRef({self.bot_id})"


@dataclass(frozen=True)
class SendResult:
    status: SendStatus
    bot_id: Optional[int] = None
    chat_id: Optional[int] = None
    message_id: Optional[int] = None

    @property
    def ok(self) -> bool:
        return self.status is SendStatus.SENT


def is_real_token(token: Optional[str]) -> bool:
    return bool(
        token
        and token.split(":", 1)[0].isdigit()
        and "DEV_BOT_TOKEN" not in token
        and "REPLACE_WITH" not in token
    )


def _bot_ref(token: Optional[str]) -> Optional[BotRef]:
    if not token or not is_real_token(token):
        return None
    return BotRef(bot_id=int(token.split(":", 1)[0]), token=token)


def main_bot_ref() -> Optional[BotRef]:
    return _bot_ref(settings.BOT_TOKEN)


def _custom_bot_ref(custom_bot: CustomBot) -> Optional[BotRef]:
    try:
        return _bot_ref(decrypt_token(custom_bot.encrypted_token))
    except ValueError:
        logger.warning("Shaxsiy bot tokenini ochib bo'lmadi (bot=%s)", custom_bot.bot_id)
        return None


async def _custom_refs(db: AsyncSession, *conditions: Any) -> list[BotRef]:
    res = await db.execute(
        select(CustomBot).where(CustomBot.is_active.is_(True), *conditions).order_by(CustomBot.id.asc())
    )
    return [ref for cb in res.scalars().all() if (ref := _custom_bot_ref(cb)) is not None]


async def shop_bot_refs(db: AsyncSession, shop_id: int) -> list[BotRef]:
    """Do'kon nomidan yozadigan botlar: avval shaxsiy, oxirida asosiy."""
    refs = await _custom_refs(db, CustomBot.target_type == "shop", CustomBot.target_id == shop_id)
    main = main_bot_ref()
    return refs + ([main] if main else [])


async def owner_bot_refs(db: AsyncSession, owner_id: int) -> list[BotRef]:
    """Sotuvchining o'ziga yozadigan botlar: avval asosiy, keyin uning shaxsiy botlari."""
    main = main_bot_ref()
    return ([main] if main else []) + await _custom_refs(db, CustomBot.owner_id == owner_id)


async def bot_ref_by_id(db: AsyncSession, bot_id: int) -> Optional[BotRef]:
    main = main_bot_ref()
    if main is not None and main.bot_id == bot_id:
        return main
    res = await db.execute(select(CustomBot).where(CustomBot.bot_id == bot_id))
    custom_bot = res.scalar_one_or_none()
    return _custom_bot_ref(custom_bot) if custom_bot is not None else None


async def _call(ref: BotRef, action: Callable[[Bot], Awaitable[Any]]) -> Any:
    """Telegram so'rovini bajaradi va flood limitda Telegram aytgan vaqtcha kutadi."""
    bot = Bot(
        token=ref.token,
        session=AiohttpSession(timeout=_REQUEST_TIMEOUT_SECONDS),
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )
    try:
        for attempt in range(_MAX_RETRIES + 1):
            try:
                return await action(bot)
            except TelegramRetryAfter as exc:
                if attempt == _MAX_RETRIES or exc.retry_after > _MAX_RETRY_AFTER_SECONDS:
                    raise
                await asyncio.sleep(exc.retry_after + 0.5)
    finally:
        await bot.session.close()


def _classify(exc: Exception) -> SendStatus:
    if isinstance(exc, (TelegramForbiddenError, TelegramMigrateToChat)):
        return SendStatus.UNREACHABLE
    if isinstance(exc, (TelegramUnauthorizedError, TelegramNotFound)):
        return SendStatus.BOT_INVALID
    if isinstance(exc, TelegramBadRequest):
        text = str(exc).lower()
        if any(marker in text for marker in _UNREACHABLE_MARKERS):
            return SendStatus.UNREACHABLE
    return SendStatus.FAILED


async def _send_one(
    ref: BotRef, chat_id: Union[int, str], text: str, reply_markup: Optional[InlineKeyboardMarkup]
) -> SendResult:
    try:
        msg = await _call(
            ref,
            lambda bot: bot.send_message(
                chat_id=chat_id,
                text=text,
                reply_markup=reply_markup,
                disable_web_page_preview=True,
            ),
        )
    except Exception as exc:
        status = _classify(exc)
        logger.warning("Xabar yuborilmadi (bot=%s, chat=%s, %s): %s", ref.bot_id, chat_id, status.value, exc)
        return SendResult(status, bot_id=ref.bot_id)
    return SendResult(SendStatus.SENT, bot_id=ref.bot_id, chat_id=msg.chat.id, message_id=msg.message_id)


async def send_to_chat(
    refs: list[BotRef],
    chat_id: Union[int, str],
    text: str,
    reply_markup: Optional[InlineKeyboardMarkup] = None,
) -> SendResult:
    """Kanal/guruhga: birinchi yoza oladigan bot yuboradi."""
    result = SendResult(SendStatus.NO_BOT)
    for ref in refs:
        result = await _send_one(ref, chat_id, text, reply_markup)
        if result.status not in _TRY_NEXT_BOT:
            break
    return result


async def send_to_user(
    db: AsyncSession,
    user: User,
    refs: list[BotRef],
    text: str,
    reply_markup: Optional[InlineKeyboardMarkup] = None,
) -> SendResult:
    """Shaxsiy chatga: oldin yoza olmagani ma'lum botlar oxirida sinab ko'riladi."""
    res = await db.execute(
        select(BotContact.bot_id, BotContact.can_message).where(BotContact.user_id == user.id)
    )
    known: dict[int, bool] = {bot_id: can_message for bot_id, can_message in res.all()}
    result = SendResult(SendStatus.NO_BOT)
    for ref in sorted(refs, key=lambda r: known.get(r.bot_id) is False):
        result = await _send_one(ref, user.telegram_id, text, reply_markup)
        if result.ok and known.get(ref.bot_id) is not True:
            await set_contact(user.id, ref.bot_id, can_message=True)
        elif result.status is SendStatus.UNREACHABLE and known.get(ref.bot_id) is not False:
            await set_contact(user.id, ref.bot_id, can_message=False)
        if result.status not in _TRY_NEXT_BOT:
            break
    return result


async def edit_message(
    ref: BotRef,
    chat_id: Union[int, str],
    message_id: int,
    text: str,
    reply_markup: Optional[InlineKeyboardMarkup] = None,
) -> bool:
    try:
        await _call(
            ref,
            lambda bot: bot.edit_message_text(
                chat_id=chat_id,
                message_id=message_id,
                text=text,
                reply_markup=reply_markup,
                disable_web_page_preview=True,
            ),
        )
    except Exception as exc:
        if "message is not modified" in str(exc).lower():
            return True
        logger.warning("Xabar tahrirlanmadi (bot=%s, chat=%s): %s", ref.bot_id, chat_id, exc)
        return False
    return True


async def set_contact(user_id: int, bot_id: int, *, can_message: bool, seen: bool = False) -> None:
    """Chaqiruvchining tranzaksiyasiga aralashmaslik uchun alohida sessiyada yozadi."""
    now = utcnow()
    values: dict[str, Any] = {"can_message": can_message, "blocked_at": None if can_message else now}
    if seen:
        values["last_seen_at"] = now
    async with AsyncSessionLocal() as db:
        insert = pg_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
        await db.execute(
            insert(BotContact)
            .values(user_id=user_id, bot_id=bot_id, created_at=now, **values)
            .on_conflict_do_update(index_elements=["user_id", "bot_id"], set_=values)
        )
        await db.commit()


async def touch_contact(telegram_id: int, bot_id: int) -> None:
    """Foydalanuvchi botga yozdi yoki tugma bosdi: demak bot unga yoza oladi."""
    async with AsyncSessionLocal() as db:
        row = (
            await db.execute(
                select(User.id, BotContact.can_message, BotContact.last_seen_at)
                .outerjoin(BotContact, (BotContact.user_id == User.id) & (BotContact.bot_id == bot_id))
                .where(User.telegram_id == telegram_id)
            )
        ).one_or_none()
    if row is None:
        return
    user_id, can_message, last_seen = row
    if last_seen is not None and last_seen.tzinfo is None:  # SQLite vaqt zonasini saqlamaydi
        last_seen = last_seen.replace(tzinfo=timezone.utc)
    if can_message and last_seen is not None and utcnow() - last_seen < _CONTACT_TOUCH_INTERVAL:
        return
    await set_contact(user_id, bot_id, can_message=True, seen=True)
