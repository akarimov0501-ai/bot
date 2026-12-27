# Do'kon Loyihasi — Umumiy Xarita, Biznes Mantiq va Keyingi Rejalar (`xarita.md`)

> Ushbu hujjat **Do'kon va Kafe Konstruktori (Telegram Bot + Mini App)** loyihasining amaldagi holati, chuqur biznes va texnik mantig'i, ma'lumotlar oqimi, aniqlangan kamchiliklar (texnik qarz) hamda keyingi rivojlantirish bosqichlarining to'liq xaritasidir.

---

## 1. Loyiha Haqida Umumiy Tasavvur

**Loyiha maqsadi:** O'zbekiston bozoridagi mahalliy bizneslar (qandolatchilar, kafelar, kiyim-kechak, qurilish mollari, oziq-ovqat va b.) uchun **30 soniyada shaxsiy Telegram do'kon (Mini App + Bot)** ochish, dizaynini vizual konstruktorda sozlash, buyurtmalarni Telegram kanalga chek sifatida qabul qilish va mijozlarga jonli status yuborish platformasi.

### Joriy holat vs Dastlabki reja (`reja.md`)
Dastlabki [reja.md](reja.md) da 4 ta modul (Do'kon, Sex ERP, Ta'lim, Futbol Ligasi) rejalashtirilgan edi. **Amaldagi kod bazasi to'liq Do'kon (Modul A) mahsulotiga fokuslangan** va mustaqil ishlaydigan MVP/Production darajasiga yetkazilgan:
- **Backend (`backend/`):** Python 3.11+, FastAPI, `aiogram 3` (Webhook), SQLAlchemy 2.0 (Async), PostgreSQL 16 (devda SQLite), Alembic, Redis 7, APScheduler, Pillow, AWS S3 (`boto3`).
- **Frontend (`frontend/`):** React 18, TypeScript, Vite, TailwindCSS, React Router v6, Telegram WebApp SDK (`src/sdk/telegram.ts`).
- **Infratuzilma (`deploy/`, `docker-compose*.yml`):** Docker Compose (PostgreSQL, Redis, FastAPI Backend, APScheduler Worker, Frontend, Nginx + Let's Encrypt SSL).

---

## 2. Tizim Arxitekturasi va Komponentlar Xaritasi

```mermaid
flowchart TB
    subgraph TG["Telegram Muhiti"]
        U_BUYER["Xaridor (Telegram)"]
        U_SELLER["Sotuvchi (Telegram)"]
        CH["Sotuvchi Yopiq Kanali\n(Chek + Inline tugmalar)"]
        TG_API["Telegram Bot API"]
    end

    subgraph EDGE["Nginx Reverse Proxy (HTTPS / TLS)"]
        NG["Nginx\n/api/* -> Backend\n/webhook/* -> Backend\n/media/* -> Backend\n/* -> Frontend SPA"]
    end

    subgraph APP["Ilova Qatlami"]
        FE["React Mini App (SPA)\n- /catalog (Ochiq katalog)\n- /shop/:slug (Vitrina)\n- /constructor/:slug (Konstruktor)\n- /shop/:slug/:page (Do'kon sahifasi)\n- /editor/:slug (Tahrirxona)\n- /orders/:slug (Buyurtmalar)"]
        BE["FastAPI Backend\n- REST API (/api/v1/*)\n- Main Webhook (/webhook/main)\n- Custom Bot Webhook (/webhook/custom/{bot_id})\n- Media Upload (Pillow -> WebP <=150KB)"]
        WK["APScheduler Worker\n(Har soatda muddati tugagan\ntrial obunalarni tekshirish)"]
    end

    subgraph DATA["Ma'lumotlar va Saqlash"]
        PG[("PostgreSQL 16\nUsers, Wallets, CustomBots,\nSubscriptions, Shops, Categories,\nProducts, Orders")]
        RD[("Redis 7\nRate Limiting + Bot FSM State\n+ Startup Webhook Lock")]
        S3[("AWS S3 / Local Media\nWebP rasmlar (<=150 KB)")]
    end

    U_BUYER <--> TG_API
    U_SELLER <--> TG_API
    TG_API <--> NG
    U_BUYER -- "Mini App" --> NG
    U_SELLER -- "Mini App" --> NG

    NG --> FE
    NG --> BE
    FE -- "Authorization: tma initData" --> BE
    BE --> PG
    BE --> RD
    BE --> S3
    BE -- "Chek / Status xabarlari" --> TG_API
    TG_API --> CH
    WK --> PG
```

### Loyiha Tuzilmasi (Muhim Fayllar)
| Qism | Fayl / Papka | Vazifasi |
|---|---|---|
| **Core & Xavfsizlik** | `backend/app/core/security.py` | Telegram `initData` HMAC-SHA256 tekshiruvi, Multi-Bot auth, Fernet AES-256 shifrlash |
| **Rate Limit & Kesh** | `backend/app/core/redis.py` | Redis rate limiter (Redis yo'q bo'lsa in-memory sliding window fallback) |
| **Modellar** | `backend/app/models/core.py`, `shop.py` | `User`, `WalletTransaction`, `CustomBot`, `Subscription`, `Shop`, `ShopCategory`, `ShopProduct`, `ShopOrder`, `ShopOrderItem` |
| **REST API** | `backend/app/api/v1/shops.py`, `auth.py`, `media.py` | Katalog, Do'kon CRUD, Theme saqlash, Kategoriya/Mahsulot CRUD, Buyurtma yaratish va status, Hamyon, Obuna, Custom Bot, Media yuklash |
| **Servislar** | `backend/app/services/` | `subscription.py` (tarif/limit), `receipt.py` (kanal cheki/bildirishnoma), `custom_bot.py` (sub-bot ulash), `media.py` (Pillow WebP ≤150 KB) |
| **Telegram Bot** | `backend/app/bot/main_bot.py`, `webhook.py`, `state.py` | Xaridor/Sotuvchi menyulari, bot ichida do'kon/menyu qurish FSM, sub-bot ulash, kanal cheki callbacklari |
| **Worker** | `backend/app/workers/scheduler.py` | Muddati tugagan triallarni `free` ga o'tkazish |
| **Frontend SDK & API** | `frontend/src/sdk/telegram.ts`, `api/client.ts` | WebApp integratsiya, `requestContact`, haptic, barcha API chaqiruvlar |
| **Vitrina & Tema** | `frontend/src/context/ThemeContext.tsx`, `CartContext.tsx` | Runtime CSS variables + WCAG 2.1 kontrast hisobi; har bir do'kon uchun alohida savat |
| **Sahifalar** | `frontend/src/pages/` | `Catalog.tsx`, `Storefront.tsx`, `Constructor.tsx`, `Orders.tsx` |
| **Dizayn tizimi** | `design-system/MASTER.md` | Ikki qatlamli dizayn (`--platform-*` va `--shop-*`), WCAG 2.1 AA va mobil qoidalari |

---

## 3. Tizim Mantig'i — Chuqur Tahlil

Loyihaning yuragi 8 ta asosiy mantiqiy mexanizmdan iborat. Har biri qanday ishlashini batafsil ko'rib chiqamiz.

### 3.1. Autentifikatsiya, Xavfsizlik va Multi-Bot Identifikatsiya
Har bir Mini App API so'rovi `Authorization: tma <initData>` sarlavhasi bilan yuboriladi (`backend/app/core/security.py`):
1. **Imzo tekshiruvi (`verify_telegram_init_data`):**
   - `initData` query-string ajratiladi, `hash` olib tashlanadi va qolgan kalitlar alifbo tartibida `\n` bilan birlashtiriladi.
   - `auth_date` tekshiriladi (maksimal yoshi `INIT_DATA_MAX_AGE_SECONDS = 86400` soniya — 24 soat).
   - `HMAC-SHA256(key=HMAC("WebAppData", bot_token), msg=data_check_string)` hisoblanib `hmac.compare_digest` bilan solishtiriladi.
2. **Multi-Bot tekshiruvi (`_verify_with_all_bots`):**
   - Avval asosiy Super-Bot (`settings.BOT_TOKEN`) bilan tekshiriladi.
   - Agar mos kelmasa, mijoz **shaxsiy sub-bot** orqali kirgan bo'lishi mumkin: bazadagi aktiv `CustomBot` lar ichidan (ixtiyoriy `X-Bot-Id` header bo'lsa to'g'ridan-to'g'ri o'sha bot bilan) token Fernet AES-256 dan yechilib tekshiriladi.
3. **Avtomatik foydalanuvchi sinxronizatsiyasi (`_upsert_user`):**
   - Har bir muvaffaqiyatli kirishda `users` jadvalida `telegram_id` bo'yicha foydalanuvchi topiladi yoki avtomatik yaratiladi; `full_name` / `username` o'zgargan bo'lsa yangilanadi.
4. **Dev rejim:**
   - Faqat `ALLOW_DEV_AUTH=true` va `ENV != "production"` bo'lganda brauzer testi uchun `tma dev:<telegram_id>:<name>` qabul qilinadi. Productionda qat'iy o'chirilgan.
5. **Multi-Tenant izolyatsiya:**
   - Do'konni tahrirlash, kategoriya/mahsulot/buyurtmalarni boshqarish barchasi `_get_owned_shop(db, slug, user)` orqali `shop.owner_id == user.id` tekshiruvidan o'tadi.

---

### 3.2. Do'kon Kirish Rejimlari va Multi-Tenant Katalog
Do'kon ikki xil maxfiylik rejimida ishlaydi:
- **Yopiq rejim (`is_public = False`, default):** Do'kon umumiy katalogda (`/api/v1/catalog`) va bot qidiruvida **ko'rinmaydi**. Mijozlar faqat sotuvchi ulashgan havola (`https://t.me/<Bot>?start=shop_<slug>` yoki `/shop/<slug>`) yoki sotuvchining shaxsiy sub-boti orqali kiradi.
- **Ochiq katalog rejimi (`is_public = True`):** Sotuvchi o'zi yoqsa, moderatsiyasiz avtomatik ravishda **Viloyat → Shahar/Tuman → Soha** filtrlari bo'yicha ham Mini App katalogida, ham Telegram bot qidiruvida ko'rinadi.

**Katalog yaxlitligi (Cascade & Cleanup):**
- Kategoriya o'chirilganda (`DELETE /shops/{slug}/categories/{id}`): shu kategoriyadagi mahsulotlar o'chirilmaydi — ularning `category_id` si `NULL` qilinadi. Bundan tashqari, `theme_config.branding.promo_banners` ichidagi o'sha kategoriyaga bog'langan `link_category_id` lar ham avtomatik tozalanadi.
- Do'kon o'chirilganda: unga tegishli `Subscription` va `CustomBot` yozuvlari ham qo'shib tozalanadi.

---

### 3.3. Tariflar, 14 Kunlik Trial, Hamyon va Cheklovlar Mantig'i
Monetizatsiya tizimi `Subscription` + `User.balance` + `WalletTransaction` uchligida qurilgan (`app/services/subscription.py`):

```mermaid
stateDiagram-v2
    [*] --> Trial: Yangi do'kon ochilganda\n(14 kun avtomatik, kartasiz)
    Trial --> Free: 14 kun tugaganda\n(Worker yoki runtime tekshiruv)
    Trial --> PRO: Hamyondan to'lov\n(49,000 so'm / 30 kun)
    Free --> PRO: Hamyondan to'lov\n(49,000 so'm / 30 kun)
    PRO --> PRO: Muddatdan oldin uzaytirish\n(pro_ends_at + 30 kun)
    PRO --> Free: 30 kun tugaganda\n(runtime get_effective_plan)
```

- **`get_effective_plan(db, "shop", shop_id)`:** Har doim real vaqtda hisoblaydi:
  - `plan == "pro"` va `pro_ends_at > now` → **`pro`**
  - `plan == "trial"` va `trial_ends_at > now` → **`trial`**
  - Aks holda → **`free`**
- **Tariflar bo'yicha imkoniyatlar:**
  | Imkoniyat | `free` (Bepul) | `trial` (14 kun) | `pro` (49,000 so'm/oy) |
  |---|---|---|---|
  | Mahsulotlar soni | Maksimal **10 ta** (11-da `402` xato) | Cheksiz | Cheksiz |
  | Mavjud 10 ta mahsulot va buyurtmalar | O'chirilmaydi, to'liq ishlaydi | To'liq | To'liq |
  | Do'kon Konstruktori va Kanal cheklari | To'liq | To'liq | To'liq |
  | Shaxsiy Sub-Bot (`@BotFather`) | ❌ Bloklangan (`402`) | ✅ Ruxsat etilgan | ✅ Ruxsat etilgan |
- **Hamyondan PRO yoqish (`upgrade_subscription_from_wallet`):**
  - Balans `49,000` so'mdan kam bo'lsa `402 Payment Required` qaytaradi.
  - Yetarli bo'lsa: `user.balance -= 49000`, `WalletTransaction(amount=-49000, tx_type="subscription")` yoziladi, `pro_ends_at` esa agar faol PRO muddati hali tugamagan bo'lsa uning ustiga, aks holda hozirgi vaqt ustiga `+30 kun` qo'shiladi.

---

### 3.4. Buyurtma Yaratish, Narx Xavfsizligi va Jonli Status Oqimi
Buyurtma jarayoni loyihadagi eng muhim va himoyalangan oqimdir (`POST /api/v1/shops/{slug}/orders`):

```mermaid
sequenceDiagram
    participant M as Xaridor (Mini App)
    participant API as FastAPI Backend
    participant RD as Redis (Rate Limit)
    participant DB as PostgreSQL
    participant BOT as Sender Bot (Sub-bot yoki Super-bot)
    participant CH as Sotuvchi Telegram Kanali

    M->>API: POST /shops/{slug}/orders (product_id, qty, manzil, to'lov)
    API->>RD: Rate limit tekshirish (max 3 ta / 60 soniya)
    API->>DB: Do'kon, to'lov usuli, mahsulotlar va is_available tekshiruvi
    Note over API: Narxlar FAQAT bazadagi joriy\nShopProduct.price dan hisoblanadi!\n(Frontend summasi e'tiborga olinmaydi)
    API->>DB: ShopOrder (#101+) + ShopOrderItem snapshot saqlash
    API->>DB: Agar user.phone bo'sh bo'lsa -> telefonni saqlab qo'yish
    API->>BOT: send_order_receipt_to_channel()
    BOT->>CH: HTML Chek + 4 ta inline tugma yuborish
    CH-->>API: channel_message_id saqlash
    API-->>M: 201 Created (OrderOut)

    Note over CH,M: Status yangilanishi (2 tomonlama sinxron)
    alt Sotuvchi Telegram kanal tugmasini bossa
        CH->>API: Webhook callback (order_status:{id}:{status})
        API->>DB: order.status yangilash
        API->>CH: Chek matni va aktiv tugmani tahrirlash
        API->>M: Bot orqali yangi status bildirishnomasi
    else Sotuvchi Mini App Orders sahifasidan o'zgartirsa
        M->>API: PATCH /shops/{slug}/orders/{id}/status
        API->>DB: order.status yangilash
        API->>CH: sync_channel_order_message()
        API->>M: notify_customer_order_status()
    end
```

**Muhim biznes qoidalar:**
1. **Moliyaviy aniqlik:** Barcha summalar `NUMERIC(15, 2)` (`Decimal`). Har bir `ShopOrderItem` ga mahsulot nomi, birligi va narxi buyurtma paytidagi holatda **snapshot** qilib yoziladi (keyinchalik sotuvchi narxni o'zgartirsa yoki mahsulotni o'chirsa, eski buyurtma tarixi buzilmaydi).
2. **Stop-list himoyasi:** Savatdagi birorta mahsulot `is_available = False` bo'lsa, backend buyurtmani `400` bilan qaytaradi.
3. **Spam himoyasi:** Bitta xaridor (yoki telefon raqam) bitta do'konga 1 daqiqada maksimal **3 ta** buyurtma bera oladi (`429 Too Many Requests`).
4. **To'lov va Qabul validatsiyasi:**
   - Do'konda `payment_cash_enabled` yoki `payment_card_enabled` dan kamida bittasi yoqilgan bo'lishi shart; karta yoqilganda karta raqami majburiy.
   - `delivery` tanlanganda manzil matni yoki GPS koordinata (`latitude`, `longitude`) majburiy.
   - Karta to'lovida xaridor bir bosishda karta raqamini nusxalay oladi va ixtiyoriy chek rasmini yuklaydi (`/api/v1/media/upload`, folder=`receipts`).
5. **Bir martalik telefon tasdiqlash:** Xaridor do'konni telefon bermasdan bemalol ko'radi; faqat checkoutda Telegram `requestContact` yoki qo'lda kiritadi. Raqam `users.phone` ga saqlanadi va keyingi do'konlarda avtomatik to'ldiriladi.

---

### 3.5. Shaxsiy Sub-Botlar (Dynamic Multi-Bot) Mantig'i
PRO yoki Trial tarifdagi sotuvchi `@BotFather` dan olgan shaxsiy botini ulay oladi (`app/services/custom_bot.py` + `app/bot/webhook.py`):
1. **Ulash jarayoni:**
   - Tarif tekshiriladi (`free` bo'lsa `402`).
   - Telegram `getMe` orqali token haqiqiyligi, `bot_id` va `bot_username` olinadi.
   - Avtomatik `setWebhook` chaqiriladi → `https://<domain>/webhook/custom/{bot_id}`.
   - Avtomatik `setChatMenuButton` chaqiriladi → to'g'ridan-to'g'ri `https://<domain>/shop/{slug}` vitrinasiga ulanadi.
   - Token **Fernet (AES-256)** bilan shifrlanib `custom_bots` jadvaliga saqlanadi. (Bot chatida kiritilgan bo'lsa, xabar darhol `message.delete()` bilan o'chiriladi).
2. **Izolyatsiya:**
   - Mijoz sub-botga `/start` bossa, `webhook.py` `custom_bot` obyektini `dispatcher.feed_update(..., custom_bot=custom_bot)` ga uzatadi.
   - `handle_start` faqat o'sha do'kon vitrinasi va chat menyusini ko'rsatadi — boshqa do'konlar yoki umumiy katalog umuman ko'rinmaydi.
   - Buyurtma cheklari va status xabarlari ham `_get_sender_bot` orqali aynan shu sub-bot nomidan yuboriladi!
3. **Uzish jarayoni (`disconnect_custom_bot_service`):**
   - Telegramda `deleteWebhook` chaqiriladi va bazadan `CustomBot` yozuvi o'chiriladi.

---

### 3.6. Telegram Bot Ichidagi Dual-Mode va FSM Mantig'i
Loyihaning kuchli tomoni — Mini App'dan tashqari, **Telegram botning o'zida ham to'liq funksional oqim** qurilgan (`backend/app/bot/main_bot.py` + `state.py`):
- **Holat saqlash (`state.py`):** Redis `botstate:{telegram_id}` (TTL: 1 soat), Redis bo'lmasa in-memory dict fallback.
- **Xaridor oqimi (`buyer:*`):**
  - Mini App katalogini ochish YOKI bot ichida 3 bosqichli inline qidiruv: `Viloyat (1/3)` → `Shahar/Tuman (2/3)` → `Soha (3/3)`.
  - Natijada topilgan do'konlar (15 tagacha) kartochka ko'rinishida chiqadi; har birida `Mini do'konni ochish` va `Menyu (chatda)` tugmalari bor.
- **Sotuvchi oqimi (`seller:*`, `sm:*`, `sb:*`):**
  - Ko'p do'konni boshqarish (`seller:switch`) va faol do'konni eslab qolish (`active_shop_id`).
  - **Yangi do'kon ochish FSM (5 qadam):** Nom → Viloyat → Tuman → Soha → Ochiq/Yopiq → 14 kunlik Trial bilan yaratish.
  - **Botda Menyu boshqaruvi (`sm:*`):** Sahifalash (8 ta/sahifa), Kategoriyalar qo'shish/o'chirish, 5 qadamda mahsulot qo'shish (Nom → Narx → Birlik → Kategoriya → Rasm/Rasmsiz). Rasm yuborilganda Telegram serveridan yuklab olinib `process_and_store_image` orqali WebP ≤150 KB qilib saqlanadi. Har bir mahsulotda stop-list toggle, nom/narx/rasm tahrirlash va o'chirish bor.
  - **Shaxsiy bot va PRO (`sb:*`):** Balansni ko'rish, hamyondan PRO yoqish, bot tokenini ulash va uzish.

---

### 3.7. Media Qayta Ishlash Mantig'i (`services/media.py`)
- Kiruvchi rasm limiti: **10 MB**, rate limit: **20 ta/daqiqa** (`upload:{user.id}`).
- `compress_to_webp` (CPU-intensive ish `run_in_threadpool` da bajariladi):
  1. `ImageOps.exif_transpose` bilan telefon rasmlarining burilishini to'g'rilaydi.
  2. Maksimal tomoni `1280px` dan katta bo'lsa `LANCZOS` bilan kichiklashtiradi.
  3. WebP sifatini `85 → 75 → 65 → 55 → 45 → 35` qadamlarida pasaytirib **≤ 150 KB** ga tushiradi.
  4. Agar hali ham katta bo'lsa, o'lchamni `75% → 55% → 40%` ga qisqartiradi.
- Saqlash: `S3_BUCKET` sozlangan bo'lsa AWS S3 ga (`Cache-Control: public, max-age=31536000`), aks holda lokal `./media` papkasiga (`/media/...`) saqlaydi.

---

### 3.8. Frontend Vitrina, Konstruktor va Savat Mantig'i
Frontend [design-system/MASTER.md](design-system/MASTER.md) asosida ikki qatlamli arxitekturada qurilgan:
1. **Ikki qatlamli vizual tizim:**
   - **Platform Shell (`--platform-*`):** `Catalog`, `Constructor`, `Orders` sahifalari (Porcelain `#EEF2F5` + Kiln Cobalt `#102542` + Ishqor Teal `#1A6B72`).
   - **Dynamic Storefront (`--shop-*`):** `StorefrontView`, `CartButton`, `CartSheet`, `CheckoutModal`. Har bir do'kon `theme_config` JSONB orqali runtime'da CSS variables bilan o'z brendiga o'tadi.
2. **WCAG 2.1 AA Avtomatik Kontrast (`ThemeContext.tsx`):**
   - Sotuvchi qanday rang tanlamasin, `buildCssVars()` WCAG kontrast nisbatini hisoblab `--shop-on-primary` (qora yoki oq) va `--shop-muted` (kamida 4.5:1 kontrast) ni avtomatik topadi.
   - `mode: 'auto'` rejimi ham Telegram `themeChanged`, ham OS `prefers-color-scheme` hodisalarini jonli kuzatadi.
3. **Konstruktor (`Constructor.tsx`):**
   - 7 ta boshqaruv tabi: `Mavzu` (5 ta vitrina uslubi `classic`/`minimal`/`sweet`/`premium`/`bazaar` + 7 ta tayyor palitra + custom picker + layout `grid_2`/`list_1`/`banner` + radius), `Branding` (logo, hero, 5 tagacha promo banner), `Matnlar` (sarlavha, e'lon, CTA tugma matnlari, kontakt/ijtimoiy havolalar), `Bloklar` (tartibni o'zgartirish, yashirish va blok qo'shish), `Do'kon` (manzil, kanal ID, to'lov usullari, ish vaqti, min tayyorlash vaqti), `Mahsulotlar` (kategoriya va mahsulot CRUD + stop-list), `Tarif & Bot` (trial/PRO holati, hamyon, sub-bot ulash).
   - Desktopda yonma-yon, mobilda esa `Tahrirlash / Ko'rish` switcher orqali **Live Preview**.
   - **Tahrirxona (`PageEditor.tsx`, `/editor/:slug`):** vitrinaning o'zida tahrirlash. Qoralama `shops.theme_draft`da, versiya raqami `shops.theme_rev`da saqlanadi: dizayn boshqa joyda o'zgargan bo'lsa, server 409 qaytaradi va sotuvchidan qaysi biri qolishi so'raladi. `page_editor` kaliti ortida.
   - **Sahifalar (`shopPages.ts`):** qo'shimcha sahifalar `theme_config.pages`da (8 tagacha), hamma bloklar esa bitta `theme_config.blocks`da (jami 60 tagacha) turadi. Blok qaysi sahifada ekanini `sections_order` belgilaydi.
4. **Har bir do'kon uchun alohida savat (`CartContext.tsx`):**
   - `localStorage` (`miniapp-carts-v2`) da `Record<shopId, CartItem[]>` formatida saqlanadi — bir do'kondagi savat boshqa do'konga aralashmaydi.
5. **Offline / Demo Fallback (`shopStore.ts`):**
   - Backend vaqtincha mavjud bo'lmaganda yoki brauzerda demo ko'rilganda `localStorage` + `madina-tortlari` demo ma'lumotlari bilan uzluksiz ishlaydi.

---

## 4. Aniqlangan Kamchiliklar, Xavflar va Texnik Qarz (Audit)

Kodni chuqur o'rganish natijasida quyidagi muhim nuqtalar aniqlandi — ularni productionga chiqishdan oldin yoki keyingi sprintda hal qilish zarur:

### 🔴 Yuqori ustuvorlik (Xavfsizlik va Mantiqiy Xatolar)
1. **Hamyonni to'ldirish endpointi ochiq (`POST /api/v1/wallet/topup`):**
   - Hozir har qanday avtorizatsiyadan o'tgan foydalanuvchi hech qanday haqiqiy to'lovsiz o'z balansini to'ldira oladi (`backend/app/api/v1/auth.py`).
   - *Yechim:* Productionda bu endpointni o'chirish/faqat Admin yoki real to'lov shlyuzi (Click / Payme / Uzum / Telegram Stars) webhooki orqali ishlashga o'tkazish.
2. **Testlar buzilgan (`backend/tests/test_api.py`):**
   - 28-qatorda olib tashlangan `from app.models.erp import WorkLog` import qilingan va faylda `/api/v1/erp/...` testlari qolib ketgan. Hozir `pytest` ishga tushmaydi.
   - *Yechim:* `test_api.py` ni to'liq Do'kon moduliga moslab tozalash va bot FSM / custom bot / order status callback testlarini kengaytirish.
3. **Custom Bot webhookda `secret_token` yo'q (`custom_bot.py` & `webhook.py`):**
   - Asosiy bot (`/webhook/main`) `X-Telegram-Bot-Api-Secret-Token` tekshiradi, lekin `/webhook/custom/{bot_id}` tekshirmaydi.
   - *Yechim:* Har bir custom bot uchun `setWebhook` da `secret_token` (masalan, `HMAC(WEBHOOK_SECRET, bot_id)`) o'rnatish va webhookda tekshirish.
4. **Kanal chekidagi tugma egadorlik tekshiruvi (`main_bot.py:1849`):**
   - `handle_order_status_callback` tugmani bosgan foydalanuvchi do'kon egasi yoki kanal admini ekanini tekshirmaydi.
   - *Yechim:* `callback.message.chat.id == int(shop.channel_id)` yoki foydalanuvchi `shop.owner_id` / kanal admini ekanini tekshirish.

### 🟡 O'rta ustuvorlik (Biznes Mantiq Bo'shliqlari)
5. **Buyurtmada "Yakunlandi / Yetkazildi" (`completed` / `delivered`) holati yo'q:**
   - Hozir statuslar: `new → accepted → preparing → on_the_way → cancelled`. Olib ketish (`pickup`) yoki yetkazib berish yakunlanganda buyurtmani yopish holati yetishmaydi.
6. **To'lov cheki rasmi Telegram kanal xabarida ko'rinmaydi:**
   - `order.payment_receipt_url` bazada saqlanadi va Mini App `Orders` sahifasida ko'rinadi, lekin `format_order_receipt_html` (`receipt.py`) da kanalga havola yoki rasm sifatida yuborilmaydi.
7. **Ish vaqti va minimal tayyorlash vaqti (`work_hours_json`, `min_prep_hours`) backendda tekshirilmaydi:**
   - Sotuvchi bularni sozlaydi, checkoutda esa faqat matnli eslatma chiqadi; backend `create_order` da bu cheklovlar majburiy validatsiya qilinmaydi.
8. **Buyurtma raqamida (`order_number`) race condition ehtimoli:**
   - `SELECT max(order_number) + 1` bir vaqtda ikkita buyurtma kelganda bir xil raqam berishi mumkin (`shops.py:550`). PostgreSQL'da `shops` jadvalida `last_order_number` ustuni (`FOR UPDATE`) ishlatish ishonchliroq.
9. **Worker (`scheduler.py`) faqat `trial` ni tekshiradi:**
   - Muddati tugagan `pro` obunalarni `auto_renew` (hamyondan avtomatik yechish) yoki `free` ga o'tkazish, hamda muddat tugashiga 3 kun / 1 kun qolganda sotuvchiga Telegram ogohlantirish yuborish hali yozilmagan.
   - PRO tugaganda ulangan `CustomBot` taqdiri (pauza qilish yoki ogohlantirish) aniq belgilanmagan.
10. **Xaridorning o'z buyurtmalari tarixi (Frontend):**
    - Backendda `GET /api/v1/my-orders` tayyor, lekin frontendda xaridor o'z buyurtmalari va ularning jonli statusini ko'radigan sahifa/bo'lim yo'q.

### 🟢 Texnik Qarz (Barqarorlik va Kengaytirish)
11. **Alembic migratsiyasida eski modullar jadvallari qolgan (`0001_initial.py`):**
    - Migratsiyada ERP, Edu, Liga jadvallari hali ham yaratiladi (agar kelajakda kerak bo'lmasa, tozalash yoki alohida migratsiya qilish kerak).
12. **Frontend katta monolit komponentlar:**
    - `Constructor.tsx` (2,273 qator) va `StorefrontView.tsx` (1,184 qator) ni kichik, testlanadigan komponentlarga (har bir tab va har bir vitrina bloki alohida faylga) ajratish texnik xizmatni ancha osonlashtiradi.
13. **Catalog filtr ro'yxati to'liq emas (`Catalog.tsx`):**
    - `Constructor.tsx` va `main_bot.py` da O'zbekistonning barcha 14 ta hududi va 8 ta soha bor, lekin `Catalog.tsx` da faqat 4 ta viloyat va 4 ta soha hardcoded qilingan.

---

## 5. Keyingi Rejalar Xaritasi — Qadamma-qadam Reja (Roadmap)

Loyihani barqaror ishga tushirish va tijoriy o'stirish uchun 4 bosqichli, har biri aniq kichik qadamlarga bo'lingan amalga oshirish rejasi. Har bir qadam bajarilganda `[ ]` belgisini `[x]` ga o'zgartiring va **7-bo'limdagi Bajarilgan Ishlar Jurnali**ga qayd qilib boring.

---

### 1-bosqich: Barqarorlashtirish va Xavfsizlikni Yopish (Production Launch oldidan)

#### 1.1. Backend testlarini tiklash va kengaytirish
- [x] **1.1.1.** `backend/tests/test_api.py` dan olib tashlangan `app.models.erp` importi hamda eski `/api/v1/erp/*` test qismlarini tozalash.
- [x] **1.1.2.** Do'kon moduli uchun to'liq API testlarini tekshirish/to'ldirish: katalog filtri, `is_public`, `theme_config` normallashtirish, 10 ta mahsulot limiti (`402`), PRO upgrade, stop-list (`400`), rate-limit (`429`).
- [x] **1.1.3.** Telegram bot FSM (xaridor qidiruvi, sotuvchi do'kon/menyu qo'shish) va `order_status` callback testlarini yozish.
- [x] **1.1.4.** `pytest` ni ishga tushirib barcha testlar 100% yashil ekanini tasdiqlash.

#### 1.2. Xavfsizlik bo'shliqlarini yopish
- [x] **1.2.1.** `backend/app/api/v1/auth.py` dagi `POST /api/v1/wallet/topup` endpointini productionda (`ENV == "production"`) faqat admin ruxsati (`ADMIN_TELEGRAM_IDS` env orqali) yoki yopiq qilib cheklash.
- [x] **1.2.2.** `backend/app/core/security.py` da custom bot webhook secret generatsiyasi (`derive_custom_webhook_secret(bot_id)`) funksiyasini yozish.
- [x] **1.2.3.** `backend/app/services/custom_bot.py` da `setWebhook` chaqiruviga `secret_token` qo'shish va `backend/app/bot/webhook.py` dagi `/webhook/custom/{bot_id}` da `X-Telegram-Bot-Api-Secret-Token` ni tekshirish.
- [x] **1.2.4.** `backend/app/bot/main_bot.py` dagi `handle_order_status_callback` da tugmani bosgan foydalanuvchi do'kon egasi yoki aynan `shop.channel_id` kanalida/admin ekanini tekshirish.

#### 1.3. Buyurtma oqimini mukammallashtirish
- [x] **1.3.1.** Buyurtma holatlariga `completed` (`🏁 Yakunlandi / Yetkazildi`) statusini qo'shish:
  - Backend sxema (`backend/app/schemas/shop.py` — `OrderStatusUpdateIn`),
  - Kanal cheki va tugmalari (`backend/app/services/receipt.py` — `STATUS_LABELS`, `build_order_keyboard`),
  - Frontend turlari va Orders sahifasi (`frontend/src/types/index.ts`, `frontend/src/pages/Orders.tsx`).
- [x] **1.3.2.** `backend/app/services/receipt.py` dagi `format_order_receipt_html` ga `order.payment_receipt_url` mavjud bo'lganda kliklanadigan `📎 To'lov chekini ko'rish` havolasini (to'liq HTTPS URL bilan) qo'shish.
- [x] **1.3.3.** `shops` jadvaliga `last_order_number` ustuni qo'shish (Alembic migratsiyasi) va `create_order` da `SELECT ... FOR UPDATE` bilan atomik raqamlashga o'tkazish (race condition'ni yo'qotish).

#### 1.4. Frontend tezkor tuzatishlari
- [x] **1.4.1.** O'zbekistonning 14 ta viloyati va 8 ta soha ro'yxatini umumiy `frontend/src/data/constants.ts` fayliga chiqarish.
- [x] **1.4.2.** `Catalog.tsx` va `Constructor.tsx` ni ushbu umumiy `constants.ts` dan foydalanishga o'tkazish.
- [x] **1.4.3.** `npm run build` (`tsc --noEmit && vite build`) orqali xatosiz buildni tekshirish.

---

### 2-bosqich: Real To'lovlar, Obuna Avtomatizatsiyasi va Xaridor Tajribasi

#### 2.1. Hamyonni real to'lov tizimi orqali to'ldirish
- [x] **2.1.1.** To'lov provayderini tanlash va `payment_invoices` jadvali (model + Alembic migratsiya: `id`, `user_id`, `provider`, `amount`, `status`, `external_id`, `created_at`, `paid_at`) yaratish.
- [x] **2.1.2.** Click / Payme (yoki Uzum) invoice yaratish va webhook qabul qilish endpointlarini (`backend/app/api/v1/payments.py`) yozish (imzo tekshiruvi + idempotentlik bilan).
- [x] **2.1.3.** Muvaffaqiyatli to'lovda `User.balance` ni oshirish, `WalletTransaction(tx_type="topup")` yozish va foydalanuvchiga Telegram orqali chek yuborish.
- [x] **2.1.4.** Frontend `Constructor` (`Tarif & Bot` tabi) va Telegram bot `sb:menu` ga `💳 Hisobni to'ldirish` tugmasi va oqimini qo'shish.

#### 2.2. Obuna Workerini to'liq ishga tushirish (`scheduler.py`)
- [x] **2.2.1.** `check_expiring_subscriptions`: trial yoki PRO tugashiga **3 kun** va **1 kun** qolganda sotuvchiga Telegram orqali eslatma yuborish (takroriy yubormaslik uchun Redis/DB belgisi bilan).
- [x] **2.2.2.** `process_expired_pro_subscriptions`: muddati tugagan PRO obunalarda `auto_renew=True` va balans yetarli bo'lsa avtomatik `49,000` so'm yechib +30 kun uzaytirish; mablag' yetmasa `free` ga o'tkazish va sotuvchiga xabar yuborish.
- [x] **2.2.3.** PRO tugaganda ulangan `CustomBot` siyosatini amalga oshirish (masalan: 3 kunlik grace period, keyin `is_active=False` va sotuvchiga ogohlantirish).

#### 2.3. Xaridor kabineti (`/my-orders`)
- [x] **2.3.1.** `frontend/src/api/client.ts` ga `fetchMyOrdersApi()` (`GET /api/v1/my-orders`) qo'shish.
- [x] **2.3.2.** `frontend/src/pages/MyOrders.tsx` sahifasini yaratish (buyurtmalar ro'yxati, jonli status badge, do'kon havolasi, "Qayta buyurtma berish" tugmasi).
- [x] **2.3.3.** `App.tsx` ga `/my-orders` marshrutini va `Catalog` / `Storefront` navigatsiyasiga havolasini qo'shish.

#### 2.4. Ish vaqti va minimal tayyorlash vaqti qoidalari
- [x] **2.4.1.** Backend `create_order` da ixtiyoriy validatsiya: `min_prep_hours > 0` bo'lsa va `delivery_time` kiritilgan bo'lsa, minimal tayyorlash vaqtidan oldingi vaqtni rad etish.
- [x] **2.4.2.** Frontend `StorefrontView.tsx` da `work_hours_json.enabled === true` bo'lganda joriy Toshkent vaqtiga ko'ra ochiq/yopiq status bannerini ko'rsatish.
- [x] **2.4.3.** `CheckoutModal.tsx` da `datetime-local` inputiga `min` atributini `now + min_prep_hours` qilib avtomatik hisoblab berish.

---

### 3-bosqich: Sotuvchi Uchun Savdo va Marketing Vositalari

#### 3.1. Sotuvchi Analitikasi va Kechki Hisobot (21:00)
- [x] **3.1.1.** Backendda `GET /api/v1/shops/{slug}/analytics?period=7d|30d` endpointini yaratish (jami tushum, buyurtmalar soni, o'rtacha chek, bekor qilinganlar ulushi, Top-10 mahsulotlar).
- [x] **3.1.2.** `scheduler.py` ga har kuni soat **21:00 (Asia/Tashkent)** da faol do'kon egalariga Telegram orqali kunlik yakuniy hisobot yuboruvchi job qo'shish.
- [x] **3.1.3.** Frontend `Orders.tsx` yoki alohida `Analytics` bo'limida grafik/KPI kartochkalarni ko'rsatish.

#### 3.2. Yetkazib berish narxi va bepul chegara
- [x] **3.2.1.** `shops` jadvaliga `delivery_fee` (`NUMERIC(15, 2)`) va `free_delivery_threshold` (`NUMERIC(15, 2)`, nullable) ustunlarini qo'shish (model + Alembic).
- [x] **3.2.2.** `create_order` da `pickup_type == "delivery"` bo'lganda yetkazish narxini avtomatik hisoblash va `ShopOrder` da alohida saqlash, kanal chekida ko'rsatish.
- [x] **3.2.3.** `Constructor` (`Do'kon` tabi) va `CheckoutModal` / `CartSheet` UI'ga yetkazish narxi hamda "Bepul yetkazishga yana X so'm qoldi" indikatorini qo'shish.

#### 3.3. Chegirmalar va Promo-kodlar
- [x] **3.3.1.** `shop_products` jadvaliga `compare_at_price` (eski narx) qo'shish va vitrinada chegirma foizi badge'ini chiqarish.
- [x] **3.3.2.** `shop_promocodes` jadvali (`code`, `discount_type`: percent/fixed, `discount_value`, `min_order_amount`, `max_uses`, `expires_at`) va CRUD API yaratish.
- [x] **3.3.3.** `CheckoutModal` da promo-kod kiritish va backendda chegirmali yakuniy summani xavfsiz hisoblash.

#### 3.4. Mijozlarga Xabarnoma (Broadcast — PRO) va Xodimlar (Staff)
- [x] **3.4.1.** Sotuvchi do'konidan buyurtma bergan mijozlar ro'yxati (`GET /api/v1/shops/{slug}/customers`) va PRO tarifda aksiya xabari yuborish (navbat + rate-limit bilan).
- [x] **3.4.2.** `shop_staff` jadvali (`shop_id`, `user_id`, `role`: manager/operator) qo'shib, do'kon egasidan tashqari operatorlarga faqat buyurtma statusi va stop-listni boshqarish ruxsatini berish.

---

### 4-bosqich: Masshtablash, Refaktoring va Platforma Boshqaruvi

#### 4.1. Frontend arxitekturasini modullashtirish
- [x] **4.1.1.** `Constructor.tsx` (2,273 qator) ni `frontend/src/components/constructor/tabs/` ostida 7 ta alohida tab komponentiga ajratish (`ThemeTab`, `BrandingTab`, `TextsTab`, `SectionsTab`, `ShopSettingsTab`, `ProductsTab`, `PlanBotTab`).
- [x] **4.1.2.** `StorefrontView.tsx` (1,184 qator) ni `frontend/src/components/storefront/sections/` ostida alohida blok fayllariga ajratish (`HeroSection`, `PromoSection`, `CategorySection`, `ProductSection`, `ProductDetailSheet`, `FooterSection`).
- [x] **4.1.3.** Asosiy foydalanuvchi oqimlari (Katalog → Vitrina → Savat → Checkout → Orders) uchun Playwright E2E testlarini qo'shish.

#### 4.2. Platforma Super-Admin Paneli
- [x] **4.2.1.** `ADMIN_TELEGRAM_IDS` bilan himoyalangan `/api/v1/admin/*` endpointlari: barcha do'konlar ro'yxati, umumiy statistika, qo'lda balans to'ldirish (audit log bilan), spam do'konni katalogdan yashirish.
- [x] **4.2.2.** Oddiy Admin UI sahifasi (`/admin`) yoki Telegram bot ichidagi `/admin` menyusi.

#### 4.3. Infratuzilma, Monitoring va Kengaytirish
- [x] **4.3.1.** `alembic/versions/0001_initial.py` dagi ishlatilmayotgan eski modullar jadvallari bo'yicha tozalash migratsiyasi (yoki alohida arxivlash qarori).
- [x] **4.3.2.** Sentry (backend + frontend xatoliklar monitoringi) va S3 kunlik PostgreSQL backup holatini Telegramga hisobot qilib yuborish.
- [x] **4.3.3.** Rasmlar uchun AWS CloudFront CDN ulash (S3 ustidan tezroq yuklanish uchun).

---

## 6. Tezkor Ishga Tushirish va Tekshirish Eslatmasi

- **Lokal Backend:** `cd backend && uvicorn app.main:app --reload` (SQLite avtomatik yaratiladi; demo ma'lumot: `python -m app.db.seed`).
- **Lokal Frontend:** `cd frontend && npm run dev` (`http://localhost:5173`, `/api` va `/media` backendga proxy qilinadi).
- **AWS Production Deploy:** Batafsil qo'llanma [aws_deploy_reja.md](aws_deploy_reja.md) da (`init-ssl.sh` → `deploy.sh` → `GET /health/ready`).

---

## 7. Bajarilgan Ishlar Jurnali (Progress Log)

> **Qoida:** Har bir qadam yoki vazifa yakunlanganda:
> 1. Yuqoridagi 5-bo'limda tegishli qadamni `[x]` qilib belgilang.
> 2. Quyidagi jadvalga yangi qator qo'shib, sana, qadam raqami, qilingan ish, o'zgargan asosiy fayllar va tekshiruv natijasini yozib boring.

| Sana | Qadam | Bajarilgan ish | O'zgargan fayllar | Holat / Tekshiruv |
|---|---|---|---|---|
| 2026-12-11 | `0.1` | Loyiha kod bazasi to'liq o'rganildi, biznes mantiq auditi o'tkazildi, 4 bosqichli qadamma-qadam reja va jurnal bilan `xarita.md` yaratildi. | `xarita.md` | ✅ Tayyor |
| 2026-12-11 | `1.2.1–1.2.4` | Xavfsizlik bo'shliqlari yopildi: productionda `wallet/topup` `ADMIN_TELEGRAM_IDS` bilan cheklandi, custom botlar uchun HMAC `derive_custom_webhook_secret` + `secret_token` tekshiruvi qo'shildi, kanal cheki callbackida egadorlik va kanal admini tekshiruvi qo'shildi. | `backend/app/core/config.py`, `backend/app/core/security.py`, `backend/app/api/v1/auth.py`, `backend/app/services/custom_bot.py`, `backend/app/bot/webhook.py`, `backend/app/bot/main_bot.py` | ✅ `pytest` 7/7 |
| 2026-12-11 | `1.3.1–1.3.3` | Buyurtma oqimi yangilandi: `completed` (`🏁 Yakunlandi / Yetkazildi`) holati backend/bot/frontendga qo'shildi, chek HTMLiga `To'lov chekini ko'rish` havolasi kiritildi, `shops.last_order_number` + Alembic migratsiyasi (`0002`) va `SELECT ... FOR UPDATE` atomik raqamlash qo'shildi. | `backend/app/models/shop.py`, `backend/app/schemas/shop.py`, `backend/app/services/receipt.py`, `backend/app/api/v1/shops.py`, `backend/alembic/versions/0002_shop_last_order_number.py`, `frontend/src/types/index.ts`, `frontend/src/pages/Orders.tsx` | ✅ `pytest` + `npm run build` |
| 2026-12-11 | `1.1.1–1.1.4` | Eski ERP/Liga testlari tozalandi, do'kon, xavfsizlik (`wallet/topup`, custom webhook secret), `completed` status, chek havolasi va `order_status` callback ruxsat testlari qo'shildi. | `backend/tests/test_api.py` | ✅ `pytest`: 7 passed |
| 2026-12-11 | `1.4.1–1.4.3` | O'zbekistonning 14 viloyati va 8 soha ro'yxati umumiy `constants.ts` ga chiqarildi, `Catalog.tsx` va `Constructor.tsx` unga ulandi. | `frontend/src/data/constants.ts`, `frontend/src/pages/Catalog.tsx`, `frontend/src/pages/Constructor.tsx` | ✅ `npm run build` OK |
| 2026-12-11 | `2.1.1–2.1.4` | `payment_invoices` jadvali (Alembic `0003`), Click (Prepare/Complete) va Payme (JSON-RPC) imzoli idempotent webhooklari, Telegram chek xabarnomasi hamda Frontend (`Constructor`) va Bot (`sb:menu`) to'ldirish oqimi qo'shildi. | `backend/app/models/core.py`, `backend/alembic/versions/0003_payment_invoices.py`, `backend/app/services/payments.py`, `backend/app/api/v1/payments.py`, `backend/app/bot/main_bot.py`, `frontend/src/pages/Constructor.tsx` | ✅ `pytest` 10/10 |
| 2026-12-11 | `2.2.1–2.2.3` | Obuna workeri kengaytirildi: 3 kun/1 kun qolganda Redis dedup bilan eslatmalar, muddati tugagan PRO uchun avtomatik uzaytirish (`auto_renew`), 3 kunlik grace perioddan so'ng `CustomBot` pauzasi va PRO yoqilganda avtomatik tiklash. | `backend/app/workers/scheduler.py`, `backend/app/services/subscription.py` | ✅ `pytest` 10/10 |
| 2026-12-11 | `2.3.1–2.3.3` | Xaridor kabineti (`/my-orders`) yaratildi: `fetchMyOrdersApi()`, jonli statuslar, do'kon havolasi, "Qayta buyurtma berish", `Catalog` va `Storefront` navigatsiyasi. | `backend/app/schemas/shop.py`, `backend/app/api/v1/shops.py`, `frontend/src/api/client.ts`, `frontend/src/pages/MyOrders.tsx`, `frontend/src/App.tsx`, `frontend/src/pages/Catalog.tsx`, `frontend/src/pages/Storefront.tsx` | ✅ `npm run build` OK |
| 2026-12-11 | `2.4.1–2.4.3` | Backend `create_order` da `min_prep_hours` validatsiyasi, `StorefrontView` da Toshkent vaqtiga ko'ra jonli Ochiq/Yopiq status banneri, `CheckoutModal` da avtomatik `min` vaqt atributi qo'shildi. | `backend/app/api/v1/shops.py`, `frontend/src/components/storefront/StorefrontView.tsx`, `frontend/src/components/cart/CheckoutModal.tsx`, `backend/tests/test_api.py` | ✅ `pytest` 10/10 + build OK |
| 2026-12-11 | `3.1.1–3.1.3` | Sotuvchi analitikasi (`GET /shops/{slug}/analytics?period=7d\|30d`), `scheduler.py` da 21:00 (Asia/Tashkent) kunlik Telegram hisobot jobi hamda `Orders.tsx` da KPI kartochkalar, kunlik tushum grafigi va Top-10 mahsulotlar bo'limi qo'shildi. | `backend/app/api/v1/shops.py`, `backend/app/schemas/shop.py`, `backend/app/workers/scheduler.py`, `frontend/src/pages/Orders.tsx`, `frontend/src/api/client.ts` | ✅ `pytest` 11/11 + build OK |
| 2026-12-11 | `3.2.1–3.2.3` | `shops` ga `delivery_fee` va `free_delivery_threshold`, `shop_orders` ga `subtotal_amount`/`delivery_fee`/`discount_amount`/`promocode_code` qo'shildi (Alembic `0004`), chek HTMLi yangilandi, `Constructor`, `CartSheet` va `CheckoutModal` ga bepul yetkazish indikatori qo'shildi. | `backend/app/models/shop.py`, `backend/alembic/versions/0004_stage3_marketing_tools.py`, `backend/app/services/receipt.py`, `frontend/src/components/cart/CartSheet.tsx`, `frontend/src/components/cart/CheckoutModal.tsx`, `frontend/src/pages/Constructor.tsx` | ✅ `pytest` 11/11 + build OK |
| 2026-12-11 | `3.3.1–3.3.3` | `shop_products.compare_at_price` (vitrinada `-XX%` chegirma badge va eski narx), `shop_promocodes` CRUD + `/promocodes/validate`, `create_order` da atomik promo-kod qo'llash va `CheckoutModal` / `MarketingPanel` UI qo'shildi. | `backend/app/models/shop.py`, `backend/app/api/v1/shops.py`, `frontend/src/components/storefront/StorefrontView.tsx`, `frontend/src/components/cart/CheckoutModal.tsx`, `frontend/src/components/constructor/MarketingPanel.tsx` | ✅ `pytest` 11/11 + build OK |
| 2026-12-11 | `3.4.1–3.4.2` | Mijozlar ro'yxati (`GET /customers`), PRO/Trial `POST /broadcast` (rate-limit bilan), `shop_staff` (`manager`/`operator`) RBAC ruxsatlari (API + bot callback) va `Constructor` (`Marketing` tabi) boshqaruvi qo'shildi. | `backend/app/models/shop.py`, `backend/app/api/v1/shops.py`, `backend/app/bot/main_bot.py`, `frontend/src/components/constructor/MarketingPanel.tsx`, `backend/tests/test_api.py` | ✅ `pytest` 11/11 + build OK |
| 2026-12-11 | `4.1.1–4.1.3` | `StorefrontView.tsx` 6 ta section komponentiga, `Constructor.tsx` 7 ta tab komponentiga ajratildi; Playwright E2E (`playwright.config.ts`, `e2e/storefront-flow.spec.ts`) qo'shildi. | `frontend/src/components/storefront/sections/*`, `frontend/src/components/constructor/tabs/*`, `frontend/playwright.config.ts`, `frontend/e2e/storefront-flow.spec.ts` | ✅ `npm run build` OK |
| 2026-12-11 | `4.2.1–4.2.2` | `ADMIN_TELEGRAM_IDS` bilan himoyalangan `/api/v1/admin/*` (statistika, do'konlar, spam yashirish, audit-logli qo'lda top-up) va `/admin` UI sahifasi yaratildi. | `backend/app/api/v1/admin.py`, `backend/app/api/v1/router.py`, `frontend/src/pages/Admin.tsx`, `frontend/src/App.tsx`, `frontend/src/api/client.ts` | ✅ `pytest` 12/12 + build OK |
| 2026-12-11 | `4.3.1–4.3.3` | Eski ERP/Edu/Liga jadvallarini tozalovchi `0005` Alembic migratsiyasi, Backend+Frontend Sentry monitoringi, S3 kunlik PostgreSQL backup + Telegram hisobot skripti (`backup-db.sh`) va AWS CloudFront CDN (`CLOUDFRONT_DOMAIN`) qo'shildi. | `backend/alembic/versions/0005_drop_legacy_unused_tables.py`, `backend/app/main.py`, `backend/app/services/media.py`, `frontend/src/utils/monitoring.ts`, `deploy/aws/backup-db.sh` | ✅ `pytest` 12/12 + build OK |
| 2026-12-22 | `Uslublar` | 5 ta vitrina uslubi (`theme.style`: shrift, hero, kartochka, kategoriya ko'rinishi) qo'shildi; do'kon yopiq paytda hero'da "Buyurtmalar ochiq" chiqishi va saqlashda FAQ yo'qolishi tuzatildi. | `frontend/src/data/shopStyles.ts`, `frontend/src/components/storefront/sections/*`, `frontend/src/components/constructor/tabs/ThemeTab.tsx`, `backend/app/api/v1/shops.py`, `frontend/e2e/shop-styles.spec.ts` | ✅ `pytest` 19/19 + build OK |
| 2026-12-22 | `Bloklar` | Vitrinaga 6 turdagi blok qo'shish: tanlangan mahsulotlar, aksiya taymeri, afzalliklar, rasm va matn, galereya, mijozlar fikri (`theme_config.blocks`, tartibda `block:<id>`). | `frontend/src/data/shopBlocks.ts`, `frontend/src/components/constructor/BlockEditor.tsx`, `frontend/src/components/storefront/sections/BlockSections.tsx`, `backend/app/services/shop_blocks.py`, `frontend/e2e/shop-blocks.spec.ts` | ✅ `pytest` 21/21 + build OK |
| 2026-12-22 | `Shablonlar` | 8 ta soha shabloni (uslub + bloklar + shior) yangi do'kon ochishda va `Mavzu` tabida; AI to'ldirish uslub va bloklarni ham qo'yadi; bo'sh matnlar o'rniga demo do'kon matni chiqishi tuzatildi. | `frontend/src/data/shopTemplates.ts`, `frontend/src/components/constructor/tabs/ThemeTab.tsx`, `frontend/src/components/constructor/AiSetupModal.tsx`, `frontend/src/pages/Constructor.tsx`, `frontend/e2e/shop-templates.spec.ts` | ✅ `pytest` 21/21 + build OK |
| 2026-12-23 | `Tahrirxona` | F-004 1-bosqich: sahifaning o'zida matn yozish, blok qo'shish, nusxalash, surish, o'chirish; qoralama va "Chop etish"; yangi bloklar: matn, tugma, video, xarita. Hammasi `page_editor` kaliti ortida. | `frontend/src/pages/PageEditor.tsx`, `frontend/src/components/editor/*`, `frontend/src/components/storefront/editing.tsx`, `backend/app/services/page_editor.py`, `backend/app/api/v1/page_editor.py`, `backend/alembic/versions/0013_theme_draft.py`, `frontend/e2e/page-editor.spec.ts` | ✅ `pytest` 103/103 + build OK |
| 2026-12-23 | `Sahifalar` | F-004 2-bosqichning birinchi qismi: do'konda bir nechta sahifa va menyu, 3 ta tayyor sahifa, tugmadan sahifaga havola. | `frontend/src/data/shopPages.ts`, `frontend/src/components/editor/PagesPanel.tsx`, `frontend/src/components/storefront/sections/SiteHeader.tsx`, `backend/app/services/shop_blocks.py`, `frontend/e2e/shop-pages.spec.ts` | ✅ `pytest` 117/117 + build OK |
| 2026-12-25 | `Zaxira` | Baza nusxasi skripti tuzatildi: sozlamalar `backend/.env` dan olinadi, nusxa to'liqligi tekshiriladi, alohida yopiq bucketga (`BACKUP_S3_BUCKET`) yuklanadi, xato bo'lsa Telegramga xabar boradi. Rasmlar bucketida faqat `*.webp` ochiq qoladi. | `deploy/aws/backup-db.sh`, `deploy/aws/s3-iam-policy.json`, `backend/.env.production.example`, `aws_deploy_reja.md` | ⏳ Soxta docker/aws bilan 10 holat sinaldi, haqiqiy serverda hali yo'q |
| 2026-12-25 | `AI to'ldirish` | AI javobi tekshirib o'qiladi: noto'g'ri turdagi qiymat konstruktorni qulatmaydi, manzil vitrinaga to'g'ri tushadi, qayta qo'llash mahsulotlarni ikkilantirmaydi, matnli narx (`"50 000"`, `"50 ming"`) o'qiladi, qo'shilmagan narsalar sababi bilan aytiladi. | `frontend/src/data/aiSetup.ts`, `frontend/src/components/constructor/AiSetupModal.tsx`, `frontend/src/components/constructor/FaqEditor.tsx`, `frontend/src/pages/Constructor.tsx`, `frontend/e2e/ai-setup.spec.ts` | ✅ `ai-setup` e2e 11/11 + build OK |
| 2026-12-27 | `Real sinov` | Haqiqiy Postgres 16 bilan sinovda topilgan xatolar tuzatildi: parallel buyurtmalar baza ulanishlarini tugatib serverni qotirmaydi, bir xil nomli do'konlar bir vaqtda ochilganda 500 chiqmaydi, `\u0000` belgisi 400 qaytaradi, 00:00–00:00 — 24 soat ochiq, AI aytmagan ish vaqti yoqilmaydi. Zaxira skripti real `pg_dump` bilan sinaldi va nusxa tiklandi. | `backend/app/api/v1/shops.py`, `backend/app/main.py`, `backend/app/workers/scheduler.py`, `frontend/src/utils/workHours.ts`, `frontend/src/data/aiSetup.ts`, `frontend/src/components/storefront/sections/FooterSection.tsx` | ✅ `pytest` 161/161, Postgres'da 40 ta parallel buyurtma OK. Docker, S3 va Telegram serverda hali sinalmagan |
