from collections.abc import Awaitable, Callable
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


async def is_shop_feature_enabled(db: AsyncSession, shop_id: int, *keys: str) -> bool:
    """Funksiyalar do'kon egasi uchun yoqilganmi: xaridor admin bo'lmasa ham natijani ko'radi."""
    owner_telegram_id = (
        await db.execute(
            select(User.telegram_id).join(Shop, Shop.owner_id == User.id).where(Shop.id == shop_id)
        )
    ).scalar_one_or_none()
    if owner_telegram_id is None:
        return False
    return set(keys) <= set(await get_enabled_features(db, owner_telegram_id))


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
