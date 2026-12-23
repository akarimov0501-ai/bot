"""Arzonlashtirish sababi, yaroqlilik sanasi va chegirma muddati (F-007)."""

from datetime import date, datetime
from typing import Any, Optional
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.core import User
from app.models.shop import Shop, ShopProduct
from app.schemas.shop import ProductOut
from app.services.features import is_feature_enabled

FEATURE_KEY = "discount_reason"
TASHKENT_TZ = ZoneInfo("Asia/Tashkent")

# "other" uchun nom yo'q: sotuvchining o'z izohi ko'rsatiladi
REASON_LABELS: dict[str, str] = {
    "expiring": "Muddati yaqin",
    "season_end": "Mavsum oxiri",
    "last_items": "Oxirgi donalar",
    "defect": "Kichik nuqson",
    "packaging": "Qadoq shikastlangan",
    "display": "Vitrinada turgan",
}
DISCOUNT_FIELDS = ("discount_reason", "discount_note", "best_before", "discount_ends_on")
NO_DISCOUNT: dict[str, None] = dict.fromkeys(DISCOUNT_FIELDS)

EXPIRED_MESSAGE = (
    "Mahsulotning yaroqlilik muddati o'tgan. Yangi sanani kiriting yoki chegirmani olib tashlang"
)


def today() -> date:
    return datetime.now(TASHKENT_TZ).date()


async def is_open_for_shop(db: AsyncSession, shop: Shop) -> bool:
    """Do'kon egasiga qarab beriladi: sinov paytida admin do'konining xaridorlari ham ko'radi."""
    owner = await db.get(User, shop.owner_id)
    return owner is not None and await is_feature_enabled(db, FEATURE_KEY, owner.telegram_id)


def discount_text(product: ShopProduct) -> Optional[str]:
    """Xaridorga ko'rinadigan sabab, masalan: "Kichik nuqson: qopqog'i chizilgan"."""
    if product.discount_reason is None:
        return None
    label = REASON_LABELS.get(product.discount_reason)
    details = []
    if product.best_before is not None:
        details.append(f"{product.best_before:%d.%m.%Y} gacha yaroqli")
    if product.discount_note:
        details.append(product.discount_note)
    return ": ".join(part for part in (label, ", ".join(details)) if part)


def product_out(product: ShopProduct, show_discount: bool) -> ProductOut:
    out = ProductOut.model_validate(product)
    if not show_discount:
        return out.model_copy(update=NO_DISCOUNT)
    return out.model_copy(update={"discount_text": discount_text(product)})


def is_expired(best_before: Optional[date]) -> bool:
    return best_before is not None and best_before < today()


def normalize_discount(values: dict[str, Any]) -> dict[str, Any]:
    """Sotuvchi kiritgan sabab va sanalarni tekshiradi, sababga aloqasi yo'qlarini olib tashlaydi."""
    reason = values["discount_reason"]
    note = (values["discount_note"] or "").strip() or None
    best_before = values["best_before"]
    ends_on = values["discount_ends_on"]

    if reason is None:
        note = None
    if reason in ("defect", "other") and note is None:
        raise HTTPException(status_code=400, detail="Izoh yozing: xaridor nega arzonligini bilishi kerak")

    if reason == "expiring":
        if best_before is None:
            raise HTTPException(status_code=400, detail="Yaroqlilik sanasini kiriting")
        if best_before < today():
            raise HTTPException(status_code=400, detail=EXPIRED_MESSAGE)
        # Muddati yaqin mahsulot eski narxiga qaytmaydi, sanasi o'tgach sotuvdan olinadi
        ends_on = None
    else:
        best_before = None

    if ends_on is not None and ends_on < today():
        raise HTTPException(status_code=400, detail="Chegirma tugash sanasi o'tib ketgan")

    return {
        "discount_reason": reason,
        "discount_note": note,
        "best_before": best_before,
        "discount_ends_on": ends_on,
    }


def drop_outdated_discount(product: ShopProduct) -> None:
    """Narx eski narxga yetgan yoki undan oshgan bo'lsa, chegirma qolmaydi."""
    if product.compare_at_price is not None and product.compare_at_price <= product.price:
        product.compare_at_price = None
        for field in DISCOUNT_FIELDS:
            setattr(product, field, None)


async def apply_due_dates(db: AsyncSession, shop_id: int) -> None:
    """Muddati tugagan chegirmani qaytaradi, yaroqliligi o'tgan mahsulotni sotuvdan oladi.

    Alohida worker yo'q: mahsulotlar o'qilishidan oldin chaqiriladi, shuning uchun
    worker ishlamay qolsa ham muddati o'tgan mahsulot sotilmaydi. Funksiya "O'chiq"
    holatiga o'tkazilganda ham ishlayveradi.
    """
    now = today()
    restored = await db.execute(
        update(ShopProduct)
        .where(
            ShopProduct.shop_id == shop_id,
            ShopProduct.discount_ends_on < now,
            ShopProduct.compare_at_price.is_not(None),
        )
        .values(price=ShopProduct.compare_at_price, compare_at_price=None, **NO_DISCOUNT)
        .execution_options(synchronize_session=False)
    )
    withdrawn = await db.execute(
        update(ShopProduct)
        .where(
            ShopProduct.shop_id == shop_id,
            ShopProduct.best_before < now,
            ShopProduct.is_available.is_(True),
        )
        .values(is_available=False)
        .execution_options(synchronize_session=False)
    )
    if restored.rowcount or withdrawn.rowcount:
        await db.commit()
