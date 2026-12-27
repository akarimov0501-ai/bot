import asyncio
import html
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Literal, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.client_ip import limit_by_ip
from app.core.config import settings
from app.core.redis import check_rate_limit
from app.core.security import get_buyer_user, get_current_user, get_optional_user
from app.core.uz_geo import normalize_district, normalize_region
from app.db.base import utcnow
from app.db.session import get_db
from app.models.core import CustomBot, Subscription, User
from app.models.shop import (
    Shop,
    ShopCategory,
    ShopOrder,
    ShopOrderItem,
    ShopProduct,
    ShopPromocode,
    ShopStaff,
    default_theme_config,
)
from app.schemas.shop import (
    ChannelTestIn,
    ChannelTestOut,
    AnalyticsDailyPoint,
    AnalyticsTopProduct,
    BroadcastIn,
    BroadcastOut,
    CategoryIn,
    CategoryOut,
    OrderCreatedOut,
    OrderCreateIn,
    OrderOut,
    OrderStatusUpdateIn,
    OrderTrackOut,
    ProductCreateIn,
    ProductOut,
    ProductUpdateIn,
    PromocodeCreateIn,
    PromocodeOut,
    PromocodeUpdateIn,
    PromocodeValidateIn,
    PromocodeValidateOut,
    ShopAnalyticsOut,
    ShopCreateIn,
    ShopCustomerOut,
    ShopOut,
    ShopUpdateIn,
    StaffAddIn,
    StaffOut,
    StorefrontResponse,
    ThemeConfigUpdateIn,
)
from app.services.deals import (
    EXPIRED_MESSAGE,
    apply_due_deals,
    deals_enabled,
    describe_deal,
    is_expired,
    product_out,
    resolve_deal,
)
from app.services.debts import format_som
from app.services.domains import is_open_site
from app.services.media import is_stored_receipt
from app.services.receipt import (
    _get_sender_bot,
    check_shop_channel,
    deliver_order_receipt,
    publish_order_status,
    set_order_status,
)
from app.services.shop_blocks import block_section_id, normalize_blocks, normalize_pages
from app.services.subscription import (
    create_initial_trial,
    enforce_shop_active_or_joined,
    enforce_shop_product_limit,
    filter_active_shop_ids,
    get_effective_plan,
)

router = APIRouter(tags=["Modul A: Do'kon va Konstruktor"])


# Telegramsiz buyurtmalar uchun, bitta do'konga bitta IP dan: (nechta, necha soniyada)
GUEST_ORDER_LIMITS = ((10, 600), (40, 86400))

_VALID_SECTIONS = ("hero", "announcement", "promos", "categories", "products", "info", "footer")
_VALID_STYLES = {"classic", "minimal", "sweet", "premium", "bazaar"}
_VALID_MODES = {"light", "dark", "auto"}
_VALID_LAYOUTS = {"grid_2", "list_1", "banner"}
_VALID_RADII = {"none", "sm", "md", "lg", "xl"}


def _normalize_theme_config(raw: Optional[dict[str, Any]]) -> dict[str, Any]:
    base = default_theme_config()
    if not isinstance(raw, dict):
        return base

    raw_theme = raw.get("theme")
    if isinstance(raw_theme, dict):
        for key in ("primary_color", "background_color", "card_color", "text_color"):
            val = raw_theme.get(key)
            if isinstance(val, str) and val.strip():
                base["theme"][key] = val.strip()
        if raw_theme.get("style") in _VALID_STYLES:
            base["theme"]["style"] = raw_theme["style"]
        if raw_theme.get("mode") in _VALID_MODES:
            base["theme"]["mode"] = raw_theme["mode"]
        if raw_theme.get("layout") in _VALID_LAYOUTS:
            base["theme"]["layout"] = raw_theme["layout"]
        if raw_theme.get("border_radius") in _VALID_RADII:
            base["theme"]["border_radius"] = raw_theme["border_radius"]

    raw_branding = raw.get("branding")
    if isinstance(raw_branding, dict):
        for key in ("logo_url", "hero_banner_url"):
            val = raw_branding.get(key)
            base["branding"][key] = val.strip() if isinstance(val, str) and val.strip() else None
        raw_promos = raw_branding.get("promo_banners")
        if isinstance(raw_promos, list):
            cleaned_promos = []
            for idx, item in enumerate(raw_promos[:5], start=1):
                if not isinstance(item, dict):
                    continue
                title = str(item.get("title") or "").strip() or f"Aksiya #{idx}"
                banner: dict[str, Any] = {
                    "id": item.get("id") if isinstance(item.get("id"), int) else idx,
                    "title": title[:120],
                }
                img = item.get("image_url")
                if isinstance(img, str) and img.strip():
                    banner["image_url"] = img.strip()
                link_id = item.get("link_category_id")
                if isinstance(link_id, int):
                    banner["link_category_id"] = link_id
                cleaned_promos.append(banner)
            base["branding"]["promo_banners"] = cleaned_promos

    raw_texts = raw.get("texts")
    if isinstance(raw_texts, dict):
        for key in (
            "hero_title",
            "hero_subtitle",
            "announcement",
            "add_to_cart_label",
            "checkout_label",
            "footer_note",
            "about_text",
            "contact_phone",
            "telegram_url",
            "instagram_url",
        ):
            if key in raw_texts:
                val = raw_texts.get(key)
                base["texts"][key] = val.strip() if isinstance(val, str) and val.strip() else None
        if not base["texts"].get("add_to_cart_label"):
            base["texts"]["add_to_cart_label"] = "Savatga"
        if not base["texts"].get("checkout_label"):
            base["texts"]["checkout_label"] = "Buyurtma berish"
        raw_faqs = raw_texts.get("faqs")
        if isinstance(raw_faqs, list):
            cleaned_faqs: list[dict[str, str]] = []
            for item in raw_faqs[:12]:
                if not isinstance(item, dict):
                    continue
                q = str(item.get("q") or "").strip()
                a = str(item.get("a") or "").strip()
                if q and a:
                    cleaned_faqs.append({"q": q[:240], "a": a[:1000]})
            base["texts"]["faqs"] = cleaned_faqs

    base["blocks"] = normalize_blocks(raw.get("blocks"))
    block_sections = [block_section_id(b) for b in base["blocks"]]
    valid_sections = {*_VALID_SECTIONS, *block_sections}

    raw_order = raw.get("sections_order")
    if isinstance(raw_order, list):
        order: list[str] = []
        for s in raw_order:
            if isinstance(s, str) and s in valid_sections and s not in order:
                order.append(s)
        for s in _VALID_SECTIONS:
            if s not in order:
                if s == "info" and "footer" in order:
                    order.insert(order.index("footer"), s)
                else:
                    order.append(s)
        base["sections_order"] = order

    order = base["sections_order"]
    pages = normalize_pages(raw.get("pages"), set(block_sections) - set(order))
    base["pages"] = pages
    page_ids = {p["id"] for p in pages}
    for block in base["blocks"]:
        if block.get("link_page_id") not in page_ids:
            block.pop("link_page_id", None)

    # Hech qaysi sahifada ko'rsatilmagan blok yo'qolib qolmasin — bosh sahifada "info"dan oldin turadi
    placed = {*order, *(s for p in pages for s in p["sections_order"])}
    for s in block_sections:
        if s not in placed:
            order.insert(order.index("info"), s)

    raw_hidden = raw.get("sections_hidden")
    if isinstance(raw_hidden, list):
        hidden: list[str] = []
        for s in raw_hidden:
            if isinstance(s, str) and s in order and s not in hidden:
                hidden.append(s)
        base["sections_hidden"] = hidden

    return base


def _slugify(value: str) -> str:
    cleaned = re.sub(r"['‘’`ʻ]+", "", value.lower())
    slug = re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")
    return slug or f"shop-{uuid.uuid4().hex[:6]}"


async def _get_owned_shop(db: AsyncSession, slug: str, user: User) -> Shop:
    res = await db.execute(select(Shop).where(Shop.slug == slug))
    shop = res.scalar_one_or_none()
    if shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    await enforce_shop_active_or_joined(db, shop.id)
    if shop.owner_id != user.id:
        raise HTTPException(status_code=403, detail="Siz bu do'konning egasi emassiz")
    return shop


async def _get_shop_with_access(
    db: AsyncSession,
    slug: str,
    user: User,
    allowed_roles: tuple[str, ...] = ("owner",),
) -> tuple[Shop, str]:
    res = await db.execute(select(Shop).where(Shop.slug == slug))
    shop = res.scalar_one_or_none()
    if shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    await enforce_shop_active_or_joined(db, shop.id)
    if shop.owner_id == user.id:
        return shop, "owner"
    if any(r in allowed_roles for r in ("manager", "operator")):
        staff_res = await db.execute(
            select(ShopStaff).where(ShopStaff.shop_id == shop.id, ShopStaff.user_id == user.id)
        )
        staff = staff_res.scalar_one_or_none()
        if staff is not None and staff.role in allowed_roles:
            return shop, staff.role
    raise HTTPException(status_code=403, detail="Sizda bu amal uchun ruxsat yo'q")


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


async def _evaluate_promocode(
    db: AsyncSession,
    shop_id: int,
    raw_code: str,
    subtotal: Decimal,
    lock: bool = False,
) -> tuple[Optional[ShopPromocode], Decimal, str]:
    code = raw_code.strip().upper()
    if not code:
        return None, Decimal("0.00"), "Promo-kod kiritilmagan"
    stmt = select(ShopPromocode).where(
        ShopPromocode.shop_id == shop_id,
        ShopPromocode.code == code,
    )
    if lock:
        stmt = stmt.with_for_update()
    promo = (await db.execute(stmt)).scalar_one_or_none()
    if promo is None or not promo.is_active:
        return None, Decimal("0.00"), "Promo-kod topilmadi yoki faol emas"
    now = utcnow()
    exp = _ensure_utc(promo.expires_at)
    if exp is not None and exp <= now:
        return None, Decimal("0.00"), "Promo-kod muddati tugagan"
    if promo.max_uses is not None and promo.uses_count >= promo.max_uses:
        return None, Decimal("0.00"), "Promo-koddan foydalanish limiti tugagan"
    if subtotal < Decimal(promo.min_order_amount):
        return (
            None,
            Decimal("0.00"),
            f"Minimal buyurtma summasi: {int(promo.min_order_amount):,} so'm",
        )
    if promo.discount_type == "percent":
        discount = (subtotal * Decimal(promo.discount_value) / Decimal("100")).quantize(Decimal("0.01"))
    else:
        discount = Decimal(promo.discount_value)
    discount = min(discount, subtotal)
    if discount < Decimal("0.00"):
        discount = Decimal("0.00")
    return promo, discount, f"Chegirma qo'llandi: -{int(discount):,} so'm"


@router.get("/catalog", response_model=list[ShopOut])
async def list_public_catalog(
    region: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    category_type: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Shop).where(Shop.is_public.is_(True))
    if region:
        stmt = stmt.where(Shop.region == region)
    if district:
        stmt = stmt.where(Shop.district == district)
    if category_type:
        stmt = stmt.where(Shop.category_type == category_type)
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Shop.name.ilike(pattern), Shop.category_type.ilike(pattern)))
    stmt = stmt.order_by(Shop.created_at.desc())
    res = await db.execute(stmt)
    shops = list(res.scalars().all())
    active_ids = await filter_active_shop_ids(db, [s.id for s in shops])
    return [s for s in shops if s.id in active_ids]


@router.get("/my-shops", response_model=list[ShopOut])
async def list_my_shops(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    owned_res = await db.execute(
        select(Shop).where(Shop.owner_id == user.id).order_by(Shop.created_at.desc())
    )
    out: list[ShopOut] = []
    seen_ids: set[int] = set()
    for s in owned_res.scalars().all():
        dto = ShopOut.model_validate(s)
        dto.access_role = "owner"
        out.append(dto)
        seen_ids.add(s.id)

    staff_res = await db.execute(
        select(ShopStaff, Shop)
        .join(Shop, Shop.id == ShopStaff.shop_id)
        .where(ShopStaff.user_id == user.id)
        .order_by(Shop.created_at.desc())
    )
    for st, s in staff_res.all():
        if s.id in seen_ids:
            continue
        dto = ShopOut.model_validate(s)
        dto.access_role = st.role
        out.append(dto)
        seen_ids.add(s.id)
    return out


@router.post("/shops", response_model=ShopOut, status_code=status.HTTP_201_CREATED)
async def create_shop(
    payload: ShopCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    base_slug = _slugify(payload.slug or payload.name)
    slug = base_slug
    existing = await db.execute(select(Shop.id).where(Shop.slug == slug))
    if existing.scalar_one_or_none() is not None:
        slug = f"{base_slug}-{uuid.uuid4().hex[:4]}"

    theme = default_theme_config()
    theme["texts"]["hero_title"] = payload.name

    normalized_region = normalize_region(payload.region)
    normalized_district = normalize_district(normalized_region, payload.district)

    for attempts_left in (4, 3, 2, 1, 0):
        shop = Shop(
            owner_id=user.id,
            slug=slug,
            name=payload.name.strip(),
            is_public=payload.is_public,
            region=normalized_region,
            district=normalized_district,
            category_type=payload.category_type.strip(),
            channel_id=payload.channel_id,
            theme_config=theme,
        )
        try:
            async with db.begin_nested():
                db.add(shop)
            break
        except IntegrityError:
            # Tekshiruv bilan yozish orasida shu nomli boshqa do'kon ochilib ulgurgan
            if not attempts_left:
                raise
            slug = f"{base_slug}-{uuid.uuid4().hex[:4]}"

    await create_initial_trial(db, user.id, "shop", shop.id)
    await db.commit()
    await db.refresh(shop)
    return shop


@router.get("/shops/{slug}", response_model=StorefrontResponse)
async def get_storefront(
    slug: str,
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Shop).where(Shop.slug == slug))
    shop = res.scalar_one_or_none()
    if shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    if user is None or user.id != shop.owner_id:
        await enforce_shop_active_or_joined(db, shop.id)
    await apply_due_deals(db, shop.id)

    cats_res = await db.execute(
        select(ShopCategory)
        .where(ShopCategory.shop_id == shop.id)
        .order_by(ShopCategory.sort_order, ShopCategory.id)
    )
    prods_res = await db.execute(
        select(ShopProduct)
        .where(ShopProduct.shop_id == shop.id)
        .order_by(ShopProduct.sort_order, ShopProduct.id)
    )
    plan, sub = await get_effective_plan(db, "shop", shop.id)
    show_deals = await deals_enabled(db, shop.id)

    return StorefrontResponse(
        shop=ShopOut.model_validate(shop),
        categories=[CategoryOut.model_validate(c) for c in cats_res.scalars().all()],
        products=[product_out(p, show_deals) for p in prods_res.scalars().all()],
        effective_plan=plan,
        trial_ends_at=sub.trial_ends_at if sub else None,
        joined_at=sub.joined_at if sub else None,
        pro_ends_at=sub.pro_ends_at if sub else None,
    )


@router.delete("/shops/{slug}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_shop(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Shop).where(Shop.slug == slug))
    shop = res.scalar_one_or_none()
    if shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")
    if shop.owner_id != user.id:
        raise HTTPException(status_code=403, detail="Siz bu do'konning egasi emassiz")
    await db.execute(
        delete(Subscription).where(Subscription.module == "shop", Subscription.target_id == shop.id)
    )
    await db.execute(
        delete(CustomBot).where(CustomBot.target_type == "shop", CustomBot.target_id == shop.id)
    )
    await db.delete(shop)
    await db.commit()


@router.patch("/shops/{slug}", response_model=ShopOut)
async def update_shop(
    slug: str,
    payload: ShopUpdateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    updates = payload.model_dump(exclude_unset=True)
    for str_field in ("name", "region", "district", "category_type"):
        if str_field in updates and updates[str_field] is not None:
            cleaned = str(updates[str_field]).strip()
            if len(cleaned) < 2:
                raise HTTPException(
                    status_code=400,
                    detail="Do'kon nomi, viloyat, tuman va soha kamida 2 ta belgidan iborat bo'lishi kerak",
                )
            updates[str_field] = cleaned
    if "region" in updates and updates["region"] is not None:
        updates["region"] = normalize_region(updates["region"])
    if "district" in updates and updates["district"] is not None:
        target_region = updates.get("region") or shop.region
        updates["district"] = normalize_district(target_region, updates["district"])
    if "channel_id" in updates:
        ch = updates["channel_id"]
        updates["channel_id"] = ch.strip() if isinstance(ch, str) and ch.strip() else None
    if "payment_card_number" in updates:
        cn = updates["payment_card_number"]
        updates["payment_card_number"] = cn.strip() if isinstance(cn, str) and cn.strip() else None
    if "payment_card_holder" in updates:
        cholder = updates["payment_card_holder"]
        updates["payment_card_holder"] = cholder.strip() if isinstance(cholder, str) and cholder.strip() else None

    for field, value in updates.items():
        setattr(shop, field, value)

    if not shop.payment_cash_enabled and not shop.payment_card_enabled:
        raise HTTPException(
            status_code=400,
            detail="Kamida bitta to'lov usuli (naqd yoki karta) yoqilgan bo'lishi kerak",
        )
    if shop.payment_card_enabled and not (shop.payment_card_number or "").strip():
        raise HTTPException(
            status_code=400,
            detail="Kartaga o'tkazma yoqilganda karta raqami kiritilishi shart",
        )
    wh = shop.work_hours_json
    if isinstance(wh, dict) and wh.get("enabled"):
        if not wh.get("open") or not wh.get("close"):
            raise HTTPException(status_code=400, detail="Ochilish va yopilish vaqtini kiriting")
        days = wh.get("days")
        if not isinstance(days, list) or len(days) == 0:
            raise HTTPException(status_code=400, detail="Kamida bitta ish kunini tanlang")

    await db.commit()
    await db.refresh(shop)
    return shop


@router.post("/shops/{slug}/channel/test", response_model=ChannelTestOut)
async def test_shop_channel(
    slug: str,
    payload: ChannelTestIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    await check_rate_limit(f"channel_test:{shop.id}", limit=5, window_seconds=600)
    ok, message = await check_shop_channel(db, shop, payload.channel_id.strip())
    return ChannelTestOut(ok=ok, message=message)


@router.put("/shops/{slug}/theme", response_model=ShopOut)
async def update_shop_theme(
    slug: str,
    payload: ThemeConfigUpdateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    new_config = _normalize_theme_config(payload.theme_config)
    if new_config != _normalize_theme_config(shop.theme_config):
        shop.theme_rev = Shop.theme_rev + 1
    shop.theme_config = new_config
    await db.commit()
    await db.refresh(shop)
    return shop


@router.post("/shops/{slug}/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
async def create_category(
    slug: str,
    payload: CategoryIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    cat = ShopCategory(
        shop_id=shop.id,
        name=payload.name.strip(),
        emoji=payload.emoji,
        sort_order=payload.sort_order,
    )
    db.add(cat)
    await db.commit()
    await db.refresh(cat)
    return cat


@router.delete("/shops/{slug}/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(
    slug: str,
    category_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    res = await db.execute(
        select(ShopCategory).where(
            ShopCategory.id == category_id, ShopCategory.shop_id == shop.id
        )
    )
    cat = res.scalar_one_or_none()
    if cat is None:
        raise HTTPException(status_code=404, detail="Kategoriya topilmadi")
    await db.execute(
        update(ShopProduct)
        .where(ShopProduct.shop_id == shop.id, ShopProduct.category_id == category_id)
        .values(category_id=None)
    )
    if isinstance(shop.theme_config, dict):
        theme_copy = _normalize_theme_config(shop.theme_config)
        promos = theme_copy["branding"].get("promo_banners", [])
        cleaned = [
            {k: v for k, v in b.items() if not (k == "link_category_id" and v == category_id)}
            for b in promos
        ]
        theme_copy["branding"]["promo_banners"] = cleaned
        for block in theme_copy["blocks"]:
            if block.get("link_category_id") == category_id:
                del block["link_category_id"]
        shop.theme_config = theme_copy
    await db.delete(cat)
    await db.commit()


_MAX_PRODUCT_IMAGES = 5


def _normalize_product_images(
    image_url: Optional[str],
    image_urls: Optional[list[str]],
) -> tuple[Optional[str], list[str]]:
    cleaned: list[str] = []
    if isinstance(image_urls, list):
        for raw in image_urls:
            if isinstance(raw, str):
                u = raw.strip()
                if u and u not in cleaned:
                    cleaned.append(u)
            if len(cleaned) >= _MAX_PRODUCT_IMAGES:
                break
    primary = image_url.strip() if isinstance(image_url, str) and image_url.strip() else None
    if primary and primary not in cleaned:
        cleaned = [primary, *cleaned][:_MAX_PRODUCT_IMAGES]
    final_primary = cleaned[0] if cleaned else None
    return final_primary, cleaned


@router.post("/shops/{slug}/products", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
async def create_product(
    slug: str,
    payload: ProductCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    await enforce_shop_product_limit(db, shop.id)

    if payload.category_id is not None:
        cat_res = await db.execute(
            select(ShopCategory).where(
                ShopCategory.id == payload.category_id, ShopCategory.shop_id == shop.id
            )
        )
        if cat_res.scalar_one_or_none() is None:
            raise HTTPException(status_code=400, detail="Kategoriya ushbu do'konga tegishli emas")

    if payload.compare_at_price is not None and payload.compare_at_price <= payload.price:
        raise HTTPException(
            status_code=400,
            detail="Eski narx (chegirmagacha) joriy narxdan katta bo'lishi kerak",
        )

    deal = await resolve_deal(
        db, shop.id, payload.model_dump(), has_discount=payload.compare_at_price is not None
    )
    primary_img, gallery_imgs = _normalize_product_images(payload.image_url, payload.image_urls)

    product = ShopProduct(
        shop_id=shop.id,
        category_id=payload.category_id,
        name=payload.name.strip(),
        description=payload.description,
        price=payload.price,
        compare_at_price=payload.compare_at_price,
        unit=payload.unit,
        image_url=primary_img,
        image_urls=gallery_imgs,
        emoji=payload.emoji,
        is_available=payload.is_available,
        sort_order=payload.sort_order,
        **deal,
    )
    db.add(product)
    await db.commit()
    await db.refresh(product)
    return product_out(product, await deals_enabled(db, shop.id))


@router.patch("/shops/{slug}/products/{product_id}", response_model=ProductOut)
async def update_product(
    slug: str,
    product_id: int,
    payload: ProductUpdateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop, role = await _get_shop_with_access(db, slug, user, allowed_roles=("owner", "manager", "operator"))
    await apply_due_deals(db, shop.id)
    res = await db.execute(
        select(ShopProduct).where(ShopProduct.id == product_id, ShopProduct.shop_id == shop.id)
    )
    product = res.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")

    updates = payload.model_dump(exclude_unset=True)
    if role == "operator":
        forbidden = set(updates.keys()) - {"is_available"}
        if forbidden:
            raise HTTPException(
                status_code=403,
                detail="Operator faqat mahsulot mavjudligini (stop-list) o'zgartira oladi",
            )
    if "category_id" in updates and updates["category_id"] is not None:
        cat_res = await db.execute(
            select(ShopCategory).where(
                ShopCategory.id == updates["category_id"], ShopCategory.shop_id == shop.id
            )
        )
        if cat_res.scalar_one_or_none() is None:
            raise HTTPException(status_code=400, detail="Kategoriya ushbu do'konga tegishli emas")

    new_price = updates.get("price", product.price)
    new_compare = updates.get("compare_at_price", product.compare_at_price)
    if new_compare is not None and Decimal(new_compare) <= Decimal(new_price):
        if "compare_at_price" in updates:
            raise HTTPException(
                status_code=400,
                detail="Eski narx (chegirmagacha) joriy narxdan katta bo'lishi kerak",
            )
        updates["compare_at_price"] = new_compare = None
    updates |= await resolve_deal(
        db, shop.id, updates, has_discount=new_compare is not None, current=product
    )
    show_deals = await deals_enabled(db, shop.id)
    if (
        show_deals
        and updates.get("is_available")
        and is_expired(updates.get("expires_on", product.expires_on))
    ):
        raise HTTPException(status_code=400, detail=EXPIRED_MESSAGE)

    if "image_urls" in updates or "image_url" in updates:
        raw_urls = updates.get("image_urls") if "image_urls" in updates else None
        raw_primary = updates.get("image_url") if "image_url" in updates else None
        if "image_urls" in updates:
            primary_img, gallery_imgs = _normalize_product_images(raw_primary, raw_urls)
        else:
            primary_img, gallery_imgs = _normalize_product_images(raw_primary, None)
        updates["image_url"] = primary_img
        updates["image_urls"] = gallery_imgs

    for field, value in updates.items():
        setattr(product, field, value)
    await db.commit()
    await db.refresh(product)
    return product_out(product, show_deals)


@router.delete("/shops/{slug}/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_product(
    slug: str,
    product_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    res = await db.execute(
        select(ShopProduct).where(ShopProduct.id == product_id, ShopProduct.shop_id == shop.id)
    )
    product = res.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="Mahsulot topilmadi")
    await db.delete(product)
    await db.commit()


@router.post("/shops/{slug}/orders", response_model=OrderCreatedOut, status_code=status.HTTP_201_CREATED)
async def create_order(
    slug: str,
    payload: OrderCreateIn,
    request: Request,
    background: BackgroundTasks,
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    shop_res = await db.execute(select(Shop).where(Shop.slug == slug))
    shop = shop_res.scalar_one_or_none()
    if shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    await enforce_shop_active_or_joined(db, shop.id)

    rl_actor = user.id if user else payload.customer_phone.strip()
    await check_rate_limit(f"order:{shop.id}:{rl_actor}", limit=3, window_seconds=60)
    if user is None:
        # Telefon raqamini har safar o'zgartirib yuborish oson, IP manzilni esa qiyin
        await limit_by_ip(request, f"guest-order:{shop.id}", GUEST_ORDER_LIMITS)

    if payload.payment_receipt_url and not is_stored_receipt(payload.payment_receipt_url):
        raise HTTPException(status_code=400, detail="Chek rasmini qaytadan yuklang")
    if payload.payment_method == "cash" and not shop.payment_cash_enabled:
        raise HTTPException(status_code=400, detail="Bu do'konda naqd to'lov yoqilmagan")
    if payload.payment_method == "card" and not shop.payment_card_enabled:
        raise HTTPException(status_code=400, detail="Bu do'konda kartaga o'tkazma yoqilmagan")
    if payload.pickup_type == "delivery" and not (
        payload.address or (payload.latitude is not None and payload.longitude is not None)
    ):
        raise HTTPException(status_code=400, detail="Yetkazib berish uchun manzil yoki lokatsiya kerak")

    if shop.min_prep_hours and shop.min_prep_hours > 0 and payload.delivery_time:
        raw_dt = payload.delivery_time.strip()
        try:
            tashkent_tz = ZoneInfo("Asia/Tashkent")
            requested_dt = datetime.fromisoformat(raw_dt.replace("Z", "+00:00"))
            if requested_dt.tzinfo is None:
                requested_dt = requested_dt.replace(tzinfo=tashkent_tz)
            else:
                requested_dt = requested_dt.astimezone(tashkent_tz)
            earliest_dt = datetime.now(tashkent_tz) + timedelta(hours=shop.min_prep_hours) - timedelta(minutes=2)
            if requested_dt < earliest_dt:
                raise HTTPException(
                    status_code=400,
                    detail=f"Yetkazish/olib ketish vaqti kamida {shop.min_prep_hours} soat oldin bo'lishi kerak",
                )
        except ValueError:
            pass

    await apply_due_deals(db, shop.id)
    show_deals = await deals_enabled(db, shop.id)
    product_ids = [item.product_id for item in payload.items]
    prod_res = await db.execute(
        select(ShopProduct).where(
            ShopProduct.shop_id == shop.id,
            ShopProduct.id.in_(product_ids),
        )
    )
    products_by_id = {p.id: p for p in prod_res.scalars().all()}

    order_items: list[ShopOrderItem] = []
    subtotal_amount = Decimal("0.00")

    for req_item in payload.items:
        product = products_by_id.get(req_item.product_id)
        if product is None:
            raise HTTPException(
                status_code=400,
                detail=f"Mahsulot #{req_item.product_id} ushbu do'konda topilmadi",
            )
        if not product.is_available:
            raise HTTPException(
                status_code=400,
                detail=f"'{product.name}' hozir tugagan (stop-list)",
            )
        unit_price = Decimal(product.price)
        if (
            show_deals
            and req_item.expected_price is not None
            and unit_price > req_item.expected_price
        ):
            raise HTTPException(
                status_code=409,
                detail=f"'{product.name}' narxi o'zgardi: endi {format_som(unit_price)}. Savatni tekshirib, qayta yuboring",
            )
        line_total = unit_price * req_item.quantity
        subtotal_amount += line_total
        order_items.append(
            ShopOrderItem(
                product_id=product.id,
                product_name=product.name,
                unit=product.unit,
                unit_price=unit_price,
                quantity=req_item.quantity,
                line_total=line_total,
                discount_info=describe_deal(product) if show_deals else None,
            )
        )

    discount_amount = Decimal("0.00")
    applied_promo: Optional[ShopPromocode] = None
    promocode_code: Optional[str] = None
    if payload.promocode and payload.promocode.strip():
        applied_promo, discount_amount, promo_msg = await _evaluate_promocode(
            db, shop.id, payload.promocode, subtotal_amount, lock=True
        )
        if applied_promo is None:
            raise HTTPException(status_code=400, detail=promo_msg)
        promocode_code = applied_promo.code
        applied_promo.uses_count += 1

    delivery_fee = Decimal("0.00")
    shop_delivery_fee = Decimal(shop.delivery_fee or 0)
    if payload.pickup_type == "delivery" and shop_delivery_fee > 0:
        threshold = shop.free_delivery_threshold
        if threshold is not None and Decimal(threshold) > 0 and subtotal_amount >= Decimal(threshold):
            delivery_fee = Decimal("0.00")
        else:
            delivery_fee = shop_delivery_fee

    total_amount = max(Decimal("0.00"), subtotal_amount - discount_amount + delivery_fee)

    shop_lock_res = await db.execute(
        select(Shop)
        .where(Shop.id == shop.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    locked_shop = shop_lock_res.scalar_one()
    next_number = max(int(locked_shop.last_order_number or 100), 100) + 1
    locked_shop.last_order_number = next_number

    # Telegramdagi xaridorga holat xabar bo'lib boradi, domendagi xaridorga esa havola beriladi
    needs_link = user is None and await is_open_site(db, request.url.hostname or "")

    order = ShopOrder(
        public_token=secrets.token_urlsafe(16) if needs_link else None,
        shop_id=shop.id,
        customer_id=user.id if user else None,
        order_number=next_number,
        subtotal_amount=subtotal_amount,
        delivery_fee=delivery_fee,
        discount_amount=discount_amount,
        promocode_code=promocode_code,
        total_amount=total_amount,
        pickup_type=payload.pickup_type,
        address=payload.address,
        latitude=payload.latitude,
        longitude=payload.longitude,
        delivery_time=payload.delivery_time,
        payment_method=payload.payment_method,
        customer_name=payload.customer_name.strip(),
        customer_phone=payload.customer_phone.strip(),
        note=payload.note,
        payment_receipt_url=payload.payment_receipt_url,
        status="new",
        items=order_items,
    )
    db.add(order)
    await db.commit()
    await db.refresh(order)

    # Xaridor telefon raqamini keyingi buyurtmalar uchun saqlab qo'yamiz
    if user is not None and not user.phone:
        user.phone = payload.customer_phone.strip()
        await db.commit()

    # Javobdan keyin yuboriladi: Telegram sekin yoki o'chgan bo'lsa ham buyurtma qabul qilinadi.
    # Yetib bormagan chekni worker qayta yuboradi (resend_undelivered_receipts).
    background.add_task(deliver_order_receipt, order.id)

    res_loaded = await db.execute(
        select(ShopOrder)
        .options(selectinload(ShopOrder.items))
        .where(ShopOrder.id == order.id)
    )
    created = res_loaded.scalar_one()
    # Fondagi chek yuborish tugaguncha FastAPI sessiyani yopmaydi. Ulanish shu yerda qaytarilmasa,
    # bir vaqtda kelgan buyurtmalar hamma ulanishni band qilib, server qotib qoladi
    await db.close()
    return created


@router.get("/orders/track/{token}", response_model=OrderTrackOut)
async def track_order(token: str, db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(ShopOrder)
        .options(selectinload(ShopOrder.items))
        .where(ShopOrder.public_token == token)
    )
    order = res.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi. Havolani tekshiring.")
    return order


@router.get("/shops/{slug}/orders", response_model=list[OrderOut])
async def list_shop_orders(
    slug: str,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop, _ = await _get_shop_with_access(db, slug, user, allowed_roles=("owner", "manager", "operator"))
    stmt = (
        select(ShopOrder)
        .options(selectinload(ShopOrder.items))
        .where(ShopOrder.shop_id == shop.id)
    )
    if status_filter:
        stmt = stmt.where(ShopOrder.status == status_filter)
    stmt = stmt.order_by(ShopOrder.created_at.desc())
    res = await db.execute(stmt)
    return list(res.scalars().all())


@router.get("/my-orders", response_model=list[OrderOut])
async def list_my_orders(
    user: User = Depends(get_buyer_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(ShopOrder)
        .options(selectinload(ShopOrder.items), selectinload(ShopOrder.shop))
        .where(ShopOrder.customer_id == user.id)
        .order_by(ShopOrder.created_at.desc())
        .limit(50)
    )
    orders = list(res.scalars().all())
    out: list[OrderOut] = []
    for o in orders:
        dto = OrderOut.model_validate(o)
        if o.shop is not None:
            dto.shop_name = o.shop.name
            dto.shop_slug = o.shop.slug
        out.append(dto)
    return out


@router.patch("/shops/{slug}/orders/{order_id}/status", response_model=OrderOut)
async def update_order_status(
    slug: str,
    order_id: int,
    payload: OrderStatusUpdateIn,
    background: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop, _ = await _get_shop_with_access(db, slug, user, allowed_roles=("owner", "manager", "operator"))
    res = await db.execute(
        select(ShopOrder)
        .options(selectinload(ShopOrder.items))
        .where(ShopOrder.id == order_id, ShopOrder.shop_id == shop.id)
        .with_for_update()
    )
    order = res.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")

    if set_order_status(order, payload.status):
        await db.commit()
        background.add_task(publish_order_status, order.id)
    return order


@router.get("/shops/{slug}/analytics", response_model=ShopAnalyticsOut)
async def get_shop_analytics(
    slug: str,
    period: Literal["7d", "30d"] = Query(default="7d"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop, _ = await _get_shop_with_access(db, slug, user, allowed_roles=("owner", "manager"))
    days = 7 if period == "7d" else 30
    tz = ZoneInfo("Asia/Tashkent")
    now_local = datetime.now(tz)
    start_local = (now_local - timedelta(days=days - 1)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    start_utc = start_local.astimezone(timezone.utc)

    res = await db.execute(
        select(ShopOrder)
        .options(selectinload(ShopOrder.items))
        .where(ShopOrder.shop_id == shop.id, ShopOrder.created_at >= start_utc)
        .order_by(ShopOrder.created_at.asc())
    )
    orders = list(res.scalars().all())

    daily_map: dict[str, dict[str, Any]] = {}
    for offset in range(days):
        d = (start_local + timedelta(days=offset)).date().isoformat()
        daily_map[d] = {"orders_count": 0, "revenue": Decimal("0.00")}

    total_revenue = Decimal("0.00")
    completed_count = 0
    cancelled_count = 0
    non_cancelled_count = 0
    prod_agg: dict[tuple[Optional[int], str], dict[str, Any]] = {}

    for o in orders:
        created_utc = _ensure_utc(o.created_at) or utcnow()
        day_key = created_utc.astimezone(tz).date().isoformat()
        if day_key in daily_map:
            daily_map[day_key]["orders_count"] += 1

        if o.status == "cancelled":
            cancelled_count += 1
            continue

        non_cancelled_count += 1
        if o.status == "completed":
            completed_count += 1
        amt = Decimal(o.total_amount)
        total_revenue += amt
        if day_key in daily_map:
            daily_map[day_key]["revenue"] += amt

        for it in o.items:
            key = (it.product_id, it.product_name)
            if key not in prod_agg:
                prod_agg[key] = {
                    "product_id": it.product_id,
                    "product_name": it.product_name,
                    "quantity": 0,
                    "revenue": Decimal("0.00"),
                }
            prod_agg[key]["quantity"] += int(it.quantity)
            prod_agg[key]["revenue"] += Decimal(it.line_total)

    orders_count = len(orders)
    cancelled_rate = round((cancelled_count / orders_count) * 100.0, 1) if orders_count > 0 else 0.0
    average_check = (
        (total_revenue / non_cancelled_count).quantize(Decimal("0.01"))
        if non_cancelled_count > 0
        else Decimal("0.00")
    )

    top_products = [
        AnalyticsTopProduct(**v)
        for v in sorted(prod_agg.values(), key=lambda x: (x["revenue"], x["quantity"]), reverse=True)[:10]
    ]
    daily = [
        AnalyticsDailyPoint(date=d, orders_count=vals["orders_count"], revenue=vals["revenue"])
        for d, vals in daily_map.items()
    ]

    return ShopAnalyticsOut(
        period=period,
        total_revenue=total_revenue,
        orders_count=orders_count,
        completed_orders_count=completed_count,
        cancelled_orders_count=cancelled_count,
        cancelled_rate=cancelled_rate,
        average_check=average_check,
        daily=daily,
        top_products=top_products,
    )


@router.get("/shops/{slug}/promocodes", response_model=list[PromocodeOut])
async def list_promocodes(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop, _ = await _get_shop_with_access(db, slug, user, allowed_roles=("owner", "manager"))
    res = await db.execute(
        select(ShopPromocode)
        .where(ShopPromocode.shop_id == shop.id)
        .order_by(ShopPromocode.created_at.desc())
    )
    return list(res.scalars().all())


@router.post("/shops/{slug}/promocodes", response_model=PromocodeOut, status_code=status.HTTP_201_CREATED)
async def create_promocode(
    slug: str,
    payload: PromocodeCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    code = payload.code.strip().upper()
    if not re.match(r"^[A-Z0-9_-]{2,64}$", code):
        raise HTTPException(
            status_code=400,
            detail="Promo-kod faqat harflar, raqamlar, '-' va '_' belgilaridan iborat bo'lishi kerak",
        )
    if payload.discount_type == "percent" and payload.discount_value > Decimal("100"):
        raise HTTPException(status_code=400, detail="Foizli chegirma 100% dan oshmasligi kerak")

    existing = (
        await db.execute(
            select(ShopPromocode).where(ShopPromocode.shop_id == shop.id, ShopPromocode.code == code)
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(status_code=409, detail="Bu promo-kod allaqachon mavjud")

    promo = ShopPromocode(
        shop_id=shop.id,
        code=code,
        discount_type=payload.discount_type,
        discount_value=payload.discount_value,
        min_order_amount=payload.min_order_amount,
        max_uses=payload.max_uses,
        expires_at=payload.expires_at,
        is_active=payload.is_active,
    )
    db.add(promo)
    await db.commit()
    await db.refresh(promo)
    return promo


@router.patch("/shops/{slug}/promocodes/{promo_id}", response_model=PromocodeOut)
async def update_promocode(
    slug: str,
    promo_id: int,
    payload: PromocodeUpdateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    promo = (
        await db.execute(
            select(ShopPromocode).where(ShopPromocode.id == promo_id, ShopPromocode.shop_id == shop.id)
        )
    ).scalar_one_or_none()
    if promo is None:
        raise HTTPException(status_code=404, detail="Promo-kod topilmadi")

    updates = payload.model_dump(exclude_unset=True)
    new_type = updates.get("discount_type", promo.discount_type)
    new_val = updates.get("discount_value", promo.discount_value)
    if new_type == "percent" and Decimal(new_val) > Decimal("100"):
        raise HTTPException(status_code=400, detail="Foizli chegirma 100% dan oshmasligi kerak")
    for field, value in updates.items():
        setattr(promo, field, value)
    await db.commit()
    await db.refresh(promo)
    return promo


@router.delete("/shops/{slug}/promocodes/{promo_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_promocode(
    slug: str,
    promo_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    promo = (
        await db.execute(
            select(ShopPromocode).where(ShopPromocode.id == promo_id, ShopPromocode.shop_id == shop.id)
        )
    ).scalar_one_or_none()
    if promo is None:
        raise HTTPException(status_code=404, detail="Promo-kod topilmadi")
    await db.delete(promo)
    await db.commit()


@router.post("/shops/{slug}/promocodes/validate", response_model=PromocodeValidateOut)
async def validate_promocode(
    slug: str,
    payload: PromocodeValidateIn,
    db: AsyncSession = Depends(get_db),
):
    shop = (await db.execute(select(Shop).where(Shop.slug == slug))).scalar_one_or_none()
    if shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    await enforce_shop_active_or_joined(db, shop.id)
    promo, discount_amount, message = await _evaluate_promocode(
        db, shop.id, payload.code, payload.subtotal, lock=False
    )
    if promo is None:
        return PromocodeValidateOut(
            valid=False,
            code=payload.code.strip().upper(),
            discount_amount=Decimal("0.00"),
            message=message,
        )
    return PromocodeValidateOut(
        valid=True,
        code=promo.code,
        discount_type=promo.discount_type,
        discount_value=promo.discount_value,
        discount_amount=discount_amount,
        message=message,
    )


@router.get("/shops/{slug}/customers", response_model=list[ShopCustomerOut])
async def list_shop_customers(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop, _ = await _get_shop_with_access(db, slug, user, allowed_roles=("owner", "manager"))
    res = await db.execute(
        select(ShopOrder, User)
        .outerjoin(User, User.id == ShopOrder.customer_id)
        .where(ShopOrder.shop_id == shop.id)
        .order_by(ShopOrder.created_at.desc())
    )
    grouped: dict[str, dict[str, Any]] = {}
    for order, cust_user in res.all():
        key = f"u:{order.customer_id}" if order.customer_id else f"p:{order.customer_phone}"
        if key not in grouped:
            grouped[key] = {
                "user_id": order.customer_id,
                "telegram_id": cust_user.telegram_id if cust_user else None,
                "name": order.customer_name,
                "phone": order.customer_phone,
                "orders_count": 0,
                "total_spent": Decimal("0.00"),
                "last_order_at": order.created_at,
                "can_message": bool(cust_user and cust_user.telegram_id),
            }
        grouped[key]["orders_count"] += 1
        if order.status != "cancelled":
            grouped[key]["total_spent"] += Decimal(order.total_amount)
        if order.created_at > grouped[key]["last_order_at"]:
            grouped[key]["last_order_at"] = order.created_at

    items = sorted(grouped.values(), key=lambda x: (x["total_spent"], x["orders_count"]), reverse=True)
    return [ShopCustomerOut(**v) for v in items]


@router.post("/shops/{slug}/broadcast", response_model=BroadcastOut)
async def send_shop_broadcast(
    slug: str,
    payload: BroadcastIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    plan, _ = await get_effective_plan(db, "shop", shop.id)
    if plan == "unpaid":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Do'konning {settings.SHOP_TRIAL_DAYS} kunlik sinov muddati tugagan. "
                f"Avval {settings.SHOP_JOIN_FEE:,} so'mlik Qo'shilish to'lovini amalga oshiring."
            ),
        )
    if plan == "free":
        try:
            await check_rate_limit(
                f"broadcast_week:{shop.id}",
                limit=settings.FREE_BROADCAST_WEEKLY_LIMIT,
                window_seconds=7 * 24 * 3600,
            )
        except HTTPException:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=(
                    f"Bepul tarifda haftasiga {settings.FREE_BROADCAST_WEEKLY_LIMIT} marta xabarnoma (Broadcast) yuborish mumkin. "
                    f"Cheksiz yuborish uchun PRO tarifga ({settings.PRO_SHOP_MONTHLY_PRICE:,} so'm/oy) o'ting."
                ),
            )

    await check_rate_limit(f"broadcast:{shop.id}", limit=1, window_seconds=600)

    res = await db.execute(
        select(User.telegram_id)
        .join(ShopOrder, ShopOrder.customer_id == User.id)
        .where(ShopOrder.shop_id == shop.id)
        .distinct()
    )
    tg_ids = [row[0] for row in res.all() if row[0] and row[0] != user.telegram_id]
    total_recipients = len(tg_ids)
    if total_recipients == 0:
        return BroadcastOut(total_recipients=0, sent_count=0, failed_count=0)

    bot = await _get_sender_bot(db, "shop", shop.id)
    formatted = f"📢 <b>{html.escape(shop.name)}</b>\n\n{html.escape(payload.message.strip())}"

    if bot is None:
        # Dev muhitda haqiqiy BOT_TOKEN bo'lmaganda xavfsiz simulyatsiya
        return BroadcastOut(total_recipients=total_recipients, sent_count=total_recipients, failed_count=0)

    sent_count = 0
    failed_count = 0
    try:
        for tg_id in tg_ids:
            try:
                await bot.send_message(chat_id=tg_id, text=formatted)
                sent_count += 1
            except Exception:
                failed_count += 1
            await asyncio.sleep(0.05)
    finally:
        await bot.session.close()

    return BroadcastOut(
        total_recipients=total_recipients,
        sent_count=sent_count,
        failed_count=failed_count,
    )


@router.get("/shops/{slug}/staff", response_model=list[StaffOut])
async def list_shop_staff(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    res = await db.execute(
        select(ShopStaff, User)
        .join(User, User.id == ShopStaff.user_id)
        .where(ShopStaff.shop_id == shop.id)
        .order_by(ShopStaff.created_at.desc())
    )
    return [
        StaffOut(
            id=st.id,
            shop_id=st.shop_id,
            user_id=st.user_id,
            telegram_id=u.telegram_id,
            full_name=u.full_name,
            username=u.username,
            role=st.role,
            created_at=st.created_at,
        )
        for st, u in res.all()
    ]


@router.post("/shops/{slug}/staff", response_model=StaffOut, status_code=status.HTTP_201_CREATED)
async def add_shop_staff(
    slug: str,
    payload: StaffAddIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    target_user = (
        await db.execute(select(User).where(User.telegram_id == payload.telegram_id))
    ).scalar_one_or_none()
    if target_user is None:
        raise HTTPException(
            status_code=404,
            detail="Bu Telegram ID tizimda topilmadi. Xodim avval botga /start bosishi kerak.",
        )
    if target_user.id == shop.owner_id:
        raise HTTPException(status_code=400, detail="Do'kon egasini xodim sifatida qo'shish shart emas")

    existing = (
        await db.execute(
            select(ShopStaff).where(ShopStaff.shop_id == shop.id, ShopStaff.user_id == target_user.id)
        )
    ).scalar_one_or_none()
    if existing is not None:
        existing.role = payload.role
        await db.commit()
        await db.refresh(existing)
        st = existing
    else:
        st = ShopStaff(shop_id=shop.id, user_id=target_user.id, role=payload.role)
        db.add(st)
        await db.commit()
        await db.refresh(st)

    return StaffOut(
        id=st.id,
        shop_id=st.shop_id,
        user_id=st.user_id,
        telegram_id=target_user.telegram_id,
        full_name=target_user.full_name,
        username=target_user.username,
        role=st.role,
        created_at=st.created_at,
    )


@router.delete("/shops/{slug}/staff/{staff_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_shop_staff(
    slug: str,
    staff_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    st = (
        await db.execute(
            select(ShopStaff).where(ShopStaff.id == staff_id, ShopStaff.shop_id == shop.id)
        )
    ).scalar_one_or_none()
    if st is None:
        raise HTTPException(status_code=404, detail="Xodim topilmadi")
    await db.delete(st)
    await db.commit()
