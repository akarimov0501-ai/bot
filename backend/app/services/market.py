"""Umumiy bozorda ko'rinadigan do'konlar."""

from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.shop import Shop
from app.services.deals import FEATURE_KEY as DEALS_KEY
from app.services.features import shop_ids_with_features
from app.services.subscription import filter_active_shop_ids

MARKET_KEY = "marketplace"
MARKET_DEALS_KEY = "market_deals"


async def visible_shop_ids(
    db: AsyncSession,
    region: Optional[str] = None,
    district: Optional[str] = None,
    category_type: Optional[str] = None,
    deals_only: bool = False,
) -> set[int]:
    """Katalogga chiqishga rozi va to'lovi joyida do'konlar.

    `deals_only`: arzonlashtirish sababi funksiyasi egasi uchun yoqilganlari.
    """
    stmt = select(Shop.id).where(Shop.is_public.is_(True))
    for column, value in (
        (Shop.region, region),
        (Shop.district, district),
        (Shop.category_type, category_type),
    ):
        if value:
            stmt = stmt.where(column == value)
    shop_ids = await filter_active_shop_ids(db, list((await db.execute(stmt)).scalars().all()))
    return await shop_ids_with_features(db, shop_ids, DEALS_KEY) if deals_only else shop_ids
