import re
import uuid
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.redis import check_rate_limit
from app.core.security import get_current_user, get_optional_user
from app.db.session import get_db
from app.models.core import CustomBot, Subscription, User
from app.models.shop import (
    Shop,
    ShopCategory,
    ShopOrder,
    ShopOrderItem,
    ShopProduct,
    default_theme_config,
)
from app.schemas.shop import (
    CategoryIn,
    CategoryOut,
    OrderCreateIn,
    OrderOut,
    OrderStatusUpdateIn,
    ProductCreateIn,
    ProductOut,
    ProductUpdateIn,
    ShopCreateIn,
    ShopOut,
    ShopUpdateIn,
    StorefrontResponse,
    ThemeConfigUpdateIn,
)
from app.services.receipt import (
    notify_customer_order_status,
    send_order_receipt_to_channel,
    sync_channel_order_message,
)
from app.services.subscription import (
    create_initial_trial,
    enforce_shop_product_limit,
    get_effective_plan,
)

router = APIRouter(tags=["Modul A: Do'kon va Konstruktor"])


_VALID_SECTIONS = ("hero", "announcement", "promos", "categories", "products", "info", "footer")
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

    raw_order = raw.get("sections_order")
    if isinstance(raw_order, list):
        order: list[str] = []
        for s in raw_order:
            if isinstance(s, str) and s in _VALID_SECTIONS and s not in order:
                order.append(s)
        for s in _VALID_SECTIONS:
            if s not in order:
                if s == "info" and "footer" in order:
                    order.insert(order.index("footer"), s)
                else:
                    order.append(s)
        base["sections_order"] = order

    raw_hidden = raw.get("sections_hidden")
    if isinstance(raw_hidden, list):
        hidden: list[str] = []
        for s in raw_hidden:
            if isinstance(s, str) and s in _VALID_SECTIONS and s not in hidden:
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
    if shop.owner_id != user.id:
        raise HTTPException(status_code=403, detail="Siz bu do'konning egasi emassiz")
    return shop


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
    return list(res.scalars().all())


@router.get("/my-shops", response_model=list[ShopOut])
async def list_my_shops(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Shop).where(Shop.owner_id == user.id).order_by(Shop.created_at.desc())
    )
    return list(res.scalars().all())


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

    shop = Shop(
        owner_id=user.id,
        slug=slug,
        name=payload.name.strip(),
        is_public=payload.is_public,
        region=payload.region.strip(),
        district=payload.district.strip(),
        category_type=payload.category_type.strip(),
        channel_id=payload.channel_id,
        theme_config=theme,
    )
    db.add(shop)
    await db.flush()

    await create_initial_trial(db, user.id, "shop", shop.id)
    await db.commit()
    await db.refresh(shop)
    return shop


@router.get("/shops/{slug}", response_model=StorefrontResponse)
async def get_storefront(
    slug: str,
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(Shop).where(Shop.slug == slug))
    shop = res.scalar_one_or_none()
    if shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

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

    return StorefrontResponse(
        shop=ShopOut.model_validate(shop),
        categories=[CategoryOut.model_validate(c) for c in cats_res.scalars().all()],
        products=[ProductOut.model_validate(p) for p in prods_res.scalars().all()],
        effective_plan=plan,
        trial_ends_at=sub.trial_ends_at if sub else None,
        pro_ends_at=sub.pro_ends_at if sub else None,
    )


@router.delete("/shops/{slug}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_shop(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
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


@router.put("/shops/{slug}/theme", response_model=ShopOut)
async def update_shop_theme(
    slug: str,
    payload: ThemeConfigUpdateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    shop.theme_config = _normalize_theme_config(payload.theme_config)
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
        shop.theme_config = theme_copy
    await db.delete(cat)
    await db.commit()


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

    product = ShopProduct(
        shop_id=shop.id,
        category_id=payload.category_id,
        name=payload.name.strip(),
        description=payload.description,
        price=payload.price,
        unit=payload.unit,
        image_url=payload.image_url,
        emoji=payload.emoji,
        is_available=payload.is_available,
        sort_order=payload.sort_order,
    )
    db.add(product)
    await db.commit()
    await db.refresh(product)
    return product


@router.patch("/shops/{slug}/products/{product_id}", response_model=ProductOut)
async def update_product(
    slug: str,
    product_id: int,
    payload: ProductUpdateIn,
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

    updates = payload.model_dump(exclude_unset=True)
    if "category_id" in updates and updates["category_id"] is not None:
        cat_res = await db.execute(
            select(ShopCategory).where(
                ShopCategory.id == updates["category_id"], ShopCategory.shop_id == shop.id
            )
        )
        if cat_res.scalar_one_or_none() is None:
            raise HTTPException(status_code=400, detail="Kategoriya ushbu do'konga tegishli emas")

    for field, value in updates.items():
        setattr(product, field, value)
    await db.commit()
    await db.refresh(product)
    return product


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


@router.post("/shops/{slug}/orders", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
async def create_order(
    slug: str,
    payload: OrderCreateIn,
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    shop_res = await db.execute(select(Shop).where(Shop.slug == slug))
    shop = shop_res.scalar_one_or_none()
    if shop is None:
        raise HTTPException(status_code=404, detail="Do'kon topilmadi")

    rl_actor = user.id if user else payload.customer_phone.strip()
    await check_rate_limit(f"order:{shop.id}:{rl_actor}", limit=3, window_seconds=60)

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

    product_ids = [item.product_id for item in payload.items]
    prod_res = await db.execute(
        select(ShopProduct).where(
            ShopProduct.shop_id == shop.id,
            ShopProduct.id.in_(product_ids),
        )
    )
    products_by_id = {p.id: p for p in prod_res.scalars().all()}

    order_items: list[ShopOrderItem] = []
    total_amount = Decimal("0.00")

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
        line_total = unit_price * req_item.quantity
        total_amount += line_total
        order_items.append(
            ShopOrderItem(
                product_id=product.id,
                product_name=product.name,
                unit=product.unit,
                unit_price=unit_price,
                quantity=req_item.quantity,
                line_total=line_total,
            )
        )

    shop_lock_res = await db.execute(
        select(Shop)
        .where(Shop.id == shop.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    locked_shop = shop_lock_res.scalar_one()
    next_number = max(int(locked_shop.last_order_number or 100), 100) + 1
    locked_shop.last_order_number = next_number

    order = ShopOrder(
        shop_id=shop.id,
        customer_id=user.id if user else None,
        order_number=next_number,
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

    msg_id = await send_order_receipt_to_channel(db, shop, order, order_items)
    if msg_id is not None:
        order.channel_message_id = msg_id
        await db.commit()

    res_loaded = await db.execute(
        select(ShopOrder)
        .options(selectinload(ShopOrder.items))
        .where(ShopOrder.id == order.id)
    )
    return res_loaded.scalar_one()


@router.get("/shops/{slug}/orders", response_model=list[OrderOut])
async def list_shop_orders(
    slug: str,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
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
    user: User = Depends(get_current_user),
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
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    shop = await _get_owned_shop(db, slug, user)
    res = await db.execute(
        select(ShopOrder)
        .options(selectinload(ShopOrder.items))
        .where(ShopOrder.id == order_id, ShopOrder.shop_id == shop.id)
    )
    order = res.scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")

    order.status = payload.status
    await db.commit()
    await db.refresh(order)

    await sync_channel_order_message(db, shop, order, list(order.items))
    await notify_customer_order_status(db, shop, order)

    return order
