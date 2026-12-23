import html
import io
import logging
import re
import uuid
from decimal import Decimal, InvalidOperation
from typing import Any, Optional

from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import Command, CommandStart
from aiogram.filters.command import CommandObject
from aiogram.types import (
    CallbackQuery,
    ChatMemberUpdated,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
    Update,
    WebAppInfo,
)
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.bot.debts import debts_router
from app.bot.deal_alerts import deal_alerts_router
from app.bot.my_debts import my_debts_router
from app.bot.state import clear_bot_state, get_bot_state, patch_bot_state
from app.bot.tutorial import build_tutorial_intro_payload, tutorial_router
from app.bot.utils import (
    chunk_buttons as _chunk_buttons,
    get_or_create_tg_user as _get_or_create_tg_user,
    mini_app_url as _mini_app_url,
    safe_edit as _safe_edit,
)
from app.core.config import settings
from app.core.uz_geo import UZ_REGIONS, UZ_REGIONS_DISTRICTS, normalize_district
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, PaymentInvoice, User, WalletTransaction
from app.models.shop import Shop, ShopCategory, ShopOrder, ShopProduct, ShopStaff, default_theme_config
from app.services.custom_bot import disconnect_custom_bot_service, register_custom_bot_service
from app.services.deals import (
    EXPIRED_MESSAGE,
    NO_DEAL,
    REASON_LABELS,
    apply_due_deals,
    deals_enabled,
    describe_deal,
    is_expired,
)
from app.services.debt_customers import list_customer_debtors
from app.services.debts import FEATURE_KEY as DEBT_LEDGER_FEATURE
from app.services.features import is_feature_enabled
from app.services.media import process_and_store_image
from app.services.notify import set_contact, touch_contact
from app.services.payments import (
    build_checkout_url,
    complete_payment_invoice,
    create_payment_invoice,
    get_qr_topup_config,
    notify_admins_qr_topup,
)
from app.services.receipt import (
    STATUS_LABELS,
    publish_order_status,
    set_order_status,
)
from app.services.subscription import (
    create_initial_trial,
    enforce_shop_product_limit,
    filter_active_shop_ids,
    get_effective_plan,
    get_shop_upgrade_price,
    upgrade_subscription_from_wallet,
)

logger = logging.getLogger(__name__)

router = Router()

SHOP_CATEGORIES = [
    "Tort va pishiriqlar",
    "Kafe va taomlar",
    "Kiyim-kechak",
    "Qurilish mollari",
    "Oziq-ovqat",
    "Elektronika",
    "Gullar va sovg'alar",
    "Boshqa",
]

UNIT_PRESETS = ["1 dona", "1 kg", "0.5 kg", "1 porsiya"]
MENU_PAGE_SIZE = 8


def _slugify(value: str) -> str:
    cleaned = re.sub(r"['‘’`ʻ]+", "", value.lower())
    slug = re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")
    return slug or f"shop-{uuid.uuid4().hex[:6]}"


def _main_menu_payload(is_admin: bool = False) -> tuple[str, InlineKeyboardMarkup]:
    text = (
        "Assalomu alaykum! <b>Do'kon va Kafe Konstruktori</b>ga xush kelibsiz.\n\n"
        "Kerakli bo'limni tanlang:\n"
        "• <b>🛒 Xaridor</b> — hududingizdagi do'konlarni topish va buyurtma berish\n"
        "• <b>🏪 Sotuvchi</b> — do'kon ochish, menyuni boshqarish va shaxsiy bot ulash\n"
        "• <b>📖 Tutorial (Qo'llanma)</b> — ✨ AI bilan to'ldirish va 14 ta asosiy funksiya"
    )
    rows: list[list[InlineKeyboardButton]] = [
        [
            InlineKeyboardButton(text="🛒 Xaridor", callback_data="buyer:menu"),
            InlineKeyboardButton(text="🏪 Sotuvchi", callback_data="seller:menu"),
        ],
        [
            InlineKeyboardButton(
                text="📖 Tutorial (14 ta asosiy funksiya)",
                callback_data="tutorial:home",
            )
        ],
    ]
    if is_admin:
        text += "\n• <b>👑 Super-Admin</b> — platforma statistikasi, moderatsiya va balans to'ldirish"
        rows.append(
            [
                InlineKeyboardButton(
                    text="👑 Super-Admin paneli",
                    web_app=WebAppInfo(url=_mini_app_url("/admin")),
                )
            ]
        )
    kb = InlineKeyboardMarkup(inline_keyboard=rows)
    return text, kb


def _buyer_menu_payload(
    has_debts: bool = False, has_market: bool = False
) -> tuple[str, InlineKeyboardMarkup]:
    text = (
        "🛒 <b>Xaridor bo'limi</b>\n\n"
        "Mini do'kon katalogini ochishingiz yoki saytga kirmasdan botning o'zidan "
        "<b>Viloyat → Shahar → Soha</b> orqali mavjud do'konlarni topishingiz mumkin."
    )
    if has_market:
        text += "\n\n<b>Bozor</b> bo'limida hamma do'konlar mahsulotlari birdan qidiriladi."
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            *(
                [
                    [
                        InlineKeyboardButton(
                            text="🔎 Bozor: mahsulot qidirish",
                            web_app=WebAppInfo(url=_mini_app_url("/market?role=buyer")),
                        )
                    ]
                ]
                if has_market
                else []
            ),
            [
                InlineKeyboardButton(
                    text="🛍 Mini do'kon (Katalog)",
                    web_app=WebAppInfo(url=_mini_app_url("/catalog?role=buyer")),
                )
            ],
            [
                InlineKeyboardButton(
                    text="🔍 Botdan qidirish (Viloyat → Shahar → Soha)",
                    callback_data="buyer:regions",
                )
            ],
            *(
                [[InlineKeyboardButton(text="📒 Mening nasiyalarim", callback_data="mydebt:list")]]
                if has_debts
                else []
            ),
            [
                InlineKeyboardButton(text="📖 Tutorial", callback_data="tutorial:home"),
                InlineKeyboardButton(text="⬅️ Bosh menyu", callback_data="start:menu"),
            ],
        ]
    )
    return text, kb


async def _send_shop_menu_in_chat(
    target_msg: Message,
    db: AsyncSession,
    shop: Shop,
    is_custom_bot: bool = False,
) -> None:
    await apply_due_deals(db, shop.id)
    cats_res = await db.execute(
        select(ShopCategory).where(ShopCategory.shop_id == shop.id).order_by(ShopCategory.sort_order, ShopCategory.id)
    )
    prods_res = await db.execute(
        select(ShopProduct)
        .where(ShopProduct.shop_id == shop.id, ShopProduct.is_available.is_(True))
        .order_by(ShopProduct.sort_order, ShopProduct.id)
    )
    cats = {c.id: c for c in cats_res.scalars().all()}
    prods = list(prods_res.scalars().all())

    lines = [
        f"🛍 <b>{html.escape(shop.name)}</b>",
        f"📍 {html.escape(shop.region)}, {html.escape(shop.district)} · {html.escape(shop.category_type)}",
        "",
    ]
    if not prods:
        lines.append("Hozircha mavjud mahsulotlar qo'shilmagan.")
    else:
        grouped: dict[str, list[ShopProduct]] = {}
        show_deals = await deals_enabled(db, shop.id)
        for p in prods[:30]:
            cat = cats.get(p.category_id) if p.category_id else None
            label = f"{cat.emoji + ' ' if cat and cat.emoji else ''}{cat.name}" if cat else "Boshqa"
            grouped.setdefault(label, []).append(p)
        for cat_name, items in grouped.items():
            lines.append(f"<b>{html.escape(cat_name)}:</b>")
            for it in items:
                unit_txt = f" ({html.escape(it.unit)})" if it.unit else ""
                deal_txt = f" · 🏷 {REASON_LABELS[it.discount_reason]}" if show_deals and it.discount_reason else ""
                lines.append(
                    f"• {html.escape(it.name)}{unit_txt} — <b>{int(it.price):,} so'm</b>{deal_txt}"
                )
            lines.append("")

    rows = [
        [
            InlineKeyboardButton(
                text=f"🛍 {shop.name} — Buyurtma berish",
                web_app=WebAppInfo(url=_mini_app_url(f"/shop/{shop.slug}?role=buyer")),
            )
        ]
    ]
    if not is_custom_bot:
        rows.append([InlineKeyboardButton(text="🔍 Boshqa do'konlar", callback_data="buyer:regions")])
    kb = InlineKeyboardMarkup(inline_keyboard=rows)
    await target_msg.answer("\n".join(lines).strip(), reply_markup=kb, disable_web_page_preview=True)


async def _seller_dashboard_payload(
    db: AsyncSession,
    user: User,
    preferred_shop_id: Optional[int] = None,
) -> tuple[str, InlineKeyboardMarkup]:
    res = await db.execute(
        select(Shop).where(Shop.owner_id == user.id).order_by(Shop.created_at.desc())
    )
    shops = list(res.scalars().all())
    if not shops:
        text = (
            "🏪 <b>Sotuvchi bo'limi</b>\n\n"
            "Sizda hali yaratilgan do'kon yo'q. Botning o'zidan yoki konstruktor ilovasidan "
            f"30 soniyada o'z do'koningizni ochishingiz mumkin ({settings.SHOP_TRIAL_DAYS} kunlik PRO trial bilan)."
        )
        kb = InlineKeyboardMarkup(
            inline_keyboard=[
                [InlineKeyboardButton(text="➕ Botda yangi do'kon ochish", callback_data="seller:newshop")],
                [
                    InlineKeyboardButton(
                        text="🎨 Konstruktor (Mini App)",
                        web_app=WebAppInfo(url=_mini_app_url("/constructor?new=1&role=seller")),
                    )
                ],
                [InlineKeyboardButton(text="📖 Tutorial (✨ AI va 14 funksiya)", callback_data="tutorial:home")],
                [InlineKeyboardButton(text="⬅️ Bosh menyu", callback_data="start:menu")],
            ]
        )
        return text, kb

    shop = next((s for s in shops if s.id == preferred_shop_id), shops[0])
    await patch_bot_state(user.telegram_id, active_shop_id=shop.id)

    prod_count = (
        await db.execute(select(func.count(ShopProduct.id)).where(ShopProduct.shop_id == shop.id))
    ).scalar_one()
    plan, _ = await get_effective_plan(db, "shop", shop.id)
    bot_res = await db.execute(
        select(CustomBot).where(CustomBot.target_type == "shop", CustomBot.target_id == shop.id)
    )
    linked_bot = bot_res.scalars().first()

    plan_label = {
        "trial": f"Trial ({settings.SHOP_TRIAL_DAYS} kun)",
        "pro": "PRO",
        "free": f"Abadiy Bepul (max {settings.SHOP_FREE_PRODUCT_LIMIT})",
        "unpaid": "Sinov tugagan (To'lov kerak)",
    }.get(plan, plan)
    vis_label = "Ochiq katalog" if shop.is_public else "Yopiq (faqat havola)"
    bot_line = f"🤖 Shaxsiy bot: @{html.escape(linked_bot.bot_username)}" if linked_bot else "🤖 Shaxsiy bot: Ulanmagan"

    text = (
        f"🏪 <b>{html.escape(shop.name)}</b>\n"
        f"📍 {html.escape(shop.region)}, {html.escape(shop.district)} · {html.escape(shop.category_type)}\n"
        f"🌐 Ko'rinish: <b>{vis_label}</b>\n"
        f"📦 Mahsulotlar: <b>{prod_count}</b> ta · Holat: <b>{plan_label}</b>\n"
        f"{bot_line}"
    )

    rows: list[list[InlineKeyboardButton]] = [
        [
            InlineKeyboardButton(
                text="🎨 Do'konni boshqarish",
                web_app=WebAppInfo(url=_mini_app_url(f"/constructor/{shop.slug}?role=seller")),
            )
        ],
        [
            InlineKeyboardButton(
                text="📋 Menyuni boshqarish (Botda)",
                callback_data=f"sm:menu:{shop.id}",
            ),
            InlineKeyboardButton(
                text="📦 Buyurtmalar",
                web_app=WebAppInfo(url=_mini_app_url(f"/orders/{shop.slug}?role=seller")),
            ),
        ],
        [
            InlineKeyboardButton(
                text="🤖 Shaxsiy botni ulash",
                callback_data=f"sb:menu:{shop.id}",
            ),
            InlineKeyboardButton(
                text="➕ Yangi do'kon",
                callback_data="seller:newshop",
            ),
        ],
    ]
    if await is_feature_enabled(db, DEBT_LEDGER_FEATURE, user.telegram_id):
        rows.append(
            [InlineKeyboardButton(text="📒 Nasiya daftari", callback_data=f"debt:menu:{shop.id}")]
        )
    if len(shops) > 1:
        rows.append([InlineKeyboardButton(text="🔄 Boshqa do'kon tanlash", callback_data="seller:switch")])
    rows.append(
        [
            InlineKeyboardButton(text="📖 Tutorial", callback_data="tutorial:home"),
            InlineKeyboardButton(text="⬅️ Bosh menyu", callback_data="start:menu"),
        ]
    )

    return text, InlineKeyboardMarkup(inline_keyboard=rows)


async def _seller_menu_payload(
    db: AsyncSession,
    shop: Shop,
    page: int = 0,
) -> tuple[str, InlineKeyboardMarkup]:
    prods_res = await db.execute(
        select(ShopProduct)
        .where(ShopProduct.shop_id == shop.id)
        .order_by(ShopProduct.sort_order, ShopProduct.id.desc())
    )
    prods = list(prods_res.scalars().all())
    cat_count = (
        await db.execute(select(func.count(ShopCategory.id)).where(ShopCategory.shop_id == shop.id))
    ).scalar_one()
    plan, _ = await get_effective_plan(db, "shop", shop.id)

    total_pages = max(1, (len(prods) + MENU_PAGE_SIZE - 1) // MENU_PAGE_SIZE)
    page = max(0, min(page, total_pages - 1))
    page_items = prods[page * MENU_PAGE_SIZE : (page + 1) * MENU_PAGE_SIZE]

    limit_txt = f"{len(prods)} / {settings.SHOP_FREE_PRODUCT_LIMIT}" if plan == "free" else f"{len(prods)} (cheksiz)"
    text = (
        f"📋 <b>{html.escape(shop.name)} — Menyu boshqaruvi</b>\n"
        f"📁 Kategoriyalar: <b>{cat_count}</b> ta · 🛍 Mahsulotlar: <b>{limit_txt}</b>\n\n"
        "Tahrirlash uchun mahsulotni tanlang yoki yangisini qo'shing:"
    )

    rows: list[list[InlineKeyboardButton]] = [
        [
            InlineKeyboardButton(text="➕ Mahsulot qo'shish", callback_data=f"sm:add:{shop.id}"),
            InlineKeyboardButton(text="📁 Kategoriyalar", callback_data=f"sm:cats:{shop.id}"),
        ]
    ]
    for p in page_items:
        st = "✅" if p.is_available else "⛔"
        rows.append(
            [
                InlineKeyboardButton(
                    text=f"{st} {p.name} — {int(p.price):,} so'm",
                    callback_data=f"sm:prod:{p.id}",
                )
            ]
        )

    if total_pages > 1:
        nav_row = []
        if page > 0:
            nav_row.append(InlineKeyboardButton(text="⬅️ Oldingi", callback_data=f"sm:page:{shop.id}:{page - 1}"))
        nav_row.append(InlineKeyboardButton(text=f"{page + 1}/{total_pages}", callback_data="noop"))
        if page < total_pages - 1:
            nav_row.append(InlineKeyboardButton(text="Keyingi ➡️", callback_data=f"sm:page:{shop.id}:{page + 1}"))
        rows.append(nav_row)

    rows.append([InlineKeyboardButton(text="⬅️ Sotuvchi menyusi", callback_data=f"seller:shop:{shop.id}")])
    return text, InlineKeyboardMarkup(inline_keyboard=rows)


async def _subbot_menu_payload(
    db: AsyncSession,
    user: User,
    shop: Shop,
) -> tuple[str, InlineKeyboardMarkup]:
    plan, _ = await get_effective_plan(db, "shop", shop.id)
    upgrade_price, is_join_fee = await get_shop_upgrade_price(db, shop.id)
    bots_res = await db.execute(
        select(CustomBot).where(CustomBot.target_type == "shop", CustomBot.target_id == shop.id)
    )
    bots = list(bots_res.scalars().all())

    plan_label = {
        "trial": f"Trial ({settings.SHOP_TRIAL_DAYS} kun)",
        "pro": "PRO (Faol)",
        "free": "Abadiy Bepul (Free)",
        "unpaid": "Sinov tugagan (To'lov kerak)",
    }.get(plan, plan)
    lines = [
        f"🤖 <b>To'lov va Shaxsiy Sub-Bot — {html.escape(shop.name)}</b>",
        f"💎 Tarif holati: <b>{plan_label}</b>",
        f"💰 Hamyon balansi: <b>{int(user.balance):,} so'm</b>",
        "",
    ]
    if plan == "unpaid":
        lines.append(
            f"⏳ {settings.SHOP_TRIAL_DAYS} kunlik sinov muddati tugagan. "
            f"Do'kon va 1 ta shaxsiy sub-bot abadiy bepul ishlashi uchun bir martalik "
            f"<b>Qo'shilish to'lovini ({settings.SHOP_JOIN_FEE:,} so'm)</b> to'lang."
        )
    elif bots:
        lines.append("<b>Ulangan botlar:</b>")
        for b in bots:
            lines.append(f"• @{html.escape(b.bot_username)} (https://t.me/{html.escape(b.bot_username)})")
    else:
        lines.append(
            "Shaxsiy bot ulasangiz, mijozlar @BotFather orqali ochilgan aynan sizning botingizga kirib "
            "faqat sizning do'koningizni ko'rishadi."
        )

    rows: list[list[InlineKeyboardButton]] = []
    rows.append(
        [
            InlineKeyboardButton(
                text="💳 Hisobni to'ldirish (QR / Click / Payme)",
                callback_data=f"sb:topup:{shop.id}",
            )
        ]
    )
    if is_join_fee:
        rows.append(
            [
                InlineKeyboardButton(
                    text=f"🚀 Qo'shilish to'lovini to'lash ({upgrade_price:,} so'm · 1 marta)",
                    callback_data=f"sb:upgrade:{shop.id}",
                )
            ]
        )
    elif plan == "free":
        rows.append(
            [
                InlineKeyboardButton(
                    text=f"⚡ PRO tarifga o'tish ({upgrade_price:,} so'm/oy)",
                    callback_data=f"sb:upgrade:{shop.id}",
                )
            ]
        )

    can_connect_bot = plan in ("trial", "pro") or (
        plan == "free" and len(bots) < settings.FREE_CUSTOM_BOT_LIMIT
    )
    if can_connect_bot:
        rows.append(
            [
                InlineKeyboardButton(
                    text="🔗 Bot tokenini ulash (@BotFather)",
                    callback_data=f"sb:connect:{shop.id}",
                )
            ]
        )
    for b in bots:
        rows.append(
            [
                InlineKeyboardButton(
                    text=f"🔌 @{b.bot_username} ni uzish",
                    callback_data=f"sb:del:{b.id}:{shop.id}",
                )
            ]
        )
    rows.append([InlineKeyboardButton(text="⬅️ Sotuvchi menyusi", callback_data=f"seller:shop:{shop.id}")])
    return "\n".join(lines), InlineKeyboardMarkup(inline_keyboard=rows)


async def _get_owned_shop_by_id(db: AsyncSession, shop_id: int, user_id: int) -> Optional[Shop]:
    res = await db.execute(select(Shop).where(Shop.id == shop_id, Shop.owner_id == user_id))
    return res.scalar_one_or_none()


async def _finish_add_product(
    message_or_cb: Message,
    db: AsyncSession,
    user: User,
    draft: dict[str, Any],
    image_url: Optional[str] = None,
) -> None:
    shop_id = int(draft["shop_id"])
    shop = await _get_owned_shop_by_id(db, shop_id, user.id)
    if shop is None:
        await clear_bot_state(user.telegram_id, ["fsm", "draft"])
        await message_or_cb.answer("Do'kon topilmadi.")
        return

    try:
        await enforce_shop_product_limit(db, shop.id)
    except HTTPException as exc:
        await clear_bot_state(user.telegram_id, ["fsm", "draft"])
        kb = InlineKeyboardMarkup(
            inline_keyboard=[
                [InlineKeyboardButton(text="⚡ Do'kon ochish to'lovi", callback_data=f"sb:menu:{shop.id}")],
                [InlineKeyboardButton(text="⬅️ Menyuga qaytish", callback_data=f"sm:menu:{shop.id}")],
            ]
        )
        await message_or_cb.answer(f"⚠️ {exc.detail}", reply_markup=kb)
        return

    product = ShopProduct(
        shop_id=shop.id,
        category_id=draft.get("category_id"),
        name=str(draft["name"]).strip(),
        price=Decimal(str(draft["price"])),
        unit=draft.get("unit"),
        image_url=image_url,
        is_available=True,
    )
    db.add(product)
    await db.commit()
    await db.refresh(product)
    await clear_bot_state(user.telegram_id, ["fsm", "draft"])

    text, kb = await _seller_menu_payload(db, shop)
    await message_or_cb.answer(
        f"✅ <b>{html.escape(product.name)}</b> menyuga qo'shildi ({int(product.price):,} so'm)!\n\n{text}",
        reply_markup=kb,
    )


async def _download_telegram_photo_to_storage(bot: Bot, file_id: str) -> str:
    tg_file = await bot.get_file(file_id)
    buf = io.BytesIO()
    await bot.download_file(tg_file.file_path, destination=buf)
    url, _ = await run_in_threadpool(process_and_store_image, buf.getvalue(), "shops")
    return url


@router.message(CommandStart())
async def handle_start(
    message: Message,
    command: CommandObject,
    custom_bot: Optional[CustomBot] = None,
) -> None:
    if not message.from_user:
        return

    args = (command.args or "").strip()
    await clear_bot_state(message.from_user.id, ["fsm", "draft"])

    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, message.from_user)

        # Agar custom sub-bot bo'lsa, faqat o'sha do'konni ochamiz
        if custom_bot is not None and custom_bot.target_type == "shop":
            shop_res = await db.execute(select(Shop).where(Shop.id == custom_bot.target_id))
            shop = shop_res.scalar_one_or_none()
            if shop:
                kb = InlineKeyboardMarkup(
                    inline_keyboard=[
                        [
                            InlineKeyboardButton(
                                text=f"🛍 {shop.name} do'konini ochish",
                                web_app=WebAppInfo(url=_mini_app_url(f"/shop/{shop.slug}?role=buyer")),
                            )
                        ],
                        [
                            InlineKeyboardButton(
                                text="📋 Menyu (chatda ko'rish)",
                                callback_data=f"buyer:shop:{shop.id}",
                            )
                        ],
                    ]
                )
                await message.answer(
                    f"Assalomu alaykum! <b>{html.escape(shop.name)}</b> rasmiy botiga xush kelibsiz.",
                    reply_markup=kb,
                )
                return

        # Deep link: /start shop_<slug>
        if args.startswith("shop_"):
            slug = args[len("shop_") :]
            shop_res = await db.execute(select(Shop).where(Shop.slug == slug))
            shop = shop_res.scalar_one_or_none()
            if shop:
                kb = InlineKeyboardMarkup(
                    inline_keyboard=[
                        [
                            InlineKeyboardButton(
                                text=f"🛍 {shop.name} vitrinasi",
                                web_app=WebAppInfo(url=_mini_app_url(f"/shop/{shop.slug}?role=buyer")),
                            )
                        ],
                        [
                            InlineKeyboardButton(
                                text="📋 Menyu (chatda ko'rish)",
                                callback_data=f"buyer:shop:{shop.id}",
                            )
                        ],
                    ]
                )
                await message.answer(
                    f"<b>{html.escape(shop.name)}</b> do'koniga xush kelibsiz!\nBuyurtma berish uchun tugmani bosing:",
                    reply_markup=kb,
                )
                return

        is_admin = message.from_user.id in settings.admin_telegram_ids
        text, kb = _main_menu_payload(is_admin=is_admin)
        await message.answer(text, reply_markup=kb)

        state = await get_bot_state(message.from_user.id)
        if not state.get("tutorial_intro_shown"):
            await patch_bot_state(message.from_user.id, tutorial_intro_shown=True)
            tut_text, tut_kb = build_tutorial_intro_payload()
            await message.answer(tut_text, reply_markup=tut_kb, disable_web_page_preview=True)

        if not user.phone:
            contact_kb = ReplyKeyboardMarkup(
                keyboard=[
                    [KeyboardButton(text="📱 Telefon raqamni ulashish", request_contact=True)]
                ],
                resize_keyboard=True,
                one_time_keyboard=True,
            )
            await message.answer(
                "Tezkor buyurtmalar uchun telefon raqamingizni bir marta tasdiqlashingiz mumkin:",
                reply_markup=contact_kb,
            )


@router.message(F.contact)
async def handle_contact(message: Message) -> None:
    if not message.from_user or not message.contact:
        return
    if message.contact.user_id and message.contact.user_id != message.from_user.id:
        await message.answer("Iltimos, o'zingizning telefon raqamingizni yuboring.")
        return

    async with AsyncSessionLocal() as db:
        res = await db.execute(select(User).where(User.telegram_id == message.from_user.id))
        user = res.scalar_one_or_none()
        if user is not None:
            user.phone = message.contact.phone_number
            await db.commit()

    await message.answer(
        f"✅ Raqamingiz saqlandi: <b>{html.escape(message.contact.phone_number)}</b>",
        reply_markup=ReplyKeyboardRemove(),
    )


@router.callback_query(F.data == "noop")
async def handle_noop(callback: CallbackQuery) -> None:
    await callback.answer()


@router.message(Command("admin"))
async def handle_admin_command(message: Message) -> None:
    if not message.from_user:
        return
    if message.from_user.id not in settings.admin_telegram_ids:
        await message.answer("⛔ Bu bo'lim faqat platforma super-admini uchun.")
        return
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="👑 Super-Admin panelini ochish",
                    web_app=WebAppInfo(url=_mini_app_url("/admin")),
                )
            ]
        ]
    )
    await message.answer(
        "👑 <b>Super-Admin paneli</b>\n\nStatistika, do'konlar moderatsiyasi va balans to'ldirish uchun tugmani bosing:",
        reply_markup=kb,
    )


@router.callback_query(F.data == "start:menu")
async def handle_start_menu(callback: CallbackQuery) -> None:
    if not callback.from_user:
        return
    await clear_bot_state(callback.from_user.id, ["fsm", "draft"])
    is_admin = callback.from_user.id in settings.admin_telegram_ids
    text, kb = _main_menu_payload(is_admin=is_admin)
    await _safe_edit(callback, text, kb)
    await callback.answer()


# =====================================================================
# XARIDOR OQIMI (Mini do'kon + Viloyat -> Shahar -> Soha bot qidiruvi)
# =====================================================================


@router.callback_query(F.data == "buyer:menu")
async def handle_buyer_menu(callback: CallbackQuery) -> None:
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        has_debts = bool(await list_customer_debtors(db, user.id))
        has_market = await is_feature_enabled(db, "marketplace", user.telegram_id)
    text, kb = _buyer_menu_payload(has_debts, has_market)
    await _safe_edit(callback, text, kb)
    await callback.answer()


async def _get_active_public_shops(
    db: AsyncSession,
    region: Optional[str] = None,
    district: Optional[str] = None,
    category_type: Optional[str] = None,
) -> list[Shop]:
    stmt = select(Shop).where(Shop.is_public.is_(True))
    if region:
        stmt = stmt.where(Shop.region == region)
    if district:
        stmt = stmt.where(Shop.district == district)
    if category_type:
        stmt = stmt.where(Shop.category_type == category_type)
    stmt = stmt.order_by(Shop.created_at.desc())
    all_shops = list((await db.execute(stmt)).scalars().all())
    active_ids = await filter_active_shop_ids(db, [s.id for s in all_shops])
    return [s for s in all_shops if s.id in active_ids]


@router.callback_query(F.data == "buyer:regions")
async def handle_buyer_regions(callback: CallbackQuery) -> None:
    if not callback.from_user:
        return
    async with AsyncSessionLocal() as db:
        active_shops = await _get_active_public_shops(db)
        regions = sorted({s.region for s in active_shops if s.region})

    if not regions:
        kb = InlineKeyboardMarkup(
            inline_keyboard=[
                [
                    InlineKeyboardButton(
                        text="🛍 Mini do'kon (Katalog)",
                        web_app=WebAppInfo(url=_mini_app_url("/catalog?role=buyer")),
                    )
                ],
                [InlineKeyboardButton(text="⬅️ Orqaga", callback_data="buyer:menu")],
            ]
        )
        await _safe_edit(callback, "Hozircha ochiq katalogda do'konlar mavjud emas.", kb)
        await callback.answer()
        return

    await patch_bot_state(callback.from_user.id, buyer_regions=regions)
    btns = [
        InlineKeyboardButton(text=reg, callback_data=f"buyer:r:{idx}")
        for idx, reg in enumerate(regions)
    ]
    rows = [
        [InlineKeyboardButton(text="🌍 Barcha viloyatlar", callback_data="buyer:r:all")],
        *_chunk_buttons(btns, 2),
        [InlineKeyboardButton(text="⬅️ Orqaga", callback_data="buyer:menu")],
    ]
    await _safe_edit(
        callback,
        "📍 <b>1/3. Viloyatni tanlang:</b>",
        InlineKeyboardMarkup(inline_keyboard=rows),
    )
    await callback.answer()


async def _show_buyer_districts(callback: CallbackQuery, selected_region: Optional[str]) -> None:
    if not callback.from_user:
        return
    async with AsyncSessionLocal() as db:
        active_shops = await _get_active_public_shops(db, region=selected_region)
        districts = sorted({s.district for s in active_shops if s.district})

    await patch_bot_state(
        callback.from_user.id,
        buyer_region=selected_region,
        buyer_districts=districts,
    )
    btns = [
        InlineKeyboardButton(text=d, callback_data=f"buyer:d:{idx}")
        for idx, d in enumerate(districts)
    ]
    rows = [
        [InlineKeyboardButton(text="🏙 Barcha shahar/tumanlar", callback_data="buyer:d:all")],
        *_chunk_buttons(btns, 2),
        [InlineKeyboardButton(text="⬅️ Viloyatlar", callback_data="buyer:regions")],
    ]
    reg_label = html.escape(selected_region) if selected_region else "Barcha viloyatlar"
    await _safe_edit(
        callback,
        f"📍 Viloyat: <b>{reg_label}</b>\n\n🏙 <b>2/3. Shahar / tumanni tanlang:</b>",
        InlineKeyboardMarkup(inline_keyboard=rows),
    )


@router.callback_query(F.data.startswith("buyer:r:"))
async def handle_buyer_pick_region(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    token = callback.data.split(":", 2)[2]
    state = await get_bot_state(callback.from_user.id)
    regions: list[str] = state.get("buyer_regions") or []

    selected_region: Optional[str] = None
    if token != "all":
        try:
            selected_region = regions[int(token)]
        except (ValueError, IndexError):
            await callback.answer("Ro'yxat eskirgan, qaytadan tanlang", show_alert=True)
            await handle_buyer_regions(callback)
            return

    await _show_buyer_districts(callback, selected_region)
    await callback.answer()


@router.callback_query(F.data == "buyer:back_d")
async def handle_buyer_back_districts(callback: CallbackQuery) -> None:
    if not callback.from_user:
        return
    state = await get_bot_state(callback.from_user.id)
    await _show_buyer_districts(callback, state.get("buyer_region"))
    await callback.answer()


@router.callback_query(F.data.startswith("buyer:d:"))
async def handle_buyer_pick_district(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    token = callback.data.split(":", 2)[2]
    state = await get_bot_state(callback.from_user.id)
    selected_region: Optional[str] = state.get("buyer_region")
    districts: list[str] = state.get("buyer_districts") or []

    selected_district: Optional[str] = None
    if token != "all":
        try:
            selected_district = districts[int(token)]
        except (ValueError, IndexError):
            await callback.answer("Ro'yxat eskirgan, qaytadan tanlang", show_alert=True)
            await handle_buyer_regions(callback)
            return

    async with AsyncSessionLocal() as db:
        active_shops = await _get_active_public_shops(
            db, region=selected_region, district=selected_district
        )
        cats = sorted({s.category_type for s in active_shops if s.category_type})

    await patch_bot_state(
        callback.from_user.id,
        buyer_district=selected_district,
        buyer_categories=cats,
    )
    btns = [
        InlineKeyboardButton(text=c, callback_data=f"buyer:c:{idx}")
        for idx, c in enumerate(cats)
    ]
    rows = [
        [InlineKeyboardButton(text="📦 Barcha sohalar", callback_data="buyer:c:all")],
        *_chunk_buttons(btns, 2),
        [InlineKeyboardButton(text="⬅️ Shaharlar", callback_data="buyer:back_d")],
    ]
    reg_label = html.escape(selected_region) if selected_region else "Barchasi"
    dist_label = html.escape(selected_district) if selected_district else "Barchasi"
    await _safe_edit(
        callback,
        f"📍 Viloyat: <b>{reg_label}</b> · Shahar: <b>{dist_label}</b>\n\n"
        "🏷 <b>3/3. Sohani tanlang:</b>",
        InlineKeyboardMarkup(inline_keyboard=rows),
    )
    await callback.answer()


@router.callback_query(F.data.startswith("buyer:c:"))
async def handle_buyer_pick_category(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data or not callback.message:
        return
    token = callback.data.split(":", 2)[2]
    state = await get_bot_state(callback.from_user.id)
    selected_region: Optional[str] = state.get("buyer_region")
    selected_district: Optional[str] = state.get("buyer_district")
    cats: list[str] = state.get("buyer_categories") or []

    selected_cat: Optional[str] = None
    if token != "all":
        try:
            selected_cat = cats[int(token)]
        except (ValueError, IndexError):
            await callback.answer("Ro'yxat eskirgan, qaytadan tanlang", show_alert=True)
            await handle_buyer_regions(callback)
            return

    async with AsyncSessionLocal() as db:
        shops = (
            await _get_active_public_shops(
                db,
                region=selected_region,
                district=selected_district,
                category_type=selected_cat,
            )
        )[:15]

    reg_label = html.escape(selected_region) if selected_region else "Barchasi"
    dist_label = html.escape(selected_district) if selected_district else "Barchasi"
    cat_label = html.escape(selected_cat) if selected_cat else "Barchasi"

    if not shops:
        kb = InlineKeyboardMarkup(
            inline_keyboard=[
                [InlineKeyboardButton(text="🔄 Qayta qidirish", callback_data="buyer:regions")],
                [
                    InlineKeyboardButton(
                        text="🛍 Mini do'kon (Katalog)",
                        web_app=WebAppInfo(url=_mini_app_url("/catalog?role=buyer")),
                    )
                ],
            ]
        )
        await _safe_edit(
            callback,
            f"😕 <b>{reg_label} · {dist_label} · {cat_label}</b> bo'yicha do'kon topilmadi.",
            kb,
        )
        await callback.answer()
        return

    await _safe_edit(
        callback,
        f"🔍 <b>Topilgan do'konlar ({len(shops)} ta):</b>\n"
        f"📍 {reg_label} · {dist_label} · 🏷 {cat_label}",
    )

    for s in shops:
        pay_parts = []
        if s.payment_cash_enabled:
            pay_parts.append("💵 Naqd")
        if s.payment_card_enabled:
            pay_parts.append("💳 Karta")
        pay_txt = " / ".join(pay_parts) if pay_parts else "💵 Naqd"
        card_text = (
            f"🏪 <b>{html.escape(s.name)}</b>\n"
            f"🏷 {html.escape(s.category_type)}\n"
            f"📍 {html.escape(s.region)}, {html.escape(s.district)}\n"
            f"💰 To'lov: {pay_txt}"
        )
        shop_kb = InlineKeyboardMarkup(
            inline_keyboard=[
                [
                    InlineKeyboardButton(
                        text="🛍 Mini do'konni ochish",
                        web_app=WebAppInfo(url=_mini_app_url(f"/shop/{s.slug}?role=buyer")),
                    ),
                    InlineKeyboardButton(
                        text="📋 Menyu (chatda)",
                        callback_data=f"buyer:shop:{s.id}",
                    ),
                ]
            ]
        )
        await callback.message.answer(card_text, reply_markup=shop_kb)

    footer_kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="🔍 Qayta qidirish", callback_data="buyer:regions"),
                InlineKeyboardButton(
                    text="🛍 Mini do'kon",
                    web_app=WebAppInfo(url=_mini_app_url("/catalog?role=buyer")),
                ),
            ],
            [InlineKeyboardButton(text="⬅️ Bosh menyu", callback_data="start:menu")],
        ]
    )
    await callback.message.answer("Kerakli do'konni tanlang:", reply_markup=footer_kb)
    await callback.answer()


@router.callback_query(F.data.startswith("buyer:shop:"))
async def handle_buyer_shop_chat_menu(
    callback: CallbackQuery,
    custom_bot: Optional[CustomBot] = None,
) -> None:
    if not callback.data or not callback.message:
        return
    try:
        shop_id = int(callback.data.split(":", 2)[2])
    except ValueError:
        await callback.answer("Noto'g'ri so'rov")
        return

    async with AsyncSessionLocal() as db:
        res = await db.execute(select(Shop).where(Shop.id == shop_id))
        shop = res.scalar_one_or_none()
        if shop is None:
            await callback.answer("Do'kon topilmadi", show_alert=True)
            return
        plan, _ = await get_effective_plan(db, "shop", shop.id)
        if plan == "unpaid":
            await callback.answer("Bu do'kon vaqtincha faol emas", show_alert=True)
            return
        await _send_shop_menu_in_chat(
            callback.message,
            db,
            shop,
            is_custom_bot=custom_bot is not None,
        )
    await callback.answer()


# =====================================================================
# SOTUVCHI OQIMI (Do'kon boshqaruvi, Yangi do'kon, Menyu, Shaxsiy bot)
# =====================================================================


@router.callback_query(F.data == "seller:menu")
async def handle_seller_menu(callback: CallbackQuery) -> None:
    if not callback.from_user:
        return
    await clear_bot_state(callback.from_user.id, ["fsm", "draft"])
    state = await get_bot_state(callback.from_user.id)
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        text, kb = await _seller_dashboard_payload(db, user, state.get("active_shop_id"))
    await _safe_edit(callback, text, kb)
    await callback.answer()


@router.callback_query(F.data.startswith("seller:shop:"))
async def handle_seller_select_shop(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    await clear_bot_state(callback.from_user.id, ["fsm", "draft"])
    try:
        shop_id = int(callback.data.split(":", 2)[2])
    except ValueError:
        await callback.answer("Xato ID")
        return
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        text, kb = await _seller_dashboard_payload(db, user, shop_id)
    await _safe_edit(callback, text, kb)
    await callback.answer()


@router.callback_query(F.data == "seller:switch")
async def handle_seller_switch_shop(callback: CallbackQuery) -> None:
    if not callback.from_user:
        return
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        res = await db.execute(
            select(Shop).where(Shop.owner_id == user.id).order_by(Shop.created_at.desc())
        )
        shops = list(res.scalars().all())
    rows = [
        [InlineKeyboardButton(text=f"🏪 {s.name}", callback_data=f"seller:shop:{s.id}")]
        for s in shops
    ]
    rows.append([InlineKeyboardButton(text="⬅️ Orqaga", callback_data="seller:menu")])
    await _safe_edit(
        callback,
        "🔄 <b>Boshqarish uchun do'konni tanlang:</b>",
        InlineKeyboardMarkup(inline_keyboard=rows),
    )
    await callback.answer()


@router.callback_query(F.data == "seller:newshop")
async def handle_seller_newshop_start(callback: CallbackQuery) -> None:
    if not callback.from_user:
        return
    await patch_bot_state(callback.from_user.id, fsm="new_shop_name", draft={})
    kb = InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text="❌ Bekor qilish", callback_data="seller:menu")]]
    )
    await _safe_edit(
        callback,
        "🏪 <b>Yangi do'kon ochish (1/5)</b>\n\nDo'koningiz nomini yozing (masalan: <i>Vodiy Tortlari</i>):",
        kb,
    )
    await callback.answer()


@router.callback_query(F.data.startswith("seller:nsr:"))
async def handle_newshop_region(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    try:
        idx = int(callback.data.split(":", 2)[2])
        region = UZ_REGIONS[idx]
    except (ValueError, IndexError):
        await callback.answer("Viloyat topilmadi")
        return
    state = await get_bot_state(callback.from_user.id)
    draft = dict(state.get("draft") or {})
    draft["region"] = region
    await patch_bot_state(callback.from_user.id, fsm="new_shop_district", draft=draft)
    districts = UZ_REGIONS_DISTRICTS.get(region, [])
    if districts:
        dist_btns = [
            InlineKeyboardButton(text=d, callback_data=f"seller:nsd:{idx}")
            for idx, d in enumerate(districts)
        ]
        kb = InlineKeyboardMarkup(
            inline_keyboard=[
                *_chunk_buttons(dist_btns, 2),
                [InlineKeyboardButton(text="❌ Bekor qilish", callback_data="seller:menu")],
            ]
        )
        prompt = f"📍 Viloyat: <b>{html.escape(region)}</b>\n\n🏙 <b>3/5. Shahar yoki tumanni tanlang:</b>"
    else:
        kb = InlineKeyboardMarkup(
            inline_keyboard=[[InlineKeyboardButton(text="❌ Bekor qilish", callback_data="seller:menu")]]
        )
        prompt = (
            f"📍 Viloyat: <b>{html.escape(region)}</b>\n\n"
            "<b>3/5. Shahar yoki tuman nomini yozing</b> (masalan: <i>Farg'ona shahri</i>):"
        )
    await _safe_edit(callback, prompt, kb)
    await callback.answer()


@router.callback_query(F.data.startswith("seller:nsd:"))
async def handle_newshop_district(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    state = await get_bot_state(callback.from_user.id)
    draft = dict(state.get("draft") or {})
    region = str(draft.get("region") or "")
    districts = UZ_REGIONS_DISTRICTS.get(region, [])
    try:
        idx = int(callback.data.split(":", 2)[2])
        district = districts[idx]
    except (ValueError, IndexError):
        await callback.answer("Shahar yoki tuman topilmadi")
        return
    draft["district"] = district
    await patch_bot_state(callback.from_user.id, fsm="new_shop_cat", draft=draft)
    cat_btns = [
        InlineKeyboardButton(text=c, callback_data=f"seller:nsc:{idx}")
        for idx, c in enumerate(SHOP_CATEGORIES)
    ]
    rows = [
        *_chunk_buttons(cat_btns, 2),
        [InlineKeyboardButton(text="❌ Bekor qilish", callback_data="seller:menu")],
    ]
    await _safe_edit(
        callback,
        f"🏙 Shahar/Tuman: <b>{html.escape(district)}</b>\n\n🏷 <b>4/5. Sohani tanlang:</b>",
        InlineKeyboardMarkup(inline_keyboard=rows),
    )
    await callback.answer()


@router.callback_query(F.data.startswith("seller:nsc:"))
async def handle_newshop_category(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    try:
        idx = int(callback.data.split(":", 2)[2])
        cat_type = SHOP_CATEGORIES[idx]
    except (ValueError, IndexError):
        await callback.answer("Soha topilmadi")
        return
    state = await get_bot_state(callback.from_user.id)
    draft = dict(state.get("draft") or {})
    draft["category_type"] = cat_type
    await patch_bot_state(callback.from_user.id, fsm="new_shop_public", draft=draft)
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="✅ Ha (Ochiq katalog)", callback_data="seller:nsp:1"),
                InlineKeyboardButton(text="🔒 Yo'q (Yopiq)", callback_data="seller:nsp:0"),
            ],
            [InlineKeyboardButton(text="❌ Bekor qilish", callback_data="seller:menu")],
        ]
    )
    await _safe_edit(
        callback,
        f"🏷 Soha: <b>{html.escape(cat_type)}</b>\n\n"
        "<b>5/5. Do'kon umumiy katalogda ko'rinsinmi?</b>",
        kb,
    )
    await callback.answer()


@router.callback_query(F.data.startswith("seller:nsp:"))
async def handle_newshop_finish(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    is_public = callback.data.split(":", 2)[2] == "1"
    state = await get_bot_state(callback.from_user.id)
    draft = dict(state.get("draft") or {})
    if not draft.get("name") or not draft.get("region") or not draft.get("district") or not draft.get("category_type"):
        await callback.answer("Ma'lumotlar to'liq emas, qaytadan boshlang", show_alert=True)
        await handle_seller_newshop_start(callback)
        return

    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        base_slug = _slugify(draft["name"])
        slug = base_slug
        exists = await db.execute(select(Shop.id).where(Shop.slug == slug))
        if exists.scalar_one_or_none() is not None:
            slug = f"{base_slug}-{uuid.uuid4().hex[:4]}"

        theme = default_theme_config()
        theme["texts"]["hero_title"] = draft["name"]

        shop = Shop(
            owner_id=user.id,
            slug=slug,
            name=draft["name"],
            is_public=is_public,
            region=draft["region"],
            district=draft["district"],
            category_type=draft["category_type"],
            theme_config=theme,
        )
        db.add(shop)
        await db.flush()
        await create_initial_trial(db, user.id, "shop", shop.id)
        await db.commit()
        await db.refresh(shop)

        await clear_bot_state(callback.from_user.id, ["fsm", "draft"])
        text, kb = await _seller_dashboard_payload(db, user, shop.id)

    await _safe_edit(
        callback,
        f"🎉 <b>Do'koningiz yaratildi va {settings.SHOP_TRIAL_DAYS} kunlik PRO trial yoqildi!</b>\n\n{text}",
        kb,
    )
    await callback.answer("Do'kon yaratildi!")


# =====================================================================
# SOTUVCHI MENYUNI BOTDA BOSHQARISH (sm:*)
# =====================================================================


@router.callback_query(F.data.startswith("sm:menu:"))
async def handle_sm_menu(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    await clear_bot_state(callback.from_user.id, ["fsm", "draft"])
    shop_id = int(callback.data.split(":", 2)[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        shop = await _get_owned_shop_by_id(db, shop_id, user.id)
        if shop is None:
            await callback.answer("Do'kon topilmadi", show_alert=True)
            return
        text, kb = await _seller_menu_payload(db, shop, page=0)
    await _safe_edit(callback, text, kb)
    await callback.answer()


@router.callback_query(F.data.startswith("sm:page:"))
async def handle_sm_page(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    parts = callback.data.split(":")
    shop_id, page = int(parts[2]), int(parts[3])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        shop = await _get_owned_shop_by_id(db, shop_id, user.id)
        if shop is None:
            await callback.answer("Do'kon topilmadi", show_alert=True)
            return
        text, kb = await _seller_menu_payload(db, shop, page=page)
    await _safe_edit(callback, text, kb)
    await callback.answer()


@router.callback_query(F.data.startswith("sm:cats:"))
async def handle_sm_cats(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    shop_id = int(callback.data.split(":", 2)[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        shop = await _get_owned_shop_by_id(db, shop_id, user.id)
        if shop is None:
            await callback.answer("Do'kon topilmadi", show_alert=True)
            return
        cats = list(
            (
                await db.execute(
                    select(ShopCategory)
                    .where(ShopCategory.shop_id == shop.id)
                    .order_by(ShopCategory.sort_order, ShopCategory.id)
                )
            )
            .scalars()
            .all()
        )
    rows: list[list[InlineKeyboardButton]] = [
        [InlineKeyboardButton(text="➕ Kategoriya qo'shish", callback_data=f"sm:catadd:{shop.id}")]
    ]
    for c in cats:
        label = f"{c.emoji + ' ' if c.emoji else ''}{c.name}"
        rows.append([InlineKeyboardButton(text=f"🗑 {label}", callback_data=f"sm:catdel:{c.id}")])
    rows.append([InlineKeyboardButton(text="⬅️ Menyuga qaytish", callback_data=f"sm:menu:{shop.id}")])
    await _safe_edit(
        callback,
        f"📁 <b>{html.escape(shop.name)} — Kategoriyalar ({len(cats)} ta)</b>\n\nO'chirish uchun kategoriya ustiga bosing:",
        InlineKeyboardMarkup(inline_keyboard=rows),
    )
    await callback.answer()


@router.callback_query(F.data.startswith("sm:catadd:"))
async def handle_sm_catadd(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    shop_id = int(callback.data.split(":", 2)[2])
    await patch_bot_state(callback.from_user.id, fsm="add_cat_name", draft={"shop_id": shop_id})
    kb = InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text="❌ Bekor qilish", callback_data=f"sm:cats:{shop_id}")]]
    )
    await _safe_edit(
        callback,
        "📁 <b>Yangi kategoriya nomini yozing</b> (masalan: <i>🎂 Tortlar</i> yoki <i>Ichimliklar</i>):",
        kb,
    )
    await callback.answer()


@router.callback_query(F.data.startswith("sm:catdel:"))
async def handle_sm_catdel(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    cat_id = int(callback.data.split(":", 2)[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        res = await db.execute(select(ShopCategory).where(ShopCategory.id == cat_id))
        cat = res.scalar_one_or_none()
        if cat is None:
            await callback.answer("Kategoriya topilmadi")
            return
        shop = await _get_owned_shop_by_id(db, cat.shop_id, user.id)
        if shop is None:
            await callback.answer("Ruxsat yo'q", show_alert=True)
            return
        from sqlalchemy import update as sa_update

        await db.execute(
            sa_update(ShopProduct)
            .where(ShopProduct.shop_id == shop.id, ShopProduct.category_id == cat.id)
            .values(category_id=None)
        )
        await db.delete(cat)
        await db.commit()
    callback.data = f"sm:cats:{shop.id}"
    await handle_sm_cats(callback)


@router.callback_query(F.data.startswith("sm:add:"))
async def handle_sm_add_start(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    shop_id = int(callback.data.split(":", 2)[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        shop = await _get_owned_shop_by_id(db, shop_id, user.id)
        if shop is None:
            await callback.answer("Do'kon topilmadi", show_alert=True)
            return
        try:
            await enforce_shop_product_limit(db, shop.id)
        except HTTPException as exc:
            kb = InlineKeyboardMarkup(
                inline_keyboard=[
                    [InlineKeyboardButton(text="⚡ Do'kon ochish to'lovi", callback_data=f"sb:menu:{shop.id}")],
                    [InlineKeyboardButton(text="⬅️ Menyuga qaytish", callback_data=f"sm:menu:{shop.id}")],
                ]
            )
            await _safe_edit(callback, f"⚠️ {exc.detail}", kb)
            await callback.answer()
            return

    await patch_bot_state(
        callback.from_user.id,
        fsm="add_prod_name",
        draft={"shop_id": shop_id},
    )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text="❌ Bekor qilish", callback_data=f"sm:menu:{shop_id}")]]
    )
    await _safe_edit(
        callback,
        "➕ <b>Yangi mahsulot (1/5)</b>\n\nMahsulot nomini yozing (masalan: <i>Medovik 1.5 kg</i>):",
        kb,
    )
    await callback.answer()


@router.callback_query(F.data.startswith("sm:addunit:"))
async def handle_sm_add_unit(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    val = callback.data.split(":", 2)[2]
    state = await get_bot_state(callback.from_user.id)
    draft = dict(state.get("draft") or {})
    if "shop_id" not in draft:
        await callback.answer("Jarayon eskirgan")
        return
    if val != "skip":
        try:
            draft["unit"] = UNIT_PRESETS[int(val)]
        except (ValueError, IndexError):
            draft["unit"] = None
    else:
        draft["unit"] = None

    await _prompt_add_prod_category(callback, draft)
    await callback.answer()


async def _prompt_add_prod_category(
    target: CallbackQuery | Message,
    draft: dict[str, Any],
) -> None:
    if not target.from_user:
        return
    shop_id = int(draft["shop_id"])
    tg_id = target.from_user.id
    async with AsyncSessionLocal() as db:
        cats = list(
            (
                await db.execute(
                    select(ShopCategory)
                    .where(ShopCategory.shop_id == shop_id)
                    .order_by(ShopCategory.sort_order, ShopCategory.id)
                )
            )
            .scalars()
            .all()
        )
    await patch_bot_state(tg_id, fsm="add_prod_cat", draft=draft)
    cat_btns = [
        InlineKeyboardButton(
            text=f"{c.emoji + ' ' if c.emoji else ''}{c.name}",
            callback_data=f"sm:addcat:{c.id}",
        )
        for c in cats
    ]
    rows = [
        *_chunk_buttons(cat_btns, 2),
        [InlineKeyboardButton(text="⏭ Kategoriyasiz", callback_data="sm:addcat:none")],
        [InlineKeyboardButton(text="❌ Bekor qilish", callback_data=f"sm:menu:{shop_id}")],
    ]
    text = "📁 <b>4/5. Kategoriyani tanlang:</b>"
    kb = InlineKeyboardMarkup(inline_keyboard=rows)
    if isinstance(target, CallbackQuery):
        await _safe_edit(target, text, kb)
    else:
        await target.answer(text, reply_markup=kb)


@router.callback_query(F.data.startswith("sm:addcat:"))
async def handle_sm_add_cat(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    val = callback.data.split(":", 2)[2]
    state = await get_bot_state(callback.from_user.id)
    draft = dict(state.get("draft") or {})
    if "shop_id" not in draft:
        await callback.answer("Jarayon eskirgan")
        return
    draft["category_id"] = None if val == "none" else int(val)
    shop_id = int(draft["shop_id"])
    await patch_bot_state(callback.from_user.id, fsm="add_prod_photo", draft=draft)
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="⏭ Rasmsiz saqlash", callback_data="sm:addsave")],
            [InlineKeyboardButton(text="❌ Bekor qilish", callback_data=f"sm:menu:{shop_id}")],
        ]
    )
    await _safe_edit(
        callback,
        "🖼 <b>5/5. Mahsulot rasmini yuboring</b>\n\nRasm yuboring (avtomatik WebP ≤150 KB ga siqiladi) yoki <b>Rasmsiz saqlash</b> tugmasini bosing:",
        kb,
    )
    await callback.answer()


@router.callback_query(F.data == "sm:addsave")
async def handle_sm_add_save_no_photo(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.message:
        return
    state = await get_bot_state(callback.from_user.id)
    draft = dict(state.get("draft") or {})
    if "shop_id" not in draft or "name" not in draft or "price" not in draft:
        await callback.answer("Ma'lumotlar to'liq emas", show_alert=True)
        return
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        await _finish_add_product(callback.message, db, user, draft, image_url=None)
    await callback.answer()


async def _show_product_detail(callback: CallbackQuery, db: AsyncSession, product: ShopProduct) -> None:
    cat_name = "Kategoriyasiz"
    if product.category_id:
        c = (await db.execute(select(ShopCategory).where(ShopCategory.id == product.category_id))).scalar_one_or_none()
        if c:
            cat_name = f"{c.emoji + ' ' if c.emoji else ''}{c.name}"

    st_label = "✅ Mavjud" if product.is_available else "⛔ Tugadi (stop-list)"
    img_label = "🖼 Rasm: Bor" if product.image_url else "🖼 Rasm: Yo'q"
    deal_info = describe_deal(product) if await deals_enabled(db, product.shop_id) else None
    text = (
        f"🛍 <b>{html.escape(product.name)}</b>\n"
        f"💰 Narxi: <b>{int(product.price):,} so'm</b>"
        f"{' · ' + html.escape(product.unit) if product.unit else ''}\n"
        f"📁 Kategoriya: {html.escape(cat_name)}\n"
        f"📌 Holat: <b>{st_label}</b>\n"
        f"{'🏷 ' + html.escape(deal_info) + chr(10) if deal_info else ''}"
        f"{img_label}"
    )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="⛔ Stop-listga olish" if product.is_available else "✅ Mavjud qilish",
                    callback_data=f"sm:ptoggle:{product.id}",
                )
            ],
            [
                InlineKeyboardButton(text="✏️ Nomini o'zgartirish", callback_data=f"sm:pedit_name:{product.id}"),
                InlineKeyboardButton(text="💰 Narxini o'zgartirish", callback_data=f"sm:pedit_price:{product.id}"),
            ],
            [
                InlineKeyboardButton(text="🖼 Rasmini o'zgartirish", callback_data=f"sm:pedit_photo:{product.id}"),
                InlineKeyboardButton(text="🗑 O'chirish", callback_data=f"sm:pdel:{product.id}"),
            ],
            [InlineKeyboardButton(text="⬅️ Menyuga qaytish", callback_data=f"sm:menu:{product.shop_id}")],
        ]
    )
    await _safe_edit(callback, text, kb)


@router.callback_query(F.data.startswith("sm:prod:"))
async def handle_sm_prod_detail(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    prod_id = int(callback.data.split(":", 2)[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        prod = (await db.execute(select(ShopProduct).where(ShopProduct.id == prod_id))).scalar_one_or_none()
        if prod is None or await _get_owned_shop_by_id(db, prod.shop_id, user.id) is None:
            await callback.answer("Mahsulot topilmadi", show_alert=True)
            return
        await _show_product_detail(callback, db, prod)
    await callback.answer()


@router.callback_query(F.data.startswith("sm:ptoggle:"))
async def handle_sm_prod_toggle(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    prod_id = int(callback.data.split(":", 2)[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        prod = (await db.execute(select(ShopProduct).where(ShopProduct.id == prod_id))).scalar_one_or_none()
        if prod is None or await _get_owned_shop_by_id(db, prod.shop_id, user.id) is None:
            await callback.answer("Mahsulot topilmadi", show_alert=True)
            return
        if (
            not prod.is_available
            and is_expired(prod.expires_on)
            and await deals_enabled(db, prod.shop_id)
        ):
            await callback.answer(EXPIRED_MESSAGE, show_alert=True)
            return
        prod.is_available = not prod.is_available
        await db.commit()
        await db.refresh(prod)
        await _show_product_detail(callback, db, prod)
    await callback.answer("Holat yangilandi")


@router.callback_query(F.data.startswith("sm:pdel:"))
async def handle_sm_prod_delete(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    prod_id = int(callback.data.split(":", 2)[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        prod = (await db.execute(select(ShopProduct).where(ShopProduct.id == prod_id))).scalar_one_or_none()
        if prod is None:
            await callback.answer("Topilmadi")
            return
        shop = await _get_owned_shop_by_id(db, prod.shop_id, user.id)
        if shop is None:
            await callback.answer("Ruxsat yo'q", show_alert=True)
            return
        await db.delete(prod)
        await db.commit()
        text, kb = await _seller_menu_payload(db, shop)
    await _safe_edit(callback, text, kb)
    await callback.answer("Mahsulot o'chirildi")


@router.callback_query(F.data.startswith("sm:pedit_"))
async def handle_sm_prod_edit_prompt(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    parts = callback.data.split(":", 2)
    action, prod_id = parts[1], int(parts[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        prod = (await db.execute(select(ShopProduct).where(ShopProduct.id == prod_id))).scalar_one_or_none()
        if prod is None or await _get_owned_shop_by_id(db, prod.shop_id, user.id) is None:
            await callback.answer("Mahsulot topilmadi", show_alert=True)
            return

    fsm_map = {
        "pedit_name": ("edit_prod_name", f"✏️ <b>{html.escape(prod.name)}</b> uchun yangi nom yozing:"),
        "pedit_price": ("edit_prod_price", f"💰 <b>{html.escape(prod.name)}</b> uchun yangi narxni kiriting (so'm):"),
        "pedit_photo": ("edit_prod_photo", f"🖼 <b>{html.escape(prod.name)}</b> uchun yangi rasm yuboring:"),
    }
    fsm, prompt = fsm_map[action]
    await patch_bot_state(
        callback.from_user.id,
        fsm=fsm,
        draft={"product_id": prod.id, "shop_id": prod.shop_id},
    )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text="❌ Bekor qilish", callback_data=f"sm:prod:{prod.id}")]]
    )
    await _safe_edit(callback, prompt, kb)
    await callback.answer()


# =====================================================================
# SHAXSIY SUB-BOT ULASH (sb:*)
# =====================================================================


@router.callback_query(F.data.startswith("sb:menu:"))
async def handle_sb_menu(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    await clear_bot_state(callback.from_user.id, ["fsm", "draft"])
    shop_id = int(callback.data.split(":", 2)[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        shop = await _get_owned_shop_by_id(db, shop_id, user.id)
        if shop is None:
            await callback.answer("Do'kon topilmadi", show_alert=True)
            return
        text, kb = await _subbot_menu_payload(db, user, shop)
    await _safe_edit(callback, text, kb)
    await callback.answer()


@router.callback_query(F.data.startswith("sb:upgrade:"))
async def handle_sb_upgrade(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    shop_id = int(callback.data.split(":", 2)[2])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        shop = await _get_owned_shop_by_id(db, shop_id, user.id)
        if shop is None:
            await callback.answer("Do'kon topilmadi", show_alert=True)
            return
        try:
            sub = await upgrade_subscription_from_wallet(db, user, "shop", shop.id)
        except HTTPException as exc:
            await callback.answer(str(exc.detail), show_alert=True)
            return
        text, kb = await _subbot_menu_payload(db, user, shop)
    if sub.plan == "free":
        header = "✅ <b>Qo'shilish to'lovi to'landi — Abadiy Bepul tarif faollashtirildi!</b>"
        toast = "Qo'shilish to'lovi tasdiqlandi!"
    else:
        header = "✅ <b>PRO tarif 30 kunga yoqildi!</b>"
        toast = "PRO yoqildi!"
    await _safe_edit(callback, f"{header}\n\n{text}", kb)
    await callback.answer(toast)


@router.callback_query(F.data.startswith("sb:topup:"))
async def handle_sb_topup_menu(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    shop_id = int(callback.data.split(":", 2)[2])
    amounts = [
        settings.SHOP_JOIN_FEE,
        settings.PRO_SHOP_MONTHLY_PRICE,
        settings.PRO_SHOP_MONTHLY_PRICE * 3,
    ]
    rows = [
        [
            InlineKeyboardButton(
                text=f"💵 {amt:,} so'm",
                callback_data=f"sb:topup_amt:{shop_id}:{amt}",
            )
        ]
        for amt in amounts
    ]
    rows.append([InlineKeyboardButton(text="⬅️ Orqaga", callback_data=f"sb:menu:{shop_id}")])
    await _safe_edit(
        callback,
        "💳 <b>Hamyonni to'ldirish</b>\n\nTo'ldirish summasini tanlang:",
        InlineKeyboardMarkup(inline_keyboard=rows),
    )
    await callback.answer()


@router.callback_query(F.data.startswith("sb:topup_amt:"))
async def handle_sb_topup_amount(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    parts = callback.data.split(":")
    shop_id, amount = int(parts[2]), int(parts[3])
    qr_cfg = get_qr_topup_config()
    inline_rows: list[list[InlineKeyboardButton]] = []
    qr_row: list[InlineKeyboardButton] = []
    if qr_cfg["click_qr_url"] or qr_cfg["click_pay_url"]:
        qr_row.append(
            InlineKeyboardButton(
                text="📱 Click QR",
                callback_data=f"sb:qr:{shop_id}:click_qr:{amount}",
            )
        )
    if qr_cfg["paynet_qr_url"] or qr_cfg["paynet_pay_url"]:
        qr_row.append(
            InlineKeyboardButton(
                text="🟩 Paynet QR",
                callback_data=f"sb:qr:{shop_id}:paynet_qr:{amount}",
            )
        )
    if qr_row:
        inline_rows.append(qr_row)
    inline_rows.append(
        [
            InlineKeyboardButton(
                text="🔵 Click orqali",
                callback_data=f"sb:pay:{shop_id}:click:{amount}",
            ),
            InlineKeyboardButton(
                text="🟢 Payme orqali",
                callback_data=f"sb:pay:{shop_id}:payme:{amount}",
            ),
        ]
    )
    inline_rows.append([InlineKeyboardButton(text="⬅️ Orqaga", callback_data=f"sb:topup:{shop_id}")])
    kb = InlineKeyboardMarkup(inline_keyboard=inline_rows)
    await _safe_edit(
        callback,
        f"💳 <b>Summa: {amount:,} so'm</b>\n\nTo'lov usulini tanlang:",
        kb,
    )
    await callback.answer()


@router.callback_query(F.data.startswith("sb:qr:"))
async def handle_sb_qr_show(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data or not callback.message:
        return
    parts = callback.data.split(":")
    shop_id, provider, amount = int(parts[2]), parts[3], int(parts[4])
    qr_cfg = get_qr_topup_config()
    if provider == "click_qr":
        title = "📱 Click QR orqali to'lov"
        qr_url = qr_cfg["click_qr_url"]
        pay_url = qr_cfg["click_pay_url"]
    else:
        title = "🟩 Paynet QR orqali to'lov"
        qr_url = qr_cfg["paynet_qr_url"]
        pay_url = qr_cfg["paynet_pay_url"]

    extra_lines: list[str] = []
    if qr_cfg["card_number"]:
        holder = f" ({html.escape(qr_cfg['card_holder'])})" if qr_cfg["card_holder"] else ""
        extra_lines.append(f"💳 Karta: <code>{html.escape(qr_cfg['card_number'])}</code>{holder}")
    if qr_cfg["admin_contact"]:
        extra_lines.append(f"📩 Admin: {html.escape(qr_cfg['admin_contact'])}")

    caption = (
        f"<b>{title}</b>\n"
        f"💵 Summa: <b>{amount:,} so'm</b>\n"
        f"🆔 Sizning ID: <code>{callback.from_user.id}</code>\n\n"
        + ("\n".join(extra_lines) + "\n\n" if extra_lines else "")
        + "QR kodni skanerlab to'lov qiling va <b>«✅ To'lov qildim»</b> tugmasini bosing."
    )
    rows: list[list[InlineKeyboardButton]] = []
    if pay_url:
        rows.append([InlineKeyboardButton(text="🔗 Ilovada ochish", url=pay_url)])
    rows.append(
        [
            InlineKeyboardButton(
                text="✅ To'lov qildim (Adminga xabar)",
                callback_data=f"sb:qr_paid:{shop_id}:{provider}:{amount}",
            )
        ]
    )
    rows.append([InlineKeyboardButton(text="⬅️ Orqaga", callback_data=f"sb:topup_amt:{shop_id}:{amount}")])
    kb = InlineKeyboardMarkup(inline_keyboard=rows)

    if qr_url and qr_url.startswith(("http://", "https://")):
        try:
            await callback.message.answer_photo(photo=qr_url, caption=caption, reply_markup=kb)
            await callback.answer()
            return
        except Exception:
            pass

    await _safe_edit(callback, caption, kb)
    await callback.answer()


@router.callback_query(F.data.startswith("sb:qr_paid:"))
async def handle_sb_qr_paid(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    parts = callback.data.split(":")
    shop_id, provider, amount = int(parts[2]), parts[3], int(parts[4])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        invoice = await create_payment_invoice(db, user, provider, Decimal(amount))
        await notify_admins_qr_topup(user, provider, Decimal(amount), invoice_id=invoice.id)
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="⬅️ To'lov va Bot menyusi", callback_data=f"sb:menu:{shop_id}")]
        ]
    )
    await callback.answer("✅ Adminga xabar yuborildi!", show_alert=True)
    await _safe_edit(
        callback,
        f"✅ <b>To'lov xabari adminga yuborildi!</b> (So'rov #{invoice.id})\n\n"
        f"Summa: <b>{amount:,} so'm</b>\n"
        "Admin to'lovni tasdiqlashi bilan balansingiz yangilanadi va sizga xabar keladi.",
        kb,
    )


@router.callback_query(F.data.startswith("adm_topup_inv:"))
async def handle_admin_topup_invoice_approve(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    if callback.from_user.id not in settings.admin_telegram_ids:
        await callback.answer("⛔ Ruxsat yo'q", show_alert=True)
        return
    try:
        invoice_id = int(callback.data.split(":", 1)[1])
    except ValueError:
        await callback.answer("Noto'g'ri so'rov", show_alert=True)
        return

    async with AsyncSessionLocal() as db:
        try:
            invoice, created = await complete_payment_invoice(
                db,
                invoice_id=invoice_id,
                external_id=f"admin:{callback.from_user.id}",
            )
        except ValueError as exc:
            await callback.answer(f"⚠️ {exc}", show_alert=True)
            await _safe_edit(
                callback,
                f"⚠️ <b>So'rov #{invoice_id}</b>: {html.escape(str(exc))}",
                None,
            )
            return

        user_res = await db.execute(select(User).where(User.id == invoice.user_id))
        target_user = user_res.scalar_one_or_none()
        new_balance = int(target_user.balance) if target_user else 0
        amt_int = int(Decimal(invoice.amount))

    if not created:
        await _safe_edit(
            callback,
            f"ℹ️ <b>So'rov #{invoice_id} allaqachon tasdiqlangan.</b>\n"
            f"Summa: <b>+{amt_int:,} so'm</b> · Balans: <b>{new_balance:,} so'm</b>",
            None,
        )
        await callback.answer("Allaqachon tasdiqlangan!", show_alert=True)
        return

    await _safe_edit(
        callback,
        f"✅ <b>Tasdiqlandi!</b> (So'rov #{invoice_id})\n"
        f"Foydalanuvchi #{invoice.user_id} balansiga <b>+{amt_int:,} so'm</b> qo'shildi.\n"
        f"Yangi balans: <b>{new_balance:,} so'm</b>",
        None,
    )
    await callback.answer("✅ Balans to'ldirildi!")


@router.callback_query(F.data.startswith("adm_topup_inv_reject:"))
async def handle_admin_topup_invoice_reject(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    if callback.from_user.id not in settings.admin_telegram_ids:
        await callback.answer("⛔ Ruxsat yo'q", show_alert=True)
        return
    try:
        invoice_id = int(callback.data.split(":", 1)[1])
    except ValueError:
        await callback.answer("Noto'g'ri so'rov", show_alert=True)
        return

    async with AsyncSessionLocal() as db:
        inv_res = await db.execute(
            select(PaymentInvoice)
            .where(PaymentInvoice.id == invoice_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        invoice = inv_res.scalar_one_or_none()
        if invoice is None:
            await callback.answer("So'rov topilmadi", show_alert=True)
            return
        if invoice.status == "paid":
            await _safe_edit(
                callback,
                f"ℹ️ <b>So'rov #{invoice_id} allaqachon tasdiqlangan</b>, rad etib bo'lmaydi.",
                None,
            )
            await callback.answer("Allaqachon tasdiqlangan!", show_alert=True)
            return
        if invoice.status == "cancelled":
            await _safe_edit(callback, f"❌ <b>So'rov #{invoice_id} allaqachon rad etilgan.</b>", None)
            await callback.answer("Allaqachon rad etilgan")
            return
        invoice.status = "cancelled"
        amt_int = int(Decimal(invoice.amount))
        target_user_id = invoice.user_id
        await db.commit()

    await _safe_edit(
        callback,
        f"❌ <b>Rad etildi.</b> (So'rov #{invoice_id}, foydalanuvchi #{target_user_id}, {amt_int:,} so'm)",
        None,
    )
    await callback.answer("Rad etildi")


@router.callback_query(F.data.startswith("adm_topup:"))
async def handle_admin_topup_approve(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    if callback.from_user.id not in settings.admin_telegram_ids:
        await callback.answer("⛔ Ruxsat yo'q", show_alert=True)
        return
    parts = callback.data.split(":")
    target_user_id, amount = int(parts[1]), int(parts[2])
    # Eski xabarlar uchun takroriy bosilishdan himoya
    ref_id = (
        f"legacy_adm_topup:{callback.message.chat.id}:{callback.message.message_id}"
        if callback.message
        else f"legacy_adm_topup:{target_user_id}:{amount}"
    )
    async with AsyncSessionLocal() as db:
        dup = (
            await db.execute(
                select(WalletTransaction.id).where(WalletTransaction.reference_id == ref_id)
            )
        ).scalar_one_or_none()
        if dup is not None:
            await _safe_edit(callback, "ℹ️ <b>Bu to'lov allaqachon tasdiqlangan.</b>", None)
            await callback.answer("Allaqachon tasdiqlangan!", show_alert=True)
            return
        res = await db.execute(
            select(User).where(User.id == target_user_id).with_for_update()
        )
        target_user = res.scalar_one_or_none()
        if target_user is None:
            await callback.answer("Foydalanuvchi topilmadi", show_alert=True)
            return
        target_user.balance = Decimal(target_user.balance) + Decimal(amount)
        db.add(
            WalletTransaction(
                user_id=target_user.id,
                amount=Decimal(amount),
                tx_type="admin_topup",
                description=f"QR to'lov tasdiqlandi (admin: {callback.from_user.id})",
                reference_id=ref_id,
            )
        )
        await db.commit()
        await db.refresh(target_user)
        new_balance = int(target_user.balance)
        target_tg_id = target_user.telegram_id

    if callback.bot:
        try:
            await callback.bot.send_message(
                chat_id=target_tg_id,
                text=(
                    f"✅ <b>Hamyoningiz to'ldirildi!</b>\n\n"
                    f"➕ Summa: <b>+{amount:,} so'm</b>\n"
                    f"💰 Joriy balans: <b>{new_balance:,} so'm</b>"
                ),
            )
        except Exception:
            pass
    await _safe_edit(
        callback,
        f"✅ <b>Tasdiqlandi!</b> Foydalanuvchi #{target_user_id} balansiga <b>+{amount:,} so'm</b> qo'shildi.\n"
        f"Yangi balans: <b>{new_balance:,} so'm</b>",
        None,
    )
    await callback.answer("✅ Balans to'ldirildi!")


@router.callback_query(F.data.startswith("adm_topup_reject:"))
async def handle_admin_topup_reject(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    if callback.from_user.id not in settings.admin_telegram_ids:
        await callback.answer("⛔ Ruxsat yo'q", show_alert=True)
        return
    parts = callback.data.split(":")
    target_user_id, amount = int(parts[1]), int(parts[2])
    await _safe_edit(
        callback,
        f"❌ <b>Rad etildi.</b> (Foydalanuvchi #{target_user_id}, {amount:,} so'm)",
        None,
    )
    await callback.answer("Rad etildi")


@router.callback_query(F.data.startswith("sb:pay:"))
async def handle_sb_topup_pay(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    parts = callback.data.split(":")
    shop_id, provider, amount = int(parts[2]), parts[3], int(parts[4])
    if provider not in ("click", "payme"):
        await callback.answer("Noto'g'ri to'lov tizimi", show_alert=True)
        return
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        inv = await create_payment_invoice(db, user, provider, Decimal(amount))
        checkout_url = build_checkout_url(inv)

    rows: list[list[InlineKeyboardButton]] = []
    if checkout_url:
        rows.append([InlineKeyboardButton(text=f"💳 {provider.upper()} orqali to'lash", url=checkout_url)])
        msg_text = (
            f"🧾 <b>Hisob-faktura #{inv.id}</b>\n"
            f"Summa: <b>{amount:,} so'm</b> ({provider.upper()})\n\n"
            "Quyidagi tugmani bosib to'lovni amalga oshiring. To'lov tasdiqlangach balansingiz avtomatik yangilanadi."
        )
    else:
        msg_text = (
            f"🧾 <b>Hisob-faktura #{inv.id} yaratildi</b>\n"
            f"Summa: <b>{amount:,} so'm</b> ({provider.upper()})\n\n"
            "⚠️ Hozircha serverda ushbu to'lov shlyuzi kalitlari sozlanmagan. "
            "Administrator bilan bog'laning yoki keyinroq urinib ko'ring."
        )
    rows.append([InlineKeyboardButton(text="⬅️ To'lov va Bot menyusi", callback_data=f"sb:menu:{shop_id}")])
    await _safe_edit(callback, msg_text, InlineKeyboardMarkup(inline_keyboard=rows))
    await callback.answer()


@router.callback_query(F.data.startswith("sb:connect:"))
async def handle_sb_connect_prompt(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    shop_id = int(callback.data.split(":", 2)[2])
    await patch_bot_state(
        callback.from_user.id,
        fsm="connect_bot_token",
        draft={"shop_id": shop_id},
    )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[[InlineKeyboardButton(text="❌ Bekor qilish", callback_data=f"sb:menu:{shop_id}")]]
    )
    await _safe_edit(
        callback,
        "🤖 <b>Shaxsiy botni ulash</b>\n\n"
        "1. @BotFather ga kirib <code>/newbot</code> buyrug'i orqali bot yarating.\n"
        "2. Olingan tokenni (masalan: <code>123456789:AAH...</code>) shu yerga yuboring.\n\n"
        "<i>Xavfsizlik uchun token yozilgan xabaringiz avtomatik o'chiriladi va bazada AES-256 bilan shifrlanadi.</i>",
        kb,
    )
    await callback.answer()


@router.callback_query(F.data.startswith("sb:del:"))
async def handle_sb_disconnect(callback: CallbackQuery) -> None:
    if not callback.from_user or not callback.data:
        return
    parts = callback.data.split(":")
    bot_record_id, shop_id = int(parts[2]), int(parts[3])
    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, callback.from_user)
        shop = await _get_owned_shop_by_id(db, shop_id, user.id)
        if shop is None:
            await callback.answer("Ruxsat yo'q", show_alert=True)
            return
        try:
            await disconnect_custom_bot_service(db, user, bot_record_id)
        except HTTPException as exc:
            await callback.answer(str(exc.detail), show_alert=True)
            return
        text, kb = await _subbot_menu_payload(db, user, shop)
    await _safe_edit(callback, text, kb)
    await callback.answer("Bot uzildi")


# =====================================================================
# FSM INPUT HANDLERLARI (Matn va Rasm)
# =====================================================================


@router.message(F.photo)
async def handle_fsm_photo(message: Message, bot: Bot) -> None:
    if not message.from_user or not message.photo:
        return
    state = await get_bot_state(message.from_user.id)
    fsm = state.get("fsm")
    draft = dict(state.get("draft") or {})
    if fsm not in ("add_prod_photo", "edit_prod_photo"):
        return

    try:
        image_url = await _download_telegram_photo_to_storage(bot, message.photo[-1].file_id)
    except Exception as exc:
        logger.warning("Telegram rasmni yuklashda xatolik: %s", exc)
        await message.answer("❌ Rasmni qayta ishlashda xatolik yuz berdi. Qayta urinib ko'ring.")
        return

    async with AsyncSessionLocal() as db:
        user = await _get_or_create_tg_user(db, message.from_user)
        if fsm == "add_prod_photo":
            await _finish_add_product(message, db, user, draft, image_url=image_url)
            return

        prod_id = int(draft["product_id"])
        prod = (await db.execute(select(ShopProduct).where(ShopProduct.id == prod_id))).scalar_one_or_none()
        if prod is None or await _get_owned_shop_by_id(db, prod.shop_id, user.id) is None:
            await clear_bot_state(message.from_user.id, ["fsm", "draft"])
            await message.answer("Mahsulot topilmadi.")
            return
        prod.image_url = image_url
        await db.commit()
        await clear_bot_state(message.from_user.id, ["fsm", "draft"])
        shop = await _get_owned_shop_by_id(db, prod.shop_id, user.id)
        text, kb = await _seller_menu_payload(db, shop)
        await message.answer(f"✅ <b>{html.escape(prod.name)}</b> rasmi yangilandi!\n\n{text}", reply_markup=kb)


@router.message(F.text)
async def handle_fsm_text(message: Message) -> None:
    if not message.from_user or not message.text:
        return
    raw_text = message.text.strip()
    if raw_text.startswith("/"):
        return

    state = await get_bot_state(message.from_user.id)
    fsm = state.get("fsm")
    draft = dict(state.get("draft") or {})
    if not fsm:
        return

    # --- Yangi do'kon ochish ---
    if fsm == "new_shop_name":
        if len(raw_text) < 2:
            await message.answer("Do'kon nomi kamida 2 ta belgidan iborat bo'lsin:")
            return
        draft["name"] = raw_text[:255]
        await patch_bot_state(message.from_user.id, fsm="new_shop_region", draft=draft)
        reg_btns = [
            InlineKeyboardButton(text=r, callback_data=f"seller:nsr:{idx}")
            for idx, r in enumerate(UZ_REGIONS)
        ]
        rows = [
            *_chunk_buttons(reg_btns, 2),
            [InlineKeyboardButton(text="❌ Bekor qilish", callback_data="seller:menu")],
        ]
        await message.answer(
            f"🏪 Nom: <b>{html.escape(draft['name'])}</b>\n\n📍 <b>2/5. Viloyatni tanlang:</b>",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=rows),
        )
        return

    if fsm == "new_shop_district":
        region_name = str(draft.get("region") or "")
        known_districts = UZ_REGIONS_DISTRICTS.get(region_name, [])
        if known_districts:
            normalized = normalize_district(region_name, raw_text)
            if normalized not in known_districts:
                await message.answer("Iltimos, yuqoridagi tugmalardan shahar yoki tumanni tanlang.")
                return
            draft["district"] = normalized
        else:
            if len(raw_text) < 2:
                await message.answer("Shahar yoki tuman nomini to'g'ri kiriting:")
                return
            draft["district"] = raw_text[:128]
        await patch_bot_state(message.from_user.id, fsm="new_shop_cat", draft=draft)
        cat_btns = [
            InlineKeyboardButton(text=c, callback_data=f"seller:nsc:{idx}")
            for idx, c in enumerate(SHOP_CATEGORIES)
        ]
        rows = [
            *_chunk_buttons(cat_btns, 2),
            [InlineKeyboardButton(text="❌ Bekor qilish", callback_data="seller:menu")],
        ]
        await message.answer(
            f"🏙 Shahar/Tuman: <b>{html.escape(draft['district'])}</b>\n\n🏷 <b>4/5. Sohani tanlang:</b>",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=rows),
        )
        return

    # --- Kategoriya qo'shish ---
    if fsm == "add_cat_name":
        shop_id = int(draft["shop_id"])
        async with AsyncSessionLocal() as db:
            user = await _get_or_create_tg_user(db, message.from_user)
            shop = await _get_owned_shop_by_id(db, shop_id, user.id)
            if shop is None:
                await clear_bot_state(message.from_user.id, ["fsm", "draft"])
                await message.answer("Do'kon topilmadi.")
                return
            cat = ShopCategory(shop_id=shop.id, name=raw_text[:128], sort_order=0)
            db.add(cat)
            await db.commit()
            await clear_bot_state(message.from_user.id, ["fsm", "draft"])
            kb = InlineKeyboardMarkup(
                inline_keyboard=[
                    [InlineKeyboardButton(text="📁 Kategoriyalar", callback_data=f"sm:cats:{shop.id}")],
                    [InlineKeyboardButton(text="➕ Mahsulot qo'shish", callback_data=f"sm:add:{shop.id}")],
                ]
            )
            await message.answer(f"✅ Kategoriya qo'shildi: <b>{html.escape(cat.name)}</b>", reply_markup=kb)
        return

    # --- Mahsulot qo'shish ---
    if fsm == "add_prod_name":
        if len(raw_text) < 1:
            await message.answer("Mahsulot nomini kiriting:")
            return
        draft["name"] = raw_text[:255]
        shop_id = int(draft["shop_id"])
        await patch_bot_state(message.from_user.id, fsm="add_prod_price", draft=draft)
        kb = InlineKeyboardMarkup(
            inline_keyboard=[[InlineKeyboardButton(text="❌ Bekor qilish", callback_data=f"sm:menu:{shop_id}")]]
        )
        await message.answer(
            f"🛍 Nom: <b>{html.escape(draft['name'])}</b>\n\n💰 <b>2/5. Narxini kiriting (so'mda, faqat raqam):</b>",
            reply_markup=kb,
        )
        return

    if fsm == "add_prod_price":
        cleaned_price = re.sub(r"[\s,]+", "", raw_text)
        try:
            price = Decimal(cleaned_price)
            if price <= 0:
                raise InvalidOperation
        except InvalidOperation:
            await message.answer("Narx 0 dan katta raqam bo'lishi kerak (masalan: <code>150000</code>):")
            return
        draft["price"] = str(price)
        shop_id = int(draft["shop_id"])
        await patch_bot_state(message.from_user.id, fsm="add_prod_unit", draft=draft)
        unit_btns = [
            InlineKeyboardButton(text=u, callback_data=f"sm:addunit:{idx}")
            for idx, u in enumerate(UNIT_PRESETS)
        ]
        rows = [
            *_chunk_buttons(unit_btns, 2),
            [InlineKeyboardButton(text="⏭ O'tkazib yuborish", callback_data="sm:addunit:skip")],
            [InlineKeyboardButton(text="❌ Bekor qilish", callback_data=f"sm:menu:{shop_id}")],
        ]
        await message.answer(
            f"💰 Narx: <b>{int(price):,} so'm</b>\n\n📏 <b>3/5. Birlik/o'lchamni tanlang yoki o'zingiz yozing:</b>",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=rows),
        )
        return

    if fsm == "add_prod_unit":
        draft["unit"] = raw_text[:64]
        await _prompt_add_prod_category(message, draft)
        return

    # --- Mavjud mahsulotni tahrirlash ---
    if fsm in ("edit_prod_name", "edit_prod_price"):
        prod_id = int(draft["product_id"])
        async with AsyncSessionLocal() as db:
            user = await _get_or_create_tg_user(db, message.from_user)
            prod = (await db.execute(select(ShopProduct).where(ShopProduct.id == prod_id))).scalar_one_or_none()
            if prod is None:
                await clear_bot_state(message.from_user.id, ["fsm", "draft"])
                await message.answer("Mahsulot topilmadi.")
                return
            shop = await _get_owned_shop_by_id(db, prod.shop_id, user.id)
            if shop is None:
                await clear_bot_state(message.from_user.id, ["fsm", "draft"])
                await message.answer("Ruxsat yo'q.")
                return

            if fsm == "edit_prod_name":
                prod.name = raw_text[:255]
            else:
                cleaned_price = re.sub(r"[\s,]+", "", raw_text)
                try:
                    price = Decimal(cleaned_price)
                    if price <= 0:
                        raise InvalidOperation
                except InvalidOperation:
                    await message.answer("Narx 0 dan katta raqam bo'lishi kerak:")
                    return
                if await apply_due_deals(db, shop.id):
                    await db.refresh(prod)
                prod.price = price
                if prod.compare_at_price is not None and prod.compare_at_price <= price:
                    # Chegirma qolmadi: aks holda tugash sanasida narx pasayib ketardi
                    for field, value in {"compare_at_price": None, **NO_DEAL}.items():
                        setattr(prod, field, value)

            await db.commit()
            await clear_bot_state(message.from_user.id, ["fsm", "draft"])
            text, kb = await _seller_menu_payload(db, shop)
            await message.answer(f"✅ <b>{html.escape(prod.name)}</b> yangilandi!\n\n{text}", reply_markup=kb)
        return

    # --- Shaxsiy bot ulash ---
    if fsm == "connect_bot_token":
        shop_id = int(draft["shop_id"])
        try:
            await message.delete()
        except Exception:
            pass

        async with AsyncSessionLocal() as db:
            user = await _get_or_create_tg_user(db, message.from_user)
            try:
                bot_rec = await register_custom_bot_service(
                    db=db,
                    user=user,
                    token=raw_text,
                    target_type="shop",
                    target_id=shop_id,
                )
            except HTTPException as exc:
                kb = InlineKeyboardMarkup(
                    inline_keyboard=[[InlineKeyboardButton(text="⬅️ Orqaga", callback_data=f"sb:menu:{shop_id}")]]
                )
                await message.answer(f"❌ {html.escape(str(exc.detail))}", reply_markup=kb)
                return

            await clear_bot_state(message.from_user.id, ["fsm", "draft"])
            shop = await _get_owned_shop_by_id(db, shop_id, user.id)
            kb = InlineKeyboardMarkup(
                inline_keyboard=[
                    [InlineKeyboardButton(text="🤖 Bot sozlamalari", callback_data=f"sb:menu:{shop_id}")],
                    [InlineKeyboardButton(text="⬅️ Sotuvchi menyusi", callback_data=f"seller:shop:{shop_id}")],
                ]
            )
            await message.answer(
                f"✅ <b>@{html.escape(bot_rec.bot_username)}</b> shaxsiy botingiz "
                f"<b>{html.escape(shop.name if shop else '')}</b> do'koniga muvaffaqiyatli ulandi!\n\n"
                f"🔗 Bot havolasi: https://t.me/{html.escape(bot_rec.bot_username)}",
                reply_markup=kb,
            )
        return


# =====================================================================
# BUYURTMA HOLATI CALLBACKI (Telegram kanal cheki)
# =====================================================================


@router.callback_query(F.data.startswith("order_status:"))
async def handle_order_status_callback(callback: CallbackQuery) -> None:
    if not callback.data:
        return
    parts = callback.data.split(":")
    if len(parts) != 3:
        await callback.answer("Noto'g'ri buyruq", show_alert=True)
        return

    _, order_id_raw, new_status = parts
    if new_status not in STATUS_LABELS:
        await callback.answer("Noma'lum holat", show_alert=True)
        return

    try:
        order_id = int(order_id_raw)
    except ValueError:
        await callback.answer("Buyurtma ID xato", show_alert=True)
        return

    async with AsyncSessionLocal() as db:
        order_res = await db.execute(select(ShopOrder).where(ShopOrder.id == order_id).with_for_update())
        order = order_res.scalar_one_or_none()
        if order is None:
            await callback.answer("Buyurtma topilmadi", show_alert=True)
            return

        shop_res = await db.execute(select(Shop).where(Shop.id == order.shop_id))
        shop = shop_res.scalar_one_or_none()
        if shop is None:
            await callback.answer("Do'kon topilmadi", show_alert=True)
            return

        # Egadorlik, xodim (ShopStaff) yoki kanal admini tekshiruvi
        actor_tg_id = callback.from_user.id if callback.from_user else None
        owner_res = await db.execute(select(User).where(User.id == shop.owner_id))
        owner = owner_res.scalar_one_or_none()
        is_authorized = bool(owner and actor_tg_id and owner.telegram_id == actor_tg_id)

        if not is_authorized and actor_tg_id:
            staff_res = await db.execute(
                select(ShopStaff)
                .join(User, User.id == ShopStaff.user_id)
                .where(ShopStaff.shop_id == shop.id, User.telegram_id == actor_tg_id)
            )
            if staff_res.scalar_one_or_none() is not None:
                is_authorized = True

        if not is_authorized and actor_tg_id and callback.message and shop.channel_id:
            configured_ch = str(shop.channel_id).strip()
            msg_chat = callback.message.chat
            in_shop_channel = False
            if configured_ch.startswith("@"):
                in_shop_channel = bool(
                    msg_chat.username and f"@{msg_chat.username}".lower() == configured_ch.lower()
                )
            else:
                in_shop_channel = str(msg_chat.id) == configured_ch

            if in_shop_channel and callback.bot:
                try:
                    member = await callback.bot.get_chat_member(msg_chat.id, actor_tg_id)
                    if getattr(member, "status", None) in ("creator", "administrator"):
                        is_authorized = True
                except Exception as exc:
                    logger.warning("Kanal adminini tekshirishda xatolik: %s", exc)

        if not is_authorized:
            await callback.answer(
                "Sizda bu buyurtma holatini o'zgartirish huquqi yo'q",
                show_alert=True,
            )
            return

        changed = set_order_status(order, new_status)
        await db.commit()

    try:
        await callback.answer(f"Holat yangilandi: {STATUS_LABELS[new_status]}")
    except Exception as exc:
        # Tugma javobi eskirgan bo'lishi mumkin; holat saqlangan, xaridor baribir xabar olishi kerak
        logger.warning("Status tugmasiga javob berilmadi: %s", exc)
    if changed:
        await publish_order_status(order_id)


@router.my_chat_member(F.chat.type == "private")
async def handle_bot_blocked_or_restarted(event: ChatMemberUpdated, bot: Bot) -> None:
    async with AsyncSessionLocal() as db:
        res = await db.execute(select(User.id).where(User.telegram_id == event.chat.id))
        user_id = res.scalar_one_or_none()
    if user_id is not None:
        await set_contact(user_id, bot.id, can_message=event.new_chat_member.status == "member")


async def remember_contact_middleware(handler: Any, event: Any, data: dict[str, Any]) -> Any:
    """Shaxsiy chatdan kelgan har bir harakat: shu bot foydalanuvchiga yoza olishini eslab qoladi."""
    result = await handler(event, data)
    message = event.message if isinstance(event, CallbackQuery) else event
    try:
        if event.from_user and message is not None and message.chat.type == "private":
            await touch_contact(event.from_user.id, data["bot"].id)
    except Exception:
        logger.exception("Bot kontaktini saqlashda xatolik")
    return result


def create_dispatcher() -> Dispatcher:
    dp = Dispatcher()
    dp.include_router(tutorial_router)
    dp.include_router(debts_router)
    dp.include_router(my_debts_router)
    dp.include_router(deal_alerts_router)
    dp.include_router(router)
    dp.message.outer_middleware(remember_contact_middleware)
    dp.callback_query.outer_middleware(remember_contact_middleware)
    return dp


dispatcher = create_dispatcher()


async def feed_update(
    bot_token: str,
    update_payload: dict,
    custom_bot: Optional[CustomBot] = None,
) -> None:
    bot = Bot(token=bot_token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    try:
        update = Update.model_validate(update_payload, context={"bot": bot})
        await dispatcher.feed_update(bot, update, custom_bot=custom_bot)
    except Exception:
        logger.exception("Telegram update qayta ishlashda kutilmagan xatolik")
    finally:
        await bot.session.close()
