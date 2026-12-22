# Tuzatish rejasi: xabar va buyurtma yo'qolmasin

**Maqsad:** har bir buyurtma sotuvchiga yetib borsin, har bir xaridor javob olsin, yuborilmagan xabar jimgina yo'qolmasin.

**Boshlang'ich holat (2026-12-22):** backendda 17 ta test o'tadi, frontend xatosiz yig'iladi. Quyidagi muammolar kodni o'qib topilgan, jonli botda hali takrorlanmagan. Shuning uchun har bir tuzatish avval muammoni ko'rsatadigan testdan boshlanadi.

**Holat:** 0, 1 va 2-ishlar kodda tayyor (2026-12-22), haqiqiy botda hali sinalmagan. 3–6-ishlar boshlanmagan.

**Ish davomida topilgan va tuzatilgan qo'shimcha xatolar:**
- Kanal ulangan do'konda buyurtma berish 500 xato bilan tugardi: buyurtma bazaga yozilar, lekin xaridor xato ko'rar va chek kanalga bormas edi. Mavjud testlar soxta token bilan ishlagani uchun buni ko'rmagan.
- Shaxsiy bot ulanganda uning tokeni server logiga ochiq yozilardi. **Eski loglarda tokenlar qolgan bo'lishi mumkin.**
- Juda uzun buyurtma cheki Telegramning 4096 belgilik chegarasidan oshib, umuman yuborilmasdi.

**Bu rejaga kirmaydi:** cashback, referal, savat eslatmasi, rus tili. Ular shu ishlar tugagach boshlanadi.

## Umumiy ko'rinish

| # | Ish | Nima o'zgaradi | Hajmi | Bog'liqlik |
|---|---|---|---|---|
| 0 ✅ | Avtomatik testlar (CI) | Har bir push tekshiriladi | Kichik | yo'q |
| 1 ✅ | Ishonchli yuborish | Xabar yetadigan bot orqali ketadi | O'rta | 0 |
| 2 ✅ | Sotuvchiga buyurtma xabari | Kanalsiz do'kon ham buyurtmani ko'radi | O'rta | 1 |
| 3 | Xaridorga tasdiq va ruxsat | Mijoz buyurtma o'tganini biladi | Kichik | 1 |
| 4 | Savollarni sotuvchiga yetkazish | Botga yozgan mijoz javob oladi | O'rta | 1 |
| 5 | Broadcastni fonga o'tkazish | Katta bazada ham uzilmaydi | Katta | 1 |
| 6 | Mayda tuzatishlar | Limit, qo'llanma, eski narx | Kichik | 0 |

Tartib: 0 → 1 → 2 → 3 → 4 → 5. 6-ish 0-ishdan keyin istalgan vaqtda qilinadi. Har biri alohida commit va alohida deploy.

---

## 0. Avtomatik testlar

**Muammo:** repoda CI yo'q, xato faqat deploydan keyin bilinadi.

**Qilinadi:**
- `.github/workflows/ci.yml`: backend `pytest` va frontend `npm run build`, parallel.
- Migratsiyalar PostgreSQL 16 da `alembic upgrade head` bilan tekshiriladi, chunki testlar SQLite'da ishlaydi.

**Tayyor bo'ldi:** xato kiritilgan sinov branchida CI qizil, tuzatilganda yashil.

## 1. Ishonchli yuborish

**Muammo:** `_get_sender_bot` (`backend/app/services/receipt.py`) shaxsiy bot ulangan bo'lsa faqat o'shani ishlatadi. Bot kanalda admin bo'lmasa yoki mijoz uni `/start` qilmagan bo'lsa, xato logga yoziladi va xabar yo'qoladi.

**Qilinadi:**
1. Migratsiya `0008`:
   - `bot_contacts`: `user_id`, `bot_id`, `can_message`, `last_seen_at`, `blocked_at`. `(user_id, bot_id)` yagona. Kim qaysi botdan xabar ola olishini saqlaydi.
   - `order_messages`: `order_id`, `chat_id`, `message_id`, `bot_id`, `kind`. Telegram xabarni faqat uni yuborgan bot tahrirlay oladi, shuning uchun `bot_id` shart. Eski `channel_message_id` o'z joyida qoladi.
2. Yangi `backend/app/services/notify.py`, barcha xabarlar uchun bitta yo'l:
   - avval shaxsiy bot, yetmasa asosiy bot;
   - zaxiraga faqat aniq rad javobida o'tiladi (bloklangan, chat topilmadi, huquq yo'q). Timeout'da o'tilmaydi, aks holda xabar ikki marta borishi mumkin;
   - `RetryAfter` kelsa, Telegram aytgan vaqtcha kutiladi;
   - natija qaytariladi: yuborildi, bloklangan yoki xato.
3. `/start` va har bir xabarda `bot_contacts` yangilanadi. `my_chat_member` hodisasi orqali bloklash ham yoziladi.
4. `allowed_updates` ga `my_chat_member` qo'shiladi. Avval ulangan shaxsiy botlarda webhook qayta o'rnatilishi kerak: bir martalik skript yoziladi va `deploy.sh` ga qo'shiladi.
5. `receipt.py` va `scheduler.py` shu servisga o'tkaziladi.

**Testlar:** shaxsiy bot rad etsa asosiy bot yuboradi; timeout'da takror yuborilmaydi; eski buyurtma cheki uni yuborgan bot orqali tahrirlanadi.

**Tayyor bo'ldi:** kanalda admin bo'lmagan shaxsiy bot ulangan do'konda ham chek kanalga boradi.

## 2. Sotuvchiga buyurtma xabari

**Muammo:** `channel_id` bo'sh bo'lsa, `send_order_receipt_to_channel` hech narsa yubormaydi. Yangi do'kon botdan kanalsiz ochiladi.

**Qilinadi:**
1. Kanal yo'q yoki kanalga yuborish muvaffaqiyatsiz bo'lsa, chek status tugmalari bilan do'kon egasining shaxsiy chatiga boradi. Kanal ishlasa, shaxsiy chatga takror yuborilmaydi.
2. Kanalga yuborib bo'lmasa, egaga sababi ham yoziladi: "Bot kanalda admin emas" (kuniga ko'pi bilan 1 marta).
3. Status qayerda bosilsa ham, barcha chek nusxalari yangilanadi. Bir xil statusni qayta bosish mijozga takror xabar yubormaydi.
4. Workerda har 5 daqiqada nazorat:
   - cheki hech qayerga bormagan buyurtma qayta yuboriladi (2, 4, 8... daqiqa oralatib);
   - 15 daqiqa "Yangi" holatida qolgan buyurtma uchun ega 1 marta eslatma oladi, ish vaqtidan tashqarida emas. Ish vaqti sozlanmagan do'konda 08:00–22:00 deb olinadi.
   - Faqat oxirgi 24 soatdagi buyurtmalar olinadi, deploydan keyin eski buyurtmalar yog'ilib ketmasin.
5. Konstruktorga "Kanalni tekshirish" tugmasi: sinov xabarini yuboradi va natijani ko'rsatadi.

**Testlar:** kanalsiz do'konda chek egaga boradi; kanal ishlasa takror yo'q; begona odam status tugmasini ishlata olmaydi; eslatma bir marta boradi.

**Tayyor bo'ldi:** yangi do'kon ochib, hech narsa sozlamasdan buyurtma berilganda, ega chekni o'z chatida oladi.

## 3. Xaridorga tasdiq va xabar ruxsati

**Muammo:** buyurtmadan keyin chatga hech narsa kelmaydi. Mini App to'g'ridan-to'g'ri havoladan ochilsa va `/start` bosilmagan bo'lsa, bot mijozga yoza olmaydi.

**Qilinadi:**
1. `create_order` dan keyin xaridorga: buyurtma raqami, tarkibi, jami summa, qabul turi va "Mening buyurtmalarim" tugmasi.
2. Tasdiq ham sotuvchi cheki kabi fonda (`BackgroundTasks`) yuboriladi, checkout Telegramni kutmaydi.
3. `frontend/src/sdk/telegram.ts` ga `requestWriteAccess` qo'shiladi. Buyurtma yuborilishidan oldin so'raladi. Rad etilsa yoki Telegram eski bo'lsa, buyurtma baribir o'tadi.
4. Ruxsat `bot_contacts` ga yoziladi. Qaysi bot ekanini server tekshirilgan `initData` dan oladi, frontendga ishonilmaydi.
5. Ruxsat bo'lmasa, yakuniy ekranda "Status xabarlarini olish uchun botni oching" tugmasi chiqadi.

**Testlar:** tasdiq bir marta boradi; Telegram xato bersa ham buyurtma `201` qaytaradi; ruxsat rad etilganda buyurtma o'tadi.

**Tayyor bo'ldi:** botni hech qachon ochmagan akkaunt buyurtma berib, ruxsat bergach, tasdiq va status xabarlarini oladi.

## 4. Savollarni sotuvchiga yetkazish

**Muammo:** `handle_fsm_text` (`backend/app/bot/main_bot.py`) faol qadam bo'lmasa xabarni javobsiz tashlab yuboradi. Rasmlar bilan ham shunday.

**Qilinadi:**
1. Migratsiya `0009`: `support_messages` (`shop_id`, `customer_id`, `bot_id`, `owner_chat_id`, `owner_message_id`, `created_at`).
2. **Shaxsiy botda:** mijozning matni yoki rasmi egaga ismi va oxirgi buyurtma raqami bilan boradi. Mijozga "Savolingiz sotuvchiga yuborildi" deyiladi.
3. Ega shu xabarga **reply** qilsa, javob mijozga do'kon nomidan boradi.
4. **Asosiy botda:** mijozdan qaysi do'konga yozayotgani so'raladi (oxirgi buyurtma bergan do'konlari). Buyurtmasi bo'lmasa, bosh menyu ko'rsatiladi.
5. Himoya: bir mijozdan daqiqasiga 5 ta xabar; faqat do'kon egasi javob bera oladi; do'kon ochish kabi qadamlar avvalgidek ishlaydi.

**Testlar:** savol va javob to'g'ri odamga boradi; begona odamning reply'i o'tmaydi; mahsulot qo'shish qadamlari buzilmagan.

**Tayyor bo'ldi:** mijoz "Yetkazib berish bormi?" deb yozadi, ega reply qiladi, mijoz javobni o'sha botda oladi.

## 5. Broadcastni fonga o'tkazish

**Muammo:** `send_shop_broadcast` barcha xabarlarni HTTP so'rov ichida ketma-ket yuboradi. Nginx'da timeout sozlanmagan (standart 60 soniya), shuning uchun bir necha yuz mijozda uzilishi mumkin. Uzilgach kimga borgani noma'lum qoladi.

**Qilinadi:**
1. Migratsiya `0010`: `broadcasts` (matn, holat, sonlar) va `broadcast_deliveries` (har bir mijoz bo'yicha holat, takrorlanmas).
2. API xabarni navbatga qo'yib darhol javob beradi. Holat uchun `GET /shops/{slug}/broadcasts/{id}`.
3. Worker yuboradi: bir botdan soniyasiga ko'pi bilan 20 ta. Worker qayta ishga tushsa, qolgan joyidan davom etadi.
4. Botni bloklaganlar ro'yxatdan chiqariladi.
5. Har bir xabarda "Obunani bekor qilish" tugmasi. Bekor qilgan mijoz status xabarlarini olishda davom etadi.
6. `MarketingPanel.tsx`: jarayon, yuborildi, bloklagan va xato sonlari.

**Testlar:** 1000 ta soxta mijozda uzilish va takror yo'q; worker o'rtada to'xtasa davom etadi; bekor qilganlarga bormaydi; `RetryAfter` dan keyin davom etadi.

**Tayyor bo'ldi:** API 1 soniyadan tez javob beradi va hisobotdagi sonlar jami mijozlar soniga teng chiqadi.

## 6. Mayda tuzatishlar

| Muammo | Tuzatish |
|---|---|
| Bepul tarifdagi haftalik broadcast limiti mijoz yo'q bo'lsa yoki 10 daqiqalik cheklov rad etsa ham sarflanadi | Limitni faqat haqiqatan yuborilgan broadcast sarflaydi |
| Qo'llanma taklifi 1 soatlik tanaffusdan keyingi `/start` da yana chiqadi (belgi Redis'da 1 soat turadi) | Belgi `users` jadvaliga ko'chiriladi (migratsiya `0011`) |
| Savat va "Qayta buyurtma" eski narxni ko'rsatadi, server esa yangisini hisoblaydi | Do'kon ochilganda savat yangi narx bilan yangilanadi, tugagan mahsulot belgilanadi |

---

## Deploy tartibi

1. Bazadan zaxira nusxa: `deploy/aws/backup-db.sh`.
2. `deploy.sh`. Migratsiyalar backend ishga tushganda o'zi bajariladi. Ular faqat yangi jadval va ustun qo'shadi, shuning uchun eski kodga qaytish mumkin.
3. Sinov do'konida qo'lda tekshirish: kanalsiz buyurtma, kanalli buyurtma, shaxsiy bot, savol-javob.
4. 24 soat loglar va yetkazilmagan xabarlar kuzatiladi, keyin navbatdagi ish.

**Kerak bo'ladi:** sinov uchun alohida bot tokeni va 2 ta Telegram akkaunt (sotuvchi, xaridor). Token chatga yozilmaydi, serverdagi `backend/.env` ga qo'yiladi.

## Natijani qanday o'lchaymiz

| Ko'rsatkich | Maqsad |
|---|---|
| Sotuvchiga yetgan buyurtmalar | 100% |
| Birinchi javobgacha o'rtacha vaqt ("Yangi" → keyingi status) | haftama-hafta kamayadi |
| Tasdiq xabarini olgan xaridorlar | 90% dan yuqori |
| Holati noma'lum broadcast xabarlari | 0 |

Birinchi javob vaqti `shop_orders.first_response_at` ustuniga yoziladi (migratsiya `0008`).

## Siz hal qiladigan savollar

Javob bo'lmasa, qalin yozilgan variant bajariladi.

1. Kanal ishlab turganda ham egaga shaxsiy xabar borsinmi? **Yo'q, faqat kanal ishlamasa.**
2. Mijoz savollari xodimlarga ham borsinmi? **Yo'q, faqat egaga.**
3. Javobsiz buyurtma eslatmasi necha daqiqada? **15 daqiqa.**
4. Savol-javob bepul tarifda ham ishlasinmi? **Ha, chunki u xaridorni ushlab turadi.**
