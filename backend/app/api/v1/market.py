"""Umumiy bozor (F-006): ochiq do'konlar mahsulotlari bo'yicha qidiruv."""

from decimal import Decimal
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import ColumnElement, and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user, get_optional_user
from app.db.session import get_db
from app.models.core import User
from app.models.shop import DealAlert, Shop, ShopCategory, ShopProduct
from app.schemas.shop import (
    DealAlertIn,
    DealAlertOut,
    DiscountReason,
    MarketPageOut,
    MarketProductOut,
    MarketShopOut,
)
from app.services.deal_alerts import delete_alert, save_alert
from app.services.deals import FEATURE_KEY as DEALS_KEY
from app.services.deals import apply_due_deals, deal_condition, product_out
from app.services.features import is_feature_enabled, require_feature, shop_ids_with_features
from app.services.market import MARKET_DEALS_KEY, MARKET_KEY, visible_shop_ids

router = APIRouter(tags=["Umumiy bozor"], dependencies=[Depends(require_feature(MARKET_KEY))])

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
    deals: bool = Query(default=False),
    reason: Optional[DiscountReason] = Query(default=None),
    sort: Literal["new", "cheap", "expensive"] = Query(default="new"),
    offset: int = Query(default=0, ge=0, le=10_000),
    limit: int = Query(default=20, ge=1, le=50),
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    await apply_due_deals(db)

    deals_only = deals or reason is not None
    if deals_only and not await is_feature_enabled(
        db, MARKET_DEALS_KEY, user.telegram_id if user else None
    ):
        raise HTTPException(status_code=404, detail="Bu funksiya hozircha mavjud emas")

    shop_ids = await visible_shop_ids(db, region, district, category_type, deals_only)
    if not shop_ids:
        return MarketPageOut(items=[], has_more=False)

    stmt = (
        select(ShopProduct, Shop)
        .join(Shop, Shop.id == ShopProduct.shop_id)
        .outerjoin(ShopCategory, ShopCategory.id == ShopProduct.category_id)
        .where(ShopProduct.shop_id.in_(shop_ids), ShopProduct.is_available.is_(True))
    )
    if deals_only:
        stmt = stmt.where(deal_condition())
    if reason is not None:
        stmt = stmt.where(ShopProduct.discount_reason == reason)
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


_deals_feature = Depends(require_feature(MARKET_DEALS_KEY))


# Xabarni asosiy bot yuboradi, shuning uchun sub-botdan yozilib bo'lmaydi (get_current_user)
@router.get("/market/alert", response_model=Optional[DealAlertOut], dependencies=[_deals_feature])
async def get_deal_alert(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    return await db.get(DealAlert, user.id)


@router.put("/market/alert", response_model=DealAlertOut, dependencies=[_deals_feature])
async def put_deal_alert(
    payload: DealAlertIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await save_alert(db, user.id, payload.region, payload.district)


@router.delete("/market/alert", status_code=status.HTTP_204_NO_CONTENT, dependencies=[_deals_feature])
async def remove_deal_alert(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    await delete_alert(db, user.id)
