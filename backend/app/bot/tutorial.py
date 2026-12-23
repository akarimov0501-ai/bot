from dataclasses import dataclass
import html
from typing import Callable, Optional

from aiogram import F, Router
from aiogram.filters import Command
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
    WebAppInfo,
)

from app.bot.utils import chunk_buttons, mini_app_url, safe_edit
from app.core.config import settings
from app.models.core import CustomBot

tutorial_router = Router()


@dataclass(frozen=True)
class TutorialStep:
    short_title: str
    section: str
    title: str
    body: str
    tip: str
    action_factory: Optional[Callable[[], InlineKeyboardButton]] = None


def _build_steps() -> list[TutorialStep]:
    return [
        TutorialStep(
            short_title="1. Do'kon ochish",
            section="🚀 Boshlash",
            title="30 soniyada do'kon ochish",
            body=(
                "O'z do'koningiz yoki kafengizni 2 usulda ochishingiz mumkin:\n"
                "• <b>Botning o'zida:</b> <code>🏪 Sotuvchi → ➕ Botda yangi do'kon ochish</code> (5 ta oddiy savol: nom, viloyat, tuman, soha, ochiq/yopiq).\n"
                "• <b>Konstruktorda:</b> <code>🎨 Konstruktor</code> tugmasi orqali Mini App ichida.\n\n"
                f"Har bir yangi do'konga avtomatik <b>{settings.SHOP_TRIAL_DAYS} kunlik PRO trial</b> beriladi (karta kiritish shart emas)."
            ),
            tip="Bir akkauntda bir nechta do'kon ochib, «Boshqa do'kon tanlash» orqali boshqarishingiz mumkin.",
            action_factory=lambda: InlineKeyboardButton(
                text="➕ Botda do'kon ochish", callback_data="seller:newshop"
            ),
        ),
        TutorialStep(
            short_title="2. ✨ AI to'ldirish",
            section="✨ Sun'iy Intellekt",
            title="AI bilan do'konni avtomatik to'ldirish",
            body=(
                "Do'kon matnlari va mahsulotlarni qo'lda yozib o'tirmang! Konstruktor tepasidagi "
                "<b>«✨ AI to'ldirish»</b> tugmasini bosing:\n"
                "1️⃣ <b>Promptni nusxalang</b> va ChatGPT, Gemini yoki Claude ga tashlang.\n"
                "2️⃣ AI sizdan do'koningiz haqida oddiy savollar so'raydi va oxirida tayyor <b>JSON</b> yaratadi.\n"
                "3️⃣ JSON ni konstruktorga joylab <b>«✨ Do'konni avtomatik yig'ish»</b> tugmasini bosing.\n\n"
                "Natijada do'kon nomi, shior, dizayn rangi, ish vaqti, yetkazish narxi, FAQ va 15 tagacha mahsulot avtomatik to'ldiriladi!"
            ),
            tip="AI to'ldirgandan keyin o'zgarishlar saqlanishi uchun yuqoridagi «Saqlash» tugmasini bosishni unutmang.",
            action_factory=lambda: InlineKeyboardButton(
                text="🎨 Konstruktorni ochish",
                web_app=WebAppInfo(url=mini_app_url("/constructor?role=seller")),
            ),
        ),
        TutorialStep(
            short_title="3. 🎨 Dizayn & Mavzu",
            section="🎨 Vizual Konstruktor",
            title="Dizayn, Mavzu va Jonli Ko'rinish",
            body=(
                "Konstruktorning <b>«Mavzu»</b> bo'limida do'koningiz ko'rinishini didingizga moslang:\n"
                "• <b>7 ta tayyor palitra:</b> Rose Patisserie, Xurmo Fresh, Ocean Light, Amber Espresso va boshqalar.\n"
                "• <b>Rejimlar:</b> Yorug', Tungi yoki Avto (mijoz Telegram mavzusiga moslashadi).\n"
                "• <b>Mahsulotlar ko'rinishi:</b> 2 ustunli setka, Ro'yxat yoki Katta kartochkalar.\n\n"
                "O'ng tarafdagi telefon ekranida (<b>Jonli ko'rinish</b>) barcha o'zgarishlar darhol ko'rinadi."
            ),
            tip="Qaysi rangni tanlamang, tizim matn va tugma kontrastini (WCAG) avtomatik o'qiladigan qilib moslaydi.",
            action_factory=lambda: InlineKeyboardButton(
                text="🎨 Konstruktorni ochish",
                web_app=WebAppInfo(url=mini_app_url("/constructor?role=seller")),
            ),
        ),
        TutorialStep(
            short_title="4. 🖼 Logo & Banner",
            section="🎨 Vizual Konstruktor",
            title="Logo, Hero muqova va Aksiya bannerlari",
            body=(
                "<b>«Branding»</b> bo'limida do'koningizga brend ko'rinishini bering:\n"
                "• <b>Logo va Hero banner</b> yuklang — barcha rasmlar serverda avtomatik siqilib "
                f"(<b>WebP ≤{settings.MAX_IMAGE_KB} KB</b>) chaqmoqdek tez ochiladi.\n"
                "• <b>5 tagacha aksiya banneri</b> qo'shing va har birini kerakli mahsulot kategoriyasiga bog'lang."
            ),
            tip="Bannerga bosilganda mijoz avtomatik ravishda o'sha kategoriyadagi mahsulotlarga o'tadi.",
        ),
        TutorialStep(
            short_title="5. ✍️ Matn & FAQ",
            section="🎨 Vizual Konstruktor",
            title="Matnlar, Bloklar tartibi va FAQ",
            body=(
                "• <b>«Matnlar»</b> bo'limida Hero sarlavha, e'lon lentasi, «Savatga» / «Buyurtma berish» tugma matnlari, "
                "telefon, Telegram/Instagram havolalarini hamda <b>FAQ (Ko'p so'raladigan savollar)</b> ni tahrirlang.\n"
                "• <b>«Bloklar»</b> bo'limida vitrinadagi 7 ta qismning joylashuv tartibini o'zgartiring yoki keraksizini yashiring."
            ),
            tip="Yuqori qismdagi «E'lon» matniga aksiya yoki bepul yetkazish shartini yozsangiz, mijozlar darhol ko'radi.",
        ),
        TutorialStep(
            short_title="6. 📋 Menyu & Rasm",
            section="🛍 Mahsulotlar",
            title="Botda va Ilovada Menyu Boshqaruvi",
            body=(
                "Kategoriyalar va mahsulotlarni xohlagan joyingizda boshqaring:\n"
                "• <b>Botning o'zida:</b> <code>🏪 Sotuvchi → 📋 Menyuni boshqarish</code> — 5 bosqichda "
                "(Nom → Narx → Birlik → Kategoriya → Rasm) mahsulot qo'shing, narx yoki rasmni tahrirlang.\n"
                "• <b>Konstruktorda («Mahsulotlar»):</b> har bir mahsulotga <b>5 tagacha rasm</b>, eski narx (chegirma ko'rsatish) va batafsil tavsif qo'shing."
            ),
            tip="Bot chatiga oddiy rasm yuborsangiz kifoya — u avtomatik WebP formatga siqilib mahsulotga biriktiriladi.",
            action_factory=lambda: InlineKeyboardButton(
                text="🏪 Sotuvchi bo'limiga o'tish", callback_data="seller:menu"
            ),
        ),
        TutorialStep(
            short_title="7. ⛔ Stop-list",
            section="🛍 Mahsulotlar",
            title="Stop-list (Vaqtincha yopish)",
            body=(
                "Biror taom yoki mahsulot tugab qolsa, uni o'chirib yuborish shart emas:\n"
                "• Botda mahsulotni tanlab <b>«⛔ Stop-listga olish»</b> tugmasini bosing (yoki Konstruktorda holatini o'chiring).\n"
                "• Mahsulot mijozlar vitrinasidan darhol yashirinadi va savatga qo'shib bo'lmaydi.\n"
                "• Qayta tayyor bo'lganda 1 bosishda <b>«✅ Mavjud qilish»</b> orqali ochasiz."
            ),
            tip="Mijoz savatida stop-listdagi mahsulot bo'lsa ham, tizim noto'g'ri buyurtma ketishining oldini oladi.",
        ),
        TutorialStep(
            short_title="8. 📦 Kanal cheki",
            section="📦 Buyurtmalar",
            title="Telegram Kanal Cheki va Jonli Status",
            body=(
                "Konstruktorning <b>«Do'kon»</b> bo'limida buyurtmalar keladigan Telegram kanal/guruh ID sini kiriting.\n"
                "Mijoz buyurtma berganda kanalga:\n"
                "• To'liq HTML chek (tovarlar, summa, manzil/GPS, karta to'lovi cheki rasmi);\n"
                "• <b>4 ta jonli tugma:</b> <code>Qabul qilish → Tayyorlash → Yo'lda → Yakunlandi</code> tushadi.\n\n"
                "Status bosilganda mijozga bot orqali avtomatik xabar boradi!"
            ),
            tip="Botni kanalga admin qiling va «Kanalni tekshirish» tugmasini bosing. Kanal bo'lmasa, cheklar shaxsiy chatingizga keladi.",
        ),
        TutorialStep(
            short_title="9. 📊 Analitika",
            section="📦 Buyurtmalar",
            title="Buyurtmalar Paneli va Savdo Analitikasi",
            body=(
                "<b>«Buyurtmalar»</b> sahifasida barcha buyurtmalarni status bo'yicha saralash, qidirish va 1 bosishda "
                "keyingi bosqichga o'tkazish mumkin (kanal tugmalari bilan 2 tomonlama sinxron).\n"
                "<b>«Analitika»</b> bo'limida esa:\n"
                "• <b>7 kunlik va 30 kunlik</b> tushum;\n"
                "• Buyurtmalar soni va o'rtacha chek;\n"
                "• Eng ko'p sotilgan TOP mahsulotlarni kuzatasiz."
            ),
            tip="Mijozlar ham o'z buyurtmalari holatini «Mening buyurtmalarim» sahifasida jonli ko'ra oladi.",
            action_factory=lambda: InlineKeyboardButton(
                text="📦 Buyurtmalar paneli",
                web_app=WebAppInfo(url=mini_app_url("/orders?role=seller")),
            ),
        ),
        TutorialStep(
            short_title="10. 🎟 Promo-kod",
            section="📈 Marketing",
            title="Promo-kodlar (Chegirma tizimi)",
            body=(
                "Konstruktorning <b>«Marketing»</b> bo'limida xaridorlar uchun promo-kodlar yarating (masalan: <code>SALE15</code>):\n"
                "• <b>Chegirma turi:</b> foiz (%) yoki aniq summa (so'm);\n"
                "• <b>Cheklovlar:</b> minimal buyurtma summasi va maksimal foydalanish soni;\n"
                "• Istalgan vaqtda promo-kodni faollashtirish yoki o'chirish mumkin."
            ),
            tip="Promo-kodni Hero «E'lon» matniga yoki Broadcast xabariga qo'shsangiz, buyurtmalar soni tez oshadi.",
        ),
        TutorialStep(
            short_title="11. 📢 Broadcast",
            section="📈 Marketing",
            title="Mijozlarga Xabarnoma (Broadcast)",
            body=(
                "<b>«Marketing → Mijozlarga Xabarnoma»</b> orqali do'koningizdan buyurtma bergan mijozlarga "
                "yangi aksiya, chegirma yoki yangi menyu haqida to'g'ridan-to'g'ri Telegram xabar yuboring.\n\n"
                "Tizim necha nafar mijozga xabar yetib borishini oldindan ko'rsatadi (har 10 daqiqada 1 marta, PRO/Trial tarifda)."
            ),
            tip="Qisqa, aniq taklif va promo-kod yozilgan xabarlar eng yaxshi natija beradi.",
        ),
        TutorialStep(
            short_title="12. 👥 Xodimlar",
            section="📈 Marketing",
            title="Xodimlar (Operator va Menejer)",
            body=(
                "Do'konni jamoa bilan boshqaring: <b>«Marketing → Xodimlar»</b> bo'limida xodimning Telegram ID sini qo'shing.\n"
                "• <b>Operator</b> — buyurtma statusini o'zgartiradi va stop-listni boshqaradi.\n"
                "• <b>Menejer</b> — buyurtmalardan tashqari mahsulotlar va analitikani ham ko'radi."
            ),
            tip="Xodim o'z Telegram ID sini botga kirib yoki @userinfobot orqali bilib olishi mumkin.",
        ),
        TutorialStep(
            short_title="13. 🤖 Shaxsiy bot",
            section="🤖 Avtomatlashtirish",
            title="Shaxsiy Sub-Bot Ulash (@BotFather)",
            body=(
                "O'z brendingiz nomidagi alohida botga ega bo'ling:\n"
                "1️⃣ Telegramda <b>@BotFather</b> ga kirib <code>/newbot</code> orqali bot yarating va token oling.\n"
                "2️⃣ Botda (<code>🤖 Shaxsiy botni ulash</code>) yoki Konstruktorda (<code>To'lov &amp; Bot</code>) tokenni kiriting.\n\n"
                "Mijozlar sizning botingizga kirganda <b>faqat sizning do'koningiz</b> ochiladi, "
                "cheklar va status xabarlari ham o'sha bot nomidan boradi!"
            ),
            tip="Xavfsizlik uchun botga yuborilgan token xabari darhol o'chiriladi va bazada AES-256 bilan shifrlanadi.",
        ),
        TutorialStep(
            short_title="14. 💳 To'lov & Tarif",
            section="⚙️ Sozlamalar & Tarif",
            title="To'lovlar, Katalog va Tariflar",
            body=(
                "• <b>To'lov &amp; Yetkazish:</b> Naqd va Karta to'lovi (karta chekini yuklash bilan), yetkazish narxi, "
                "bepul yetkazish chegarasi, ish vaqti va kunlarini sozlang.\n"
                "• <b>Ochiq / Yopiq rejim:</b> Ochiq rejimda do'kon umumiy katalogda (Viloyat → Tuman → Soha) ko'rinadi; "
                "yopiq rejimda esa faqat maxsus havola orqali.\n"
                f"• <b>Tariflar:</b> {settings.SHOP_TRIAL_DAYS} kun Trial → <b>{settings.SHOP_JOIN_FEE:,} so'm</b> bir martalik "
                f"Qo'shilish to'lovi (Abadiy Bepul: {settings.SHOP_FREE_PRODUCT_LIMIT} mahsulot, {settings.FREE_CUSTOM_BOT_LIMIT} sub-bot) "
                f"yoki <b>PRO ({settings.PRO_SHOP_MONTHLY_PRICE:,} so'm/oy)</b>: cheksiz mahsulot, broadcast va "
                f"{settings.PRO_CUSTOM_BOT_LIMIT} tagacha sub-bot. Balansni Click, Payme yoki QR orqali to'ldirish mumkin."
            ),
            tip="Xaridor sifatida ham «🛒 Xaridor» bo'limidan hududingizdagi barcha do'konlarni topib buyurtma berishingiz mumkin.",
            action_factory=lambda: InlineKeyboardButton(
                text="🛍 Mini do'kon (Katalog)",
                web_app=WebAppInfo(url=mini_app_url("/catalog?role=buyer")),
            ),
        ),
    ]


def build_tutorial_intro_payload() -> tuple[str, InlineKeyboardMarkup]:
    steps = _build_steps()
    text = (
        f"📖 <b>Bot bo'yicha qisqa Tutorial ({len(steps)} ta asosiy funksiya)</b>\n\n"
        "Platformadan maksimal foyda olish uchun 1 daqiqada asosiy imkoniyatlar bilan tanishing:\n"
        "• 🚀 30 soniyada do'kon ochish va <b>✨ AI bilan avtomatik to'ldirish</b>\n"
        "• 🎨 Dizayn konstruktori, Logo/Bannerlar, Matnlar va FAQ\n"
        "• 📋 Menyu, Stop-list, Kanal cheki va Analitika\n"
        "• 🎟 Promo-kodlar, Broadcast, Xodimlar va 🤖 Shaxsiy Sub-Bot\n\n"
        "Qayerdan boshlaymiz?"
    )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text=f"🚀 Tutorialni boshlash (1/{len(steps)})",
                    callback_data="tutorial:step:0",
                )
            ],
            [
                InlineKeyboardButton(
                    text="✨ AI bilan to'ldirish (2-qadam)",
                    callback_data="tutorial:step:1",
                )
            ],
            [
                InlineKeyboardButton(
                    text=f"📋 Barcha {len(steps)} ta funksiya",
                    callback_data="tutorial:home",
                ),
                InlineKeyboardButton(
                    text="✅ Yopish",
                    callback_data="tutorial:dismiss",
                ),
            ],
        ]
    )
    return text, kb


def build_tutorial_home_payload() -> tuple[str, InlineKeyboardMarkup]:
    steps = _build_steps()
    lines = [
        f"📖 <b>Qo'llanma (Tutorial) — {len(steps)} ta asosiy funksiya</b>",
        "",
        "Kerakli funksiyani tanlang yoki 1-qadamdan boshlab ketma-ket ko'ring:",
    ]
    step_buttons = [
        InlineKeyboardButton(
            text=step.short_title,
            callback_data=f"tutorial:step:{idx}",
        )
        for idx, step in enumerate(steps)
    ]
    rows: list[list[InlineKeyboardButton]] = [
        [
            InlineKeyboardButton(
                text=f"🚀 1-qadamdan boshlash (1/{len(steps)})",
                callback_data="tutorial:step:0",
            )
        ],
        *chunk_buttons(step_buttons, 2),
        [InlineKeyboardButton(text="🏠 Bosh menyu", callback_data="start:menu")],
    ]
    return "\n".join(lines), InlineKeyboardMarkup(inline_keyboard=rows)


def build_tutorial_step_payload(idx: int) -> tuple[str, InlineKeyboardMarkup]:
    steps = _build_steps()
    total = len(steps)
    idx = max(0, min(idx, total - 1))
    step = steps[idx]

    text = (
        f"📖 <b>Tutorial · {idx + 1}/{total}</b> · {html.escape(step.section)}\n\n"
        f"<b>{html.escape(step.title)}</b>\n\n"
        f"{step.body}\n\n"
        f"💡 <i>Maslahat: {html.escape(step.tip)}</i>"
    )

    rows: list[list[InlineKeyboardButton]] = []
    if step.action_factory is not None:
        rows.append([step.action_factory()])

    nav_row: list[InlineKeyboardButton] = []
    if idx > 0:
        nav_row.append(
            InlineKeyboardButton(text="⬅️ Oldingi", callback_data=f"tutorial:step:{idx - 1}")
        )
    nav_row.append(InlineKeyboardButton(text="📋 Ro'yxat", callback_data="tutorial:home"))
    if idx < total - 1:
        nav_row.append(
            InlineKeyboardButton(text="Keyingi ➡️", callback_data=f"tutorial:step:{idx + 1}")
        )
    else:
        nav_row.append(InlineKeyboardButton(text="🏁 Yakunlash", callback_data="tutorial:done"))
    rows.append(nav_row)
    rows.append([InlineKeyboardButton(text="🏠 Bosh menyu", callback_data="start:menu")])
    return text, InlineKeyboardMarkup(inline_keyboard=rows)


@tutorial_router.message(Command("tutorial", "help"))
async def handle_tutorial_command(
    message: Message,
    custom_bot: Optional[CustomBot] = None,
) -> None:
    if custom_bot is not None and custom_bot.target_type == "shop":
        await message.answer(
            "🛍 <b>Xaridor qo'llanmasi</b>\n\n"
            "• <b>Menyuni ko'rish:</b> do'kon tugmasini bosib Mini App vitrinasini yoki chat menyusini oching.\n"
            "• <b>Buyurtma berish:</b> mahsulotlarni savatga qo'shing, yetkazish/olib ketish va to'lov turini tanlang.\n"
            "• <b>Status kuzatish:</b> sotuvchi buyurtmani qabul qilishi bilan sizga shu chatda xabar keladi."
        )
        return

    text, kb = build_tutorial_home_payload()
    await message.answer(text, reply_markup=kb, disable_web_page_preview=True)


@tutorial_router.callback_query(F.data == "tutorial:home")
async def handle_tutorial_home(callback: CallbackQuery) -> None:
    text, kb = build_tutorial_home_payload()
    await safe_edit(callback, text, kb)
    await callback.answer()


@tutorial_router.callback_query(F.data.startswith("tutorial:step:"))
async def handle_tutorial_step(callback: CallbackQuery) -> None:
    if not callback.data:
        return
    try:
        idx = int(callback.data.split(":", 2)[2])
    except ValueError:
        idx = 0
    text, kb = build_tutorial_step_payload(idx)
    await safe_edit(callback, text, kb)
    await callback.answer()


@tutorial_router.callback_query(F.data == "tutorial:done")
async def handle_tutorial_done(callback: CallbackQuery) -> None:
    steps = _build_steps()
    text = (
        f"🎉 <b>Tabriklaymiz! Barcha {len(steps)} ta asosiy funksiya bilan tanishib chiqdingiz.</b>\n\n"
        "Endi o'z do'koningizni ochishingiz, <b>✨ AI bilan to'ldirish</b> orqali 30 soniyada ishga tushirishingiz "
        "yoki xaridor sifatida do'konlarni ko'rishingiz mumkin.\n\n"
        "Istalgan vaqtda <code>/tutorial</code> buyrug'i bilan qo'llanmaga qaytishingiz mumkin."
    )
    kb = InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="➕ Yangi do'kon ochish", callback_data="seller:newshop"),
                InlineKeyboardButton(text="🏪 Sotuvchi bo'limi", callback_data="seller:menu"),
            ],
            [
                InlineKeyboardButton(
                    text="🎨 Konstruktor (AI bilan)",
                    web_app=WebAppInfo(url=mini_app_url("/constructor?role=seller")),
                )
            ],
            [InlineKeyboardButton(text="🏠 Bosh menyu", callback_data="start:menu")],
        ]
    )
    await safe_edit(callback, text, kb)
    await callback.answer("Tutorial yakunlandi!")


@tutorial_router.callback_query(F.data == "tutorial:dismiss")
async def handle_tutorial_dismiss(callback: CallbackQuery) -> None:
    if callback.message is not None:
        try:
            await callback.message.delete()
            await callback.answer()
            return
        except Exception:
            pass
    await safe_edit(
        callback,
        "👌 Tutorialni istalgan vaqtda /tutorial buyrug'i yoki Bosh menyudagi «📖 Tutorial» tugmasi orqali ochishingiz mumkin.",
        None,
    )
    await callback.answer()
