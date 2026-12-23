"""Umumiy bozor (F-006): ochiq do'konlar mahsulotlari bo'yicha qidiruv."""

from decimal import Decimal
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import ColumnElement, and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models.shop import Shop, ShopCategory, ShopProduct
from app.schemas.shop import MarketPageOut, MarketProductOut, MarketShopOut
from app.services.deals import FEATURE_KEY as DEALS_KEY
from app.services.deals import apply_due_deals, product_out
from app.services.features import require_feature, shop_ids_with_features
from app.services.subscription import filter_active_shop_ids

router = APIRouter(tags=["Umumiy bozor"], dependencies=[Depends(require_feature("marketplace"))])

# "go'sht", "goʻsht" va "gosht" bir xil topilishi uchun belgilar ikkala tomonda ham olib tashlanadi
_APOSTROPHES = "'‘’`ʻʼ´"
_MAX_WORDS = 6
_SORTS: dict[str, tuple[Any, ...]] = {
    "new": (ShopProduct.created_at.desc(), ShopProduct.id.desc()),
    "cheap": (ShopProduct.price, ShopProduct.id.desc()),
    "expensive": (ShopProduct.price.desc(), ShopProduct.id.desc()),
}


def _search_words(q: str) -> list[str]:
    cleaned = q.lower().translate(dict.fromkeys(map(ord, _APOSTROPHES)))
    return cleaned.split()[:_MAX_WORDS]


def _has_words(text: ColumnElement[str], words: list[str]) -> ColumnElement[bool]:
    for char in _APOSTROPHES:
        text = func.replace(text, char, "")
    text = func.lower(text)
    return and_(*(text.contains(word, autoescape=True) for word in words))


@router.get("/market/products", response_model=MarketPageOut)
async def list_market_products(
    q: str = Query(default="", max_length=100),
    region: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    category_type: Optional[str] = Query(default=None),
    price_min: Optional[Decimal] = Query(default=None, ge=0),
    price_max: Optional[Decimal] = Query(default=None, ge=0),
    sort: Literal["new", "cheap", "expensive"] = Query(default="new"),
    offset: int = Query(default=0, ge=0, le=10_000),
    limit: int = Query(default=20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
):
    await apply_due_deals(db)

    shops_stmt = select(Shop.id).where(Shop.is_public.is_(True))
    for column, value in (
        (Shop.region, region),
        (Shop.district, district),
        (Shop.category_type, category_type),
    ):
        if value:
            shops_stmt = shops_stmt.where(column == value)
    shop_ids = await filter_active_shop_ids(db, list((await db.execute(shops_stmt)).scalars().all()))
    if not shop_ids:
        return MarketPageOut(items=[], has_more=False)

    stmt = (
        select(ShopProduct, Shop)
        .join(Shop, Shop.id == ShopProduct.shop_id)
        .outerjoin(ShopCategory, ShopCategory.id == ShopProduct.category_id)
        .where(ShopProduct.shop_id.in_(shop_ids), ShopProduct.is_available.is_(True))
    )
    if price_min is not None:
        stmt = stmt.where(ShopProduct.price >= price_min)
    if price_max is not None:
        stmt = stmt.where(ShopProduct.price <= price_max)

    order = _SORTS[sort]
    words = _search_words(q)
    if words:
        in_name = _has_words(ShopProduct.name, words)
        anywhere = (
            ShopProduct.name
            + " "
            + func.coalesce(ShopProduct.description, "")
            + " "
            + func.coalesce(ShopCategory.name, "")
            + " "
            + Shop.name
        )
        stmt = stmt.where(or_(in_name, _has_words(anywhere, words)))
        if sort == "new":
            # Nomida bori oldin: "tort" deb qidirganda do'kon nomi mos kelgani yuqoriga chiqmaydi
            order = (case((in_name, 0), else_=1), *order)

    rows = (await db.execute(stmt.order_by(*order).offset(offset).limit(limit + 1))).all()
    page = rows[:limit]
    with_deals = await shop_ids_with_features(db, {shop.id for _, shop in page}, DEALS_KEY)
    return MarketPageOut(
        items=[
            MarketProductOut(
                **product_out(product, shop.id in with_deals).model_dump(),
                shop=MarketShopOut.model_validate(shop),
            )
            for product, shop in page
        ],
        has_more=len(rows) > limit,
    )
