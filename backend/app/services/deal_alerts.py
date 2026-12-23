"""Xaridorga hududidagi yangi arzonlashtirilgan mahsulotlar haqida kunlik xabar (F-007)."""

import html
from collections import Counter
from datetime import timedelta
from typing import Optional
from urllib.parse import urlencode

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo
from fastapi import HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.bot.utils import mini_app_url
from app.core.uz_geo import UZ_REGIONS_DISTRICTS
from app.db.base import utcnow
from app.models.core import User
from app.models.shop import DealAlert, Shop, ShopProduct
from app.services.deals import FRESH_DAYS, apply_due_deals, as_utc, deal_condition, describe_deal
from app.services.debts import format_som
from app.services.features import feature_allowed, get_feature_modes
from app.services.market import MARKET_DEALS_KEY, MARKET_KEY, visible_shop_ids

STOP_CALLBACK = "dealalert:off"
MAX_LINES = 8
MAX_PER_SHOP = 3

Digest = tuple[int, str, InlineKeyboardMarkup]


async def save_alert(
    db: AsyncSession, user_id: int, region: str, district: Optional[str]
) -> DealAlert:
    if region not in UZ_REGIONS_DISTRICTS:
        raise HTTPException(status_code=400, detail="Viloyatni ro'yxatdan tanlang")
    if district and district not in UZ_REGIONS_DISTRICTS[region]:
        raise HTTPException(status_code=400, detail="Tumanni ro'yxatdan tanlang")

    alert = await db.get(DealAlert, user_id)
    if alert is None:
        alert = DealAlert(user_id=user_id, region=region, district=district or None, seen_until=utcnow())
        db.add(alert)
        try:
            await db.commit()
            return alert
        except IntegrityError:
            # Tugma ikki marta bosilgan: birinchi so'rov yaratib ulgurgan
            await db.rollback()
            alert = (
                await db.execute(select(DealAlert).where(DealAlert.user_id == user_id))
            ).scalar_one()
    if (alert.region, alert.district) != (region, district or None):
        # Yangi hudud uchun faqat shu paytdan keyingi chegirmalar yangi hisoblanadi
        alert.region, alert.district, alert.seen_until = region, district or None, utcnow()
        await db.commit()
    return alert


async def delete_alert(db: AsyncSession, user_id: int) -> None:
    await db.execute(delete(DealAlert).where(DealAlert.user_id == user_id))
    await db.commit()


def _discount(product: ShopProduct) -> float:
    return 1 - float(product.price) / float(product.compare_at_price or product.price)


def _short(text: str, limit: int) -> str:
    return html.escape(text if len(text) <= limit else text[: limit - 1].rstrip() + "…")


def _format_digest(alert: DealAlert, deals: list[tuple[ShopProduct, Shop]]) -> tuple[str, InlineKeyboardMarkup]:
    shown: list[str] = []
    per_shop: Counter[int] = Counter()
    for product, shop in sorted(deals, key=lambda d: _discount(d[0]), reverse=True):
        # Bitta do'kon butun xabarni egallab olmasin
        if len(shown) == MAX_LINES or per_shop[shop.id] == MAX_PER_SHOP:
            continue
        per_shop[shop.id] += 1
        shown.append(
            f"• <b>{_short(product.name, 60)}</b> — {format_som(product.price)} "
            f"<s>{format_som(product.compare_at_price)}</s> (−{round(_discount(product) * 100)}%)\n"
            f"   {_short(describe_deal(product) or '', 90)}\n"
            f"   🏪 {_short(shop.name, 40)}, {html.escape(shop.district)}"
        )
    if len(deals) > len(shown):
        shown.append(f"… va yana {len(deals) - len(shown)} ta")

    query = {"role": "buyer", "deals": "1", "region": alert.region}
    if alert.district:
        query["district"] = alert.district
    text = f"🏷 <b>Yangi arzonlashtirilganlar</b>\n📍 {html.escape(alert.district or alert.region)}\n\n"
    return text + "\n\n".join(shown), InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="🛍 Bozorda ko'rish",
                    web_app=WebAppInfo(url=mini_app_url(f"/market?{urlencode(query)}")),
                )
            ],
            [InlineKeyboardButton(text="🔕 Xabarlarni to'xtatish", callback_data=STOP_CALLBACK)],
        ]
    )


async def collect_digests(db: AsyncSession) -> list[Digest]:
    """Yuboriladigan xabarlarni tayyorlaydi va ularni ko'rilgan deb belgilaydi.

    Belgi yuborishdan oldin qo'yiladi: xatolik bo'lsa, xaridor bitta xabarni olmay qolishi
    mumkin, lekin bir xil xabarni ikki marta olmaydi.
    """
    modes = await get_feature_modes(db)
    rows = await db.execute(
        select(DealAlert, User.telegram_id).join(User, User.id == DealAlert.user_id)
    )
    alerts = [
        (alert, telegram_id)
        for alert, telegram_id in rows.all()
        if feature_allowed(modes, telegram_id, MARKET_KEY, MARKET_DEALS_KEY)
    ]
    if not alerts:
        return []

    await apply_due_deals(db)
    now = utcnow()
    found = await db.execute(
        select(ShopProduct, Shop)
        .join(Shop, Shop.id == ShopProduct.shop_id)
        .where(
            ShopProduct.shop_id.in_(await visible_shop_ids(db, deals_only=True)),
            ShopProduct.is_available.is_(True),
            ShopProduct.discounted_at > now - timedelta(days=FRESH_DAYS),
            ShopProduct.discounted_at <= now,
            deal_condition(),
        )
        .order_by(ShopProduct.id.desc())
    )
    fresh = found.all()

    digests: list[Digest] = []
    for alert, telegram_id in alerts:
        deals = [
            (product, shop)
            for product, shop in fresh
            if shop.region == alert.region
            and alert.district in (None, shop.district)
            and as_utc(product.discounted_at) > as_utc(alert.seen_until)
        ]
        if not deals:
            continue
        # Vazifa ikki nusxada ishlab qolsa ham xabar bitta ketadi
        claimed = await db.execute(
            update(DealAlert)
            .where(DealAlert.user_id == alert.user_id, DealAlert.seen_until == alert.seen_until)
            .values(seen_until=now)
            .execution_options(synchronize_session=False)
        )
        if claimed.rowcount:
            digests.append((telegram_id, *_format_digest(alert, deals)))
    await db.commit()
    return digests
