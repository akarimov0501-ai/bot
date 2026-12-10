# Yagona Telegram Super-Bot va Mini App Ekotizimi — Texnik Reja (`reja.md`)

Ushbu hujjat O‘zbekiston bozori (Farg‘ona, Namangan va respublika) uchun mo‘ljallangan yagona ko‘p funksiyali **Telegram Super-Bot + Mini App** ekotizimining tasdiqlangan arxitekturasi va bosqichma-bosqich amalga oshirish rejasidir.

---

## 1. Umumiy Arxitektura va Texnologik Stek

Tizim bitta **Monorepo** ichida, bitta PostgreSQL bazasi va bitta FastAPI + aiogram 3 backendida ishlaydi:

- **Backend:** Python 3.11+, FastAPI, aiogram 3.x (Webhook rejimi), SQLAlchemy 2.0 (Async), Alembic, Redis, APScheduler / Celery (kunlik hisobotlar va trial nazorati uchun).
- **Frontend (Mini App):** React + TypeScript + Vite + TailwindCSS, `@telegram-apps/sdk`.
- **Media Storage:** AWS S3 (rasmlarni backendda `Pillow` orqali **WebP** formatida maksimal **150 KB** gacha siqib yuklash).
- **Infratuzilma:** Docker & Docker Compose (`g4dn.xlarge` T4 serveridagi boshqa AI servislarga xalaqit bermaydigan CPU/RAM limitlari bilan).

### Monorepo Tuzilmasi (Reja)
```text
/
├── backend/
│   ├── app/
│   │   ├── core/          # Config, security (initData HMAC, Fernet AES-256), S3, Redis rate limit
│   │   ├── db/            # Async engine, base, Alembic migrations
│   │   ├── models/        # Core, Shop (Modul A), ERP (Modul B), Edu (Modul C), Liga (Modul D)
│   │   ├── schemas/       # Pydantic v2 sxemalari
│   │   ├── api/           # FastAPI routerlar (v1)
│   │   ├── bot/           # aiogram 3.x Super-Bot va Dynamic Multi-Bot webhook handlerlari
│   │   ├── services/      # Biznes mantiq, chek generatsiya, S3 compression, obuna hisob-kitobi
│   │   └── workers/       # Kechki hisobotlar (21:00), trial/obuna tekshiruvlari
│   ├── alembic/
│   ├── pyproject.toml
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── sdk/           # Telegram WebApp initData, themeParams, requestContact
│   │   ├── pages/         # Shop Storefront, Seller Admin & Konstruktor, ERP, Catalog
│   │   └── components/    # Dinamik mavzu (CSS variables), savat, chek
│   └── Dockerfile
├── docker-compose.yml
└── reja.md
```

---

## 2. Xavfsizlik, Izolyatsiya va Yadro (Core)

1. **Telegram `initData` Autentifikatsiyasi:**
   - Mini App’dan keladigan har bir API so‘rovida `Authorization: tma <initData>` sarlavhasi majburiy.
   - Backend `HMAC-SHA256` orqali Telegram bot tokeni asosida imzoni tekshiradi (`auth_date` muddati bilan). Soxta `user_id` qabul qilinmaydi.
   - Custom sub-bot orqali ochilgan Mini App uchun qaysi bot tokeni (`bot_id`) bilan imzolangani ham inobatga olinadi.
2. **Multi-Tenant Izolyatsiya:**
   - Har bir `shop_id` (Do‘kon) va `company_id` (Sex) ma'lumotlari qat'iy ajratilgan.
   - Barcha `SELECT`, `UPDATE`, `DELETE` so‘rovlari `user_id` + rol/egadorlik tekshiruvidan o‘tadi.
3. **Moliyaviy Aniqlik:**
   - Barcha summalar `NUMERIC(15, 2)` (yoki `BIGINT` so‘mda) saqlanadi.
   - Buyurtma jami summasi hech qachon frontenddan olinmaydi — faqat backend bazasidagi joriy narxlar asosida hisoblanadi.
4. **Tokenlarni Shifrlash:**
   - PRO tarifdagi mijozlar kiritgan sub-bot tokenlari `cryptography.fernet` (AES-256) bilan shifrlanib bazada saqlanadi.
5. **Rate Limiting (Redis):**
   - Buyurtma yaratish: 1 daqiqada max 3 ta buyurtma (`user_id` / `shop_id` kesimida).
   - API va rasm yuklash endpointlarida spam himoyasi.
6. **Yagona `users` va `wallets` Tizimi:**
   - `users`: `id`, `telegram_id` (unique), `full_name`, `phone` (`requestContact` orqali tasdiqlangan), `region`, `district`, `balance` (`NUMERIC(15, 2)`), `created_at`.
   - `wallet_transactions`: kirim/chiqim tarixi (trial tugaganda oylik tarif yechish uchun shaffof audit).
7. **Dynamic Multi-Bot Webhook:**
   - Asosiy Super-Bot: `/webhook/main`
   - Shaxsiy sub-botlar (PRO): `/webhook/custom/{bot_id}` — token kiritilganda backend avtomatik `setWebhook` chaqiradi va shu botga kirgan mijoz faqat o‘sha do‘konni/korxonani ko‘radi.

---

## 3. Modul A: Do‘kon va Kafe Konstruktori (Tasdiqlangan Talablar)

Ushbu modul bo‘yicha kelishilgan yakuniy biznes-mantiq:

### 3.1. Kirish Rejimlari (Opt-in Maxfiylik)
1. **Yopiq rejim (Default):** Sotuvchi unikal havola oladi (`t.me/SuperBot/app?startapp=shop_<slug>`). Mijoz kirganda faqat shu do‘kon ochiladi; umumiy katalog va raqobatchilar ko‘rinmaydi.
2. **Ochiq katalog rejimi:** Sotuvchi **o‘zi** sozlamalardan ruxsat bersa (`is_public = true`, moderatsiyasiz avtomatik), do‘kon **Viloyat → Shahar/Tuman → Soha** (Tortlar, Kafe, Kiyim, Qurilish mollari va b.) bo‘yicha umumiy katalogda ko‘rinadi.

### 3.2. Mahsulotlar va Tarif Cheklovi
- **Sodda mahsulot modeli:** Hamma variant — bitta alohida mahsulot (`1 mahsulot = 1 narx + o‘lcham/birlik matni`). Masalan, *"Medovik 1 kg"* va *"Medovik 2 kg"* alohida mahsulot sifatida kiritiladi. Bu sotuvchi uchun kiritishni va mijoz uchun tanlashni maksimal tezlashtiradi.
- **Mavjudlik (Stop-list):** Har bir mahsulotda `is_available` (Mavjud / Tugadi) tugmasi.
- **Tarif va Limitlar:**
  - **14 kunlik Trial:** Yangi ochilgan do‘kon uchun barcha PRO imkoniyatlar (cheksiz mahsulot, shaxsiy sub-bot, to‘liq konstruktor) karta bog‘lamasdan avtomatik ochiladi.
  - **Bepul tarif (Free):** **10 tagacha mahsulot** doimiy bepul.
  - **Cheklov:** 11-mahsulotni qo‘shmoqchi bo‘lganda `wallets` balansidan oylik PRO tarif yechish yoki hisobni to‘ldirish taklifi chiqadi. Mavjud 10 ta mahsulot va buyurtmalar tarixi o‘chirilmaydi.

### 3.3. Buyurtma Jarayoni, Vaqt va To‘lov
- **Qabul turi:** `Olib ketish (Pickup)` yoki `Yetkazib berish (Delivery)` (geolokatsiya / manzil + mo‘ljal).
- **Sana/Vaqt va Ish vaqti (Ixtiyoriy):** Sotuvchi o‘z xohishiga ko‘ra do‘kon ish vaqtini va minimal oldindan buyurtma vaqtini (masalan, tortlar uchun 1 kun oldin yoki 31-dekabr, 18:00 kabi slotlarni) yoqishi yoki o‘chirib qo‘yishi mumkin.
- **To‘lov usullari (MVP):**
  - **Naqd pul** (default yoqilgan).
  - **Kartaga o‘tkazma (P2P):** Sotuvchi xohishiga ko‘ra o‘z karta raqami va karta egasi ismini kiritib yoqadi. Xaridorga karta raqamini bir bosishda nusxalash (copy) tugmasi va xohishga ko‘ra to‘lov chekini ilova qilish maydoni ko‘rinadi.
- **Telefon raqam:** Xaridor do‘konni bemalol ko‘rib, savat yig‘adi; *"Buyurtma berish"* bosqichidagina `requestContact` orqali telefon raqamini bir marta tasdiqlaydi (keyingi do‘konlarda qayta so‘ralmaydi).

### 3.4. Telegram Kanalga (`channel_id`) Chek va Jonli Status
- Buyurtma tasdiqlanganda sotuvchining yopiq Telegram kanaliga tayyor chek yuboriladi:
  - Buyurtma raqami (`#104`), mijoz ismi, telefoni (clickable), lokatsiya/manzil, yetkazish vaqti, to‘lov turi, mahsulotlar ro‘yxati, mijoz izohi va **jami summa**.
- Chek ostida inline tugmalar: `✅ Qabul qilindi` | `👨‍🍳 Tayyorlanmoqda` | `🚚 Yo‘lda` | `❌ Bekor qilish`.
- Sotuvchi tugmani bosganda buyurtma holati bazada yangilanadi va xaridorga bot orqali status xabari avtomatik boradi.

---

## 4. Sotuvchi uchun Do‘kon Konstruktori (Visual Storefront Builder)

Sotuvchi o‘z do‘konini shablon ko‘rinishida emas, o‘z brendiga mos **individual vitrina** sifatida yig‘a olishi uchun Mini App ichida **"Do‘kon Konstruktori"** bo‘limi quriladi. Bu menyu/mahsulot tahriri emas, balki do‘konning tashqi ko‘rinishi, custom matnlari, custom rasmlari va rang palitrasini boshqarish vositasidir.

### 4.1. Konstruktor Imkoniyatlari
1. **Ranglar va Mavzu (Theme & Palette):**
   - **Asosiy urg‘u rangi (Primary / Accent color):** Tugmalar, savat belgisi, narx badge’lari uchun HEX rang tanlash (tayyor palitralar + custom color picker).
   - **Fon rejimi:** Yorug‘ (Light), Qorong‘u (Dark) yoki Telegramning joriy mavzusiga moslashish (`Auto` / `Custom`), shuningdek fon va karta (card surface) ranglari.
   - **UI uslubi:** Karta burchaklari (`rounded-xl` / `sharp`), mahsulot grid ko‘rinishi (2 ustunli karta / 1 ustunli ro‘yxat / katta bannerli katalog).
2. **Custom Rasmlar (Menyudan tashqari brending rasmlari):**
   - **Do‘kon logotipi (Avatar):** Dumaloq/kvadrat logo (S3 WebP ≤ 150 KB).
   - **Muqova / Hero Banner:** Do‘kon tepasida turadigan katta reklama yoki brend rasmi (masalan, Yangi yil aksiyasi yoki tortlar kolleksiyasi banneri).
   - **Aksiya / Galereya bloklari (Promo Cards / Stories):** Do‘kon bosh sahifasida menyu ustida chiqadigan 1–5 ta custom rasm-banner (masalan: *"Yangi yilga 20% chegirma"*, *"Bepul yetkazib berish shartlari"*).
   - **Bo‘sh savat / Buyurtma tasdiq rasmi (ixtiyoriy):** Do‘kon uslubiga mos custom illustratsiya.
3. **Custom Matnlar (Copywriting):**
   - **Do‘kon sarlavhasi (Hero Title)** va **Qisqa shior / tavsif (Tagline):** Masalan, *"Farg‘onadagi eng mazali uy tortlari"*.
   - **Xush kelibsiz / E'lon matni (Announcement Banner):** Tepada ko‘rinadigan ajratilgan xabar (masalan, *"31-dekabr buyurtmalari 28-dekabrgacha qabul qilinadi"*).
   - **CTA tugma matnlari:** Masalan, *"Savatga"* o‘rniga *"Buyurtma qilish"*, *"Tanlash"*, *"Menyuga qo‘shish"*.
   - **Footer / Kontakt va Yetkazish matni:** Ish vaqti, manzil izohi, ijtimoiy tarmoq havolalari (`Instagram`, `Telegram kanal`).
4. **Bloklar Tartibi va Ko‘rinishi (Layout Blocks):**
   - Sotuvchi bosh sahifa bloklarini yoqib/o‘chirishi va tartibini o‘zgartirishi mumkin: `[Hero Banner] → [E'lon matni] → [Promo Rasmlar] → [Kategoriyalar] → [Mahsulotlar] → [Aloqa/Footer]`.
5. **Jonli Ko‘rish (Live Preview):**
   - Konstruktor ichida o‘zgartirilgan rang, matn va rasm o‘sha zahoti ekranning preview qismida ko‘rinadi; *"Saqlash"* bosilganda mijozlar uchun darhol yangilanadi.

### 4.2. Texnik Saqlash Mexanizmi
- `shops` jadvalida `theme_config` (`JSONB`) maydoni ochiladi:
  ```json
  {
    "theme": {
      "mode": "dark",
      "primary_color": "#E11D48",
      "background_color": "#0F172A",
      "card_color": "#1E293B",
      "text_color": "#F8FAFC",
      "border_radius": "lg",
      "layout": "grid_2"
    },
    "branding": {
      "logo_url": "s3://...",
      "hero_banner_url": "s3://...",
      "promo_banners": [
        { "image_url": "s3://...", "title": "Yangi yil aksiyasi", "link_category_id": 3 }
      ]
    },
    "texts": {
      "hero_title": "Madina Tortlari",
      "hero_subtitle": "Har kuni yangi va halol pishiriqlar",
      "announcement": "31-dekabr uchun buyurtmalar ochiq!",
      "add_to_cart_label": "Savatga",
      "checkout_label": "Buyurtma berish",
      "footer_note": "Farg‘ona sh., Al-Farg‘oniy ko‘chasi 12"
    },
    "sections_order": ["hero", "announcement", "promos", "categories", "products", "footer"]
  }
  ```
- Frontend CSS Variables (`--shop-primary`, `--shop-bg`, `--shop-card`, `--shop-text`, `--shop-radius`) orqali har bir do‘konni qayta yuklamasdan (runtime’da) bir zumda alohida dizaynga o‘tkazadi.
- Custom rasmlar ham xuddi mahsulot rasmlari kabi backend orqali `Pillow` yordamida WebP ≤ 150 KB qilib S3’ga yuklanadi.

---

## 5. Boshqa Modullar Rejasi (Baza va Bosqichlar Mosligi)

- **Modul B — Sex va Ishlab Chiqarish ERP:**
  - Soha shablonlari (10 soniyalik sozlash): Poyabzal, Tikuv, Mebel, Erkin.
  - Rollar: Xo‘jayin (hamma moliyaviy raqamlar + sof foyda), Brigadir/Omborchi (pul yashirin), Usta (faqat *"Ish kiritish"* va *"Mening pulim"*).
  - Jonli Audit (tasdiqlash tugmasisiz kanal xabari + 5 daqiqa tahrirlash oynasi) va 21:00 Kechki Yakuniy Hisobot.
  - Trial: 30 kun PRO; Free: 5 nafargacha ishchi.
- **Modul C — Ta'lim (2-bosqich baza tayyorgarligi):**
  - `quizzes`, `questions` (`subject`, `topic`, `question_text`, `options_json`, `correct_answer`, `is_public`, `text_hash`), `live_rooms` jadvallari 1-qadamdayoq migratsiyaga kiritiladi.
- **Modul D — Futbol Ligalari:**
  - Jamoalar ro‘yxatidan avtomatik qur'a va hisob kiritilganda Telegram kanalga Turnir jadvali + To‘purarlar postini yuborish.

---

## 6. Ma'lumotlar Bazasi Asosiy Jadvallari (1-qadam uchun)

- **Core:** `users`, `wallets` / `wallet_transactions`, `custom_bots` (Fernet bilan shifrlangan tokenlar), `subscriptions`.
- **Modul A (Do‘kon):** `shops` (`slug`, `is_public`, `region`, `district`, `category_type`, `channel_id`, `payment_cash_enabled`, `payment_card_number`, `payment_card_holder`, `work_hours_json`, `min_prep_hours`, `theme_config` JSONB), `shop_categories`, `shop_products` (10 ta bepul limiti tekshiruvi bilan), `shop_orders`, `shop_order_items`.
- **Modul B (Sex ERP):** `companies`, `company_members`, `production_templates`, `production_stages`, `models_catalog`, `work_logs`, `advances`, `warehouse_items`.
- **Modul C (Edu):** `quizzes`, `questions`, `live_rooms`.
- **Modul D (Liga):** `leagues`, `league_teams`, `league_matches`, `league_players`.

---

## 7. Amalga Oshirish Bosqichlari (Ish Tartibi)

1. **1-bosqich — Baza va Infratuzilma:**
   - `docker-compose.yml` (PostgreSQL 16, Redis 7, Backend, Frontend, Worker — `g4dn.xlarge` resurs limitlari bilan).
   - SQLAlchemy `models.py` (Core + Modul A + `theme_config` + Modul B + Modul C + Modul D) va boshlang‘ich Alembic migratsiyasi.
2. **2-bosqich — Yadro (Core) va Xavfsizlik:**
   - Telegram `initData` HMAC-SHA256 tekshiruvi (Asosiy + Custom botlar).
   - Fernet token shifrlash, S3 + Pillow WebP (≤150 KB) rasm yuklash servisi, Redis rate limiter.
   - `aiogram 3` Super-Bot va `/webhook/custom/{bot_id}` dinamik webhook mexanizmi.
3. **3-bosqich — Modul A (Do‘kon + Konstruktor) va Modul B (Sex ERP) API & Workerlar:**
   - Do‘kon CRUD, 10 ta bepul mahsulot + 14 kun trial tekshiruvi, **Storefront Konstruktor API** (`theme_config` va custom rasm yuklash).
   - Buyurtma yaratish, kanalga inline tugmali chek yuborish va status callbacklar.
   - Sex ERP endpointlari, jonli audit va 21:00 kunlik hisobot workerlari.
4. **4-bosqich — Telegram Mini App Frontend:**
   - Mobil UX (qorong‘u/yorug‘ tema, minimalistik tugmalar).
   - Dinamik CSS Variables asosidagi **Do‘kon vitrinasi** + **Sotuvchi Konstruktori (Live Preview bilan)**.
   - Umumiy katalog (Viloyat → Shahar → Soha), savat, vaqt/to‘lov tanlovi va ERP/Liga sahifalari.
