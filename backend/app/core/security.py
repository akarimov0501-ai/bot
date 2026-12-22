import base64
import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from typing import Any, Optional
from urllib.parse import parse_qsl

from aiogram.utils.web_app_signature import PRODUCTION_PUBLIC_KEY, check_webapp_signature
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import get_db
from app.models.core import CustomBot, User

# Telegram'ning ochiq kaliti: sub-bot initData'sini aynan Telegram imzolaganini tekshiradi
TELEGRAM_PUBLIC_KEY = PRODUCTION_PUBLIC_KEY


def _get_fernet() -> Fernet:
    if settings.FERNET_KEY:
        key = settings.FERNET_KEY.encode("utf-8")
    else:
        digest = hashlib.sha256(
            f"{settings.BOT_TOKEN}:{settings.WEBHOOK_SECRET}".encode("utf-8")
        ).digest()
        key = base64.urlsafe_b64encode(digest)
    return Fernet(key)


def encrypt_token(plain_token: str) -> str:
    return _get_fernet().encrypt(plain_token.encode("utf-8")).decode("utf-8")


def decrypt_token(encrypted_token: str) -> str:
    try:
        return _get_fernet().decrypt(encrypted_token.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Bot tokenini shifrdan chiqarib bo'lmadi") from exc


def derive_custom_webhook_secret(bot_id: int) -> str:
    """Har bir shaxsiy sub-bot uchun deterministik Telegram webhook secret token generatsiya qiladi."""
    if not settings.WEBHOOK_SECRET:
        return ""
    return hmac.new(
        settings.WEBHOOK_SECRET.encode("utf-8"),
        f"custom-bot:{bot_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


@dataclass
class VerifiedInitData:
    telegram_id: int
    full_name: str
    username: Optional[str]
    start_param: Optional[str]
    bot_id: Optional[int]
    raw: dict[str, Any]


def verify_telegram_init_data(
    init_data: str,
    bot_token: str,
    max_age_seconds: int = settings.INIT_DATA_MAX_AGE_SECONDS,
) -> Optional[VerifiedInitData]:
    if not init_data or not bot_token:
        return None

    pairs = parse_qsl(init_data, keep_blank_values=True)
    data = dict(pairs)
    received_hash = data.pop("hash", None)
    if not received_hash:
        return None

    auth_date_raw = data.get("auth_date")
    if auth_date_raw and max_age_seconds > 0:
        try:
            auth_date = int(auth_date_raw)
        except ValueError:
            return None
        if int(time.time()) - auth_date > max_age_seconds:
            return None

    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(data.items()))
    secret_key = hmac.new(
        b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256
    ).digest()
    calculated_hash = hmac.new(
        secret_key, data_check_string.encode("utf-8"), hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(calculated_hash, received_hash):
        return None

    user_raw = data.get("user")
    if not user_raw:
        return None
    try:
        user_obj = json.loads(user_raw)
    except json.JSONDecodeError:
        return None

    tg_id = user_obj.get("id")
    if not isinstance(tg_id, int):
        return None

    first_name = str(user_obj.get("first_name") or "").strip()
    last_name = str(user_obj.get("last_name") or "").strip()
    full_name = f"{first_name} {last_name}".strip() or f"User {tg_id}"
    username = user_obj.get("username")

    return VerifiedInitData(
        telegram_id=tg_id,
        full_name=full_name,
        username=username,
        start_param=data.get("start_param"),
        bot_id=None,
        raw=data,
    )


def _has_telegram_signature(bot_id: int, init_data: str) -> bool:
    """initData'dagi `signature` (Ed25519) maydonini tekshiradi.

    `hash` bot tokeni bilan yasaladi, token esa sub-bot egasida bor. Shu sababli sub-botlar uchun
    faqat `hash` yetarli emas: egasi istalgan odam nomidan initData yasay olardi.
    """
    try:
        return check_webapp_signature(bot_id, init_data, TELEGRAM_PUBLIC_KEY)
    except ValueError:  # signature base64 formatida emas
        return False


async def _verify_with_all_bots(
    db: AsyncSession,
    init_data: str,
    bot_id_hint: Optional[int] = None,
) -> Optional[VerifiedInitData]:
    # 1. Asosiy Super-Bot bilan tekshirish
    verified = verify_telegram_init_data(init_data, settings.BOT_TOKEN)
    if verified:
        return verified

    # 2. Custom sub-botlar (PRO) bilan tekshirish
    stmt = select(CustomBot).where(CustomBot.is_active.is_(True))
    if bot_id_hint:
        stmt = stmt.where(CustomBot.bot_id == bot_id_hint)

    result = await db.execute(stmt)
    for custom_bot in result.scalars().all():
        try:
            token = decrypt_token(custom_bot.encrypted_token)
        except ValueError:
            continue
        verified = verify_telegram_init_data(init_data, token)
        if verified and _has_telegram_signature(custom_bot.bot_id, init_data):
            verified.bot_id = custom_bot.bot_id
            return verified

    return None


def _parse_dev_init_data(token: str) -> Optional[VerifiedInitData]:
    """Brauzerda mahalliy test uchun `tma dev:<telegram_id>:<name>` formatini qo'llab-quvvatlaydi."""
    if not settings.ALLOW_DEV_AUTH or settings.ENV == "production":
        return None
    if not token.startswith("dev:"):
        return None
    parts = token.split(":", 2)
    try:
        tg_id = int(parts[1])
    except (IndexError, ValueError):
        return None
    name = parts[2].strip() if len(parts) > 2 and parts[2].strip() else "Aziz Demo"
    return VerifiedInitData(
        telegram_id=tg_id,
        full_name=name,
        username="demo_user",
        start_param=None,
        bot_id=None,
        raw={"dev": True},
    )


async def _upsert_user(db: AsyncSession, verified: VerifiedInitData) -> User:
    result = await db.execute(
        select(User).where(User.telegram_id == verified.telegram_id)
    )
    user = result.scalar_one_or_none()
    if user is None:
        user = User(
            telegram_id=verified.telegram_id,
            full_name=verified.full_name,
            username=verified.username,
        )
        db.add(user)
        try:
            await db.commit()
        except IntegrityError:
            # Ilova ilk bor ochilganda bir nechta so'rov birga keladi: boshqasi ulgurib yozgan
            await db.rollback()
            result = await db.execute(
                select(User).where(User.telegram_id == verified.telegram_id)
            )
            return result.scalar_one()
        await db.refresh(user)
    else:
        changed = False
        if verified.full_name and user.full_name != verified.full_name:
            user.full_name = verified.full_name
            changed = True
        if verified.username != user.username:
            user.username = verified.username
            changed = True
        if changed:
            await db.commit()
            await db.refresh(user)
    return user


async def get_optional_user(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_bot_id: Optional[int] = Header(default=None, alias="X-Bot-Id"),
    db: AsyncSession = Depends(get_db),
) -> Optional[User]:
    if not authorization:
        return None
    scheme, _, payload = authorization.partition(" ")
    if scheme.lower() != "tma" or not payload.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization sarlavhasi 'tma <initData>' formatida bo'lishi kerak",
        )

    token_str = payload.strip()
    verified = _parse_dev_init_data(token_str)
    if verified is None:
        verified = await _verify_with_all_bots(db, token_str, bot_id_hint=x_bot_id)
    if verified is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Telegram initData imzosi yaroqsiz yoki muddati tugagan",
        )
    request.state.sub_bot_id = verified.bot_id
    return await _upsert_user(db, verified)


async def get_buyer_user(
    user: Optional[User] = Depends(get_optional_user),
) -> User:
    """Xaridor amallari uchun: asosiy botdan ham, sotuvchining sub-botidan ham kirish mumkin."""
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Avtorizatsiya talab qilinadi (Authorization: tma <initData>)",
        )
    return user


async def get_current_user(
    request: Request,
    user: User = Depends(get_buyer_user),
) -> User:
    """Sotuvchi, hamyon va admin amallari uchun: faqat asosiy bot orqali kirish mumkin.

    Sub-bot egasi o'z botida ochilgan sahifadan boshqa odamning haqiqiy initData'sini qo'lga
    kiritishi mumkin, shuning uchun sub-bot sessiyasiga muhim amallar berilmaydi.
    """
    if getattr(request.state, "sub_bot_id", None) is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Bu bo'lim faqat asosiy bot orqali ochiladi: @{settings.BOT_USERNAME}",
        )
    return user
