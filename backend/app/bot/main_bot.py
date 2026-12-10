import logging
from typing import Optional

from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import CommandStart
from aiogram.filters.command import CommandObject
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    Message,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
    Update,
    WebAppInfo,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, User
from app.models.shop import Shop, ShopOrder, ShopOrderItem
from app.services.receipt import (
    STATUS_LABELS,
    build_order_keyboard,
    format_order_receipt_html,
    notify_customer_order_status,
)

logger = logging.getLogger(__name__)

router = Router()


def _mini_app_url(path: str = "") -> str:
    base = settings.WEBHOOK_BASE_URL.rstrip("/")
    if not path:
        return base
    return f"{base}{path}"


@router.message(CommandStart())
async def handle_start(
    message: Message,
    command: CommandObject,
    custom_bot: Optional[CustomBot] = None,
) -> None:
    if not message.from_user:
        return

    args = (command.args or "").strip()

    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(User).where(User.telegram_id == message.from_user.id)
        )
        user = res.scalar_one_or_none()
        if user is None:
            full_name = (
                f"{message.from_user.first_name or ''} {message.from_user.last_name or ''}".strip()
                or f"User {message.from_user.id}"
            )
            user = User(
                telegram_id=message.from_user.id,
                full_name=full_name,
                username=message.from_user.username,
            )
            db.add(user)
            await db.commit()

        # Agar custom sub-bot bo'lsa, faqat o'sha do'kon/korxonani ochamiz
        if custom_bot is not None:
            if custom_bot.target_type == "shop":
                shop_res = await db.execute(select(Shop).where(Shop.id == custom_bot.target_id))
                shop = shop_res.scalar_one_or_none()
                if shop:
                    kb = InlineKeyboardMarkup(
                        inline_keyboard=[
                            [
                                InlineKeyboardButton(
                                    text=f"🛍 {shop.name} do'konini ochish",
                                    web_app=WebAppInfo(url=_mini_app_url(f"/shop/{shop.slug}")),
                                )
                            ]
                        ]
                    )
                    await message.answer(
                        f"Assalomu alaykum! <b>{shop.name}</b> rasmiy botiga xush kelibsiz.",
                        reply_markup=kb,
                    )
                    return
            elif custom_bot.target_type == "company":
                kb = InlineKeyboardMarkup(
                    inline_keyboard=[
                        [
                            InlineKeyboardButton(
                                text="🏭 Sex ERP tizimini ochish",
                                web_app=WebAppInfo(url=_mini_app_url(f"/erp?company_id={custom_bot.target_id}")),
                            )
                        ]
                    ]
                )
                await message.answer(
                    "Assalomu alaykum! Korxona boshqaruv paneliga xush kelibsiz.",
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
                                web_app=WebAppInfo(url=_mini_app_url(f"/shop/{shop.slug}")),
                            )
                        ]
                    ]
                )
                await message.answer(
                    f"<b>{shop.name}</b> do'koniga xush kelibsiz!\nBuyurtma berish uchun tugmani bosing:",
                    reply_markup=kb,
                )
                return

        # Umumiy Super-Bot menyusi
        kb = InlineKeyboardMarkup(
            inline_keyboard=[
                [
                    InlineKeyboardButton(
                        text="🛍 Do'konlar Katalogi",
                        web_app=WebAppInfo(url=_mini_app_url("/catalog")),
                    )
                ],
                [
                    InlineKeyboardButton(
                        text="🎨 Do'kon Konstruktori",
                        web_app=WebAppInfo(url=_mini_app_url("/constructor")),
                    ),
                    InlineKeyboardButton(
                        text="🏭 Sex ERP",
                        web_app=WebAppInfo(url=_mini_app_url("/erp")),
                    ),
                ],
                [
                    InlineKeyboardButton(
                        text="⚽ Futbol Ligasi",
                        web_app=WebAppInfo(url=_mini_app_url("/liga")),
                    )
                ],
            ]
        )
        await message.answer(
            "Assalomu alaykum! <b>Yagona Super-Bot Ekotizimi</b>ga xush kelibsiz.\n\n"
            "• <b>Do'konlar Katalogi</b> — hududingizdagi do'kon va kafelar\n"
            "• <b>Do'kon Konstruktori</b> — o'z onlayn vitrinangizni yig'ish\n"
            "• <b>Sex ERP</b> — ishlab chiqarish va usta hisobi\n"
            "• <b>Futbol Ligasi</b> — turnir jadvali va to'purarlar",
            reply_markup=kb,
        )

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
        res = await db.execute(
            select(User).where(User.telegram_id == message.from_user.id)
        )
        user = res.scalar_one_or_none()
        if user is not None:
            user.phone = message.contact.phone_number
            await db.commit()

    await message.answer(
        f"✅ Raqamingiz saqlandi: <b>{message.contact.phone_number}</b>",
        reply_markup=ReplyKeyboardRemove(),
    )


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
        order_res = await db.execute(select(ShopOrder).where(ShopOrder.id == order_id))
        order = order_res.scalar_one_or_none()
        if order is None:
            await callback.answer("Buyurtma topilmadi", show_alert=True)
            return

        shop_res = await db.execute(select(Shop).where(Shop.id == order.shop_id))
        shop = shop_res.scalar_one_or_none()
        if shop is None:
            await callback.answer("Do'kon topilmadi", show_alert=True)
            return

        order.status = new_status
        await db.commit()
        await db.refresh(order)

        items_res = await db.execute(
            select(ShopOrderItem).where(ShopOrderItem.order_id == order.id)
        )
        items = list(items_res.scalars().all())

        if callback.message:
            try:
                await callback.message.edit_text(
                    text=format_order_receipt_html(shop, order, items),
                    reply_markup=build_order_keyboard(order.id, order.status),
                    disable_web_page_preview=True,
                )
            except Exception as exc:
                logger.warning("Chek matnini tahrirlashda xatolik: %s", exc)

        await notify_customer_order_status(db, shop, order)

    await callback.answer(f"Holat yangilandi: {STATUS_LABELS[new_status]}")


def create_dispatcher() -> Dispatcher:
    dp = Dispatcher()
    dp.include_router(router)
    return dp


dispatcher = create_dispatcher()


def create_main_bot() -> Optional[Bot]:
    token = settings.BOT_TOKEN
    if not token or "DEV_BOT_TOKEN" in token or "REPLACE_WITH_REAL" in token:
        return None
    return Bot(token=token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))


async def feed_update(
    bot_token: str,
    update_payload: dict,
    custom_bot: Optional[CustomBot] = None,
) -> None:
    bot = Bot(token=bot_token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    try:
        update = Update.model_validate(update_payload, context={"bot": bot})
        await dispatcher.feed_update(bot, update, custom_bot=custom_bot)
    finally:
        await bot.session.close()
