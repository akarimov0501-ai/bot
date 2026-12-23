"""Arzonlashtirilgan mahsulotlar: sabab, yaroqlilik sanasi va chegirma muddati.

Qoidalar:
- sabab va sanalar faqat chegirma (eski narx) bor paytda saqlanadi;
- `expires_on` faqat "muddati yaqin" sababida bo'ladi: sana o'tsa, mahsulot sotuvdan olinadi;
- `discount_ends_on` boshqa sabablarda: sana o'tsa, eski narx qaytadi.
Ikkala sana ham oxirgi kunni bildiradi (o'sha kuni hali amal qiladi).
"""

from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy import ColumnElement, and_, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import utcnow
from app.models.shop import ShopProduct
from app.schemas.shop import ProductOut
from app.services.debts import today_tashkent
from app.services.features import is_shop_feature_enabled, shop_ids_with_features

FEATURE_KEY = "product_deals"
REASON_LABELS: dict[str, str] = {
    "expiring": "Muddati yaqin",
    "season_end": "Mavsum oxiri",
    "last_items": "Oxirgi donalar",
    "defect": "Kichik nuqson",
    "packaging": "Qadoq shikastlangan",
    "display": "Vitrinada turgan",
    "other": "Boshqa sabab",
}
NOTE_REQUIRED = {
    "defect": "Nuqson nimada ekanini yozing",
    "other": "Arzonlashtirish sababini yozing",
}
DEAL_FIELDS = ("discount_reason", "discount_note", "discount_ends_on", "expires_on")
NO_DEAL: dict[str, Any] = dict.fromkeys(DEAL_FIELDS)
# Shuncha kun ichidagi chegirma yangi hisoblanadi. Sababni o'chirib qayta yozish ham shu
# muddatda uni yangilamaydi, aks holda xaridorga har kuni bir xil xabar borardi
FRESH_DAYS = 7
EXPIRED_MESSAGE = "Yaroqlilik muddati o'tgan mahsulotni sotuvga qo'yib bo'lmaydi. Avval sanani yangilang"


def as_utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def deal_condition() -> ColumnElement[bool]:
    """Sababi yozilgan amaldagi chegirma."""
    return and_(
        ShopProduct.discount_reason.is_not(None), ShopProduct.compare_at_price > ShopProduct.price
    )


async def deals_enabled(db: AsyncSession, shop_id: int) -> bool:
    return await is_shop_feature_enabled(db, shop_id, FEATURE_KEY)


async def resolve_deal(
    db: AsyncSession,
    shop_id: int,
    changes: dict[str, Any],
    has_discount: bool,
    current: Optional[ShopProduct] = None,
) -> dict[str, Any]:
    """So'rovdagi o'zgarishlardan mahsulotga yoziladigan sabab va sanalarni chiqaradi."""
    requested = any(changes.get(field) is not None for field in DEAL_FIELDS)
    enabled = await deals_enabled(db, shop_id)
    if requested and not enabled:
        raise HTTPException(status_code=404, detail="Bu funksiya hozircha mavjud emas")
    if requested and not has_discount:
        raise HTTPException(status_code=400, detail="Sabab yozish uchun eski narxni ham kiriting")
    if not has_discount:
        return dict(NO_DEAL)
    if not enabled:
        return {}
    deal = {field: changes.get(field, getattr(current, field, None)) for field in DEAL_FIELDS}
    result = _normalize_deal(deal, current)
    if result["discount_reason"] and getattr(current, "discount_reason", None) is None:
        now, last = utcnow(), getattr(current, "discounted_at", None)
        if last is None or now - as_utc(last) >= timedelta(days=FRESH_DAYS):
            result["discounted_at"] = now
    return result


def _normalize_deal(deal: dict[str, Any], current: Optional[ShopProduct]) -> dict[str, Any]:
    """Sana va izohni sababga moslab tekshiradi, keraksizlarini tozalaydi."""
    reason = deal["discount_reason"]
    note = " ".join((deal["discount_note"] or "").split()) or None
    if reason is None:
        note = None
    elif note is None and reason in NOTE_REQUIRED:
        raise HTTPException(status_code=400, detail=NOTE_REQUIRED[reason])

    expires_on = deal["expires_on"] if reason == "expiring" else None
    ends_on = deal["discount_ends_on"] if reason != "expiring" else None
    if reason == "expiring" and expires_on is None:
        raise HTTPException(status_code=400, detail="Yaroqlilik sanasini kiriting")
    # O'zgarmagan eski sana mahsulotning boshqa maydonlarini tahrirlashga xalaqit bermaydi
    today = today_tashkent()
    if expires_on and expires_on < today and expires_on != getattr(current, "expires_on", None):
        raise HTTPException(status_code=400, detail="Yaroqlilik sanasi o'tib ketgan")
    if ends_on and ends_on < today and ends_on != getattr(current, "discount_ends_on", None):
        raise HTTPException(status_code=400, detail="Chegirma tugash sanasi o'tib ketgan")
    return {
        "discount_reason": reason,
        "discount_note": note,
        "discount_ends_on": ends_on,
        "expires_on": expires_on,
    }


def is_expired(expires_on: Optional[date]) -> bool:
    return expires_on is not None and expires_on < today_tashkent()


def describe_deal(product: ShopProduct) -> Optional[str]:
    """Buyurtma va chekka yoziladigan matn: mahsulot keyin o'zgarsa ham saqlanib qoladi."""
    if product.discount_reason is None:
        return None
    text = REASON_LABELS.get(product.discount_reason, product.discount_reason)
    if product.expires_on:
        text += f" ({product.expires_on:%d.%m.%Y} gacha)"
    if product.discount_note:
        text = product.discount_note if product.discount_reason == "other" else f"{text}: {product.discount_note}"
    return text


def product_out(product: ShopProduct, enabled: bool) -> ProductOut:
    out = ProductOut.model_validate(product)
    return out if enabled else out.model_copy(update=NO_DEAL)


async def apply_due_deals(db: AsyncSession, shop_id: Optional[int] = None) -> int:
    """Muddati kelgan chegirmalarni tugatadi va yaroqlilik muddati o'tganlarni sotuvdan oladi.

    Tungi vazifa hamma do'konni yangilaydi. Vitrina yoki bot menyusi ochilganda va buyurtma
    berilganda ham chaqiriladi: vazifa kechiksa ham eskirgan narx yoki mahsulot sotilmaydi.
    """
    today = today_tashkent()
    ended = and_(ShopProduct.discount_ends_on < today, ShopProduct.compare_at_price.is_not(None))
    expired = and_(ShopProduct.expires_on < today, ShopProduct.is_available.is_(True))
    stmt = select(ShopProduct.shop_id).where(or_(ended, expired)).distinct()
    if shop_id is not None:
        stmt = stmt.where(ShopProduct.shop_id == shop_id)
    due_ids = (await db.execute(stmt)).scalars().all()
    shop_ids = await shop_ids_with_features(db, due_ids, FEATURE_KEY)
    if not shop_ids:
        return 0

    # Bitta UPDATE: narx bazaning o'zidagi eski narxdan olinadi, parallel tahrir bilan adashmaydi
    in_shops = ShopProduct.shop_id.in_(shop_ids)
    changed = 0
    for condition, values in (
        (ended, {"price": ShopProduct.compare_at_price, "compare_at_price": None, **NO_DEAL}),
        (expired, {"is_available": False}),
    ):
        result = await db.execute(
            update(ShopProduct)
            .where(in_shops, condition)
            .values(values)
            .execution_options(synchronize_session=False)
        )
        changed += result.rowcount
    await db.commit()
    return changed
