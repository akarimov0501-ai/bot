from collections.abc import Awaitable, Callable, Collection
from typing import Optional

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.features import DEFAULT_FEATURE_MODE, FEATURE_MODES, FEATURES, FeatureMode
from app.core.security import get_optional_user
from app.db.session import get_db
from app.models.core import FeatureFlag, User
from app.models.shop import Shop


def _mode_allows(mode: str, telegram_id: Optional[int]) -> bool:
    if mode == "all":
        return True
    if mode == "admin":
        return telegram_id is not None and telegram_id in settings.admin_telegram_ids
    return False


async def get_feature_modes(db: AsyncSession) -> dict[str, FeatureMode]:
    """Ro'yxatdagi barcha funksiyalarning joriy holati."""
    rows = (await db.execute(select(FeatureFlag.key, FeatureFlag.mode))).all()
    saved = {key: mode for key, mode in rows if mode in FEATURE_MODES}
    return {key: saved.get(key, DEFAULT_FEATURE_MODE) for key in FEATURES}


async def get_enabled_features(db: AsyncSession, telegram_id: Optional[int]) -> list[str]:
    modes = await get_feature_modes(db)
    return [key for key, mode in modes.items() if _mode_allows(mode, telegram_id)]


async def is_feature_enabled(db: AsyncSession, key: str, telegram_id: Optional[int]) -> bool:
    if key not in FEATURES:
        raise KeyError(f"'{key}' funksiyasi app/core/features.py ro'yxatida yo'q")
    return key in await get_enabled_features(db, telegram_id)


def feature_allowed(modes: dict[str, str], telegram_id: Optional[int], *keys: str) -> bool:
    """Hamma `keys` funksiyalari shu foydalanuvchi uchun yoqilganmi (`modes`: get_feature_modes)."""
    return all(_mode_allows(modes[key], telegram_id) for key in keys)


async def shop_ids_with_features(
    db: AsyncSession, shop_ids: Collection[int], *keys: str
) -> set[int]:
    """Funksiyalar egasi uchun yoqilgan do'konlar: xaridor admin bo'lmasa ham natijani ko'radi."""
    if not shop_ids:
        return set()
    modes = await get_feature_modes(db)
    owners = await db.execute(
        select(Shop.id, User.telegram_id)
        .join(User, User.id == Shop.owner_id)
        .where(Shop.id.in_(shop_ids))
    )
    return {
        shop_id
        for shop_id, telegram_id in owners.all()
        if feature_allowed(modes, telegram_id, *keys)
    }


async def is_shop_feature_enabled(db: AsyncSession, shop_id: int, *keys: str) -> bool:
    return bool(await shop_ids_with_features(db, [shop_id], *keys))


async def set_feature_mode(
    db: AsyncSession, key: str, mode: FeatureMode, admin_telegram_id: int
) -> None:
    await db.merge(FeatureFlag(key=key, mode=mode, updated_by=admin_telegram_id))
    await db.commit()


def require_feature(key: str) -> Callable[..., Awaitable[None]]:
    """Endpointni funksiya holati bilan himoyalaydi: yoqilmagan bo'lsa 404 qaytadi."""
    if key not in FEATURES:
        raise KeyError(f"'{key}' funksiyasi app/core/features.py ro'yxatida yo'q")

    async def dependency(
        user: Optional[User] = Depends(get_optional_user),
        db: AsyncSession = Depends(get_db),
    ) -> None:
        if not await is_feature_enabled(db, key, user.telegram_id if user else None):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Bu funksiya hozircha mavjud emas",
            )

    return dependency
