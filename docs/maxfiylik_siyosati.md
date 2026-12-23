# MAXFIYLIK SIYOSATI
## Shaxsga doir ma'lumotlarni qayta ishlash va himoya qilish tartibi

**Kuchga kirish sanasi:** 2026-yil 13-dekabr  
**Joylashuv:** O‘zbekiston Respublikasi

Ushbu Maxfiylik siyosati O‘zbekiston Respublikasining **«Shaxsga doir ma'lumotlar to‘g‘risida»gi Qonuni (O‘RQ-547)** talablariga muvofiq ishlab chiqilgan bo‘lib, **[Yuridik shaxs / YaTT nomi]** (keyingi o‘rinlarda — **«Operator»** yoki **«Platforma»**) tomonidan «Ecotizim SuperBot» Telegram boti, unga ulangan shaxsiy sub-botlar va Telegram Mini App foydalanuvchilarining shaxsga doir ma'lumotlarini to‘plash, saqlash, qayta ishlash va himoya qilish tartibini belgilaydi.

Platformadan foydalanish orqali siz ushbu Maxfiylik siyosati shartlariga hamda shaxsga doir ma'lumotlaringizni unda ko‘rsatilgan maqsadlarda qayta ishlashga rozilik bildirasiz.

---

## 1. Biz qanday ma'lumotlarni to‘playmiz?

Platforma faqat xizmat ko‘rsatish va buyurtmalarni rasmiylashtirish uchun zarur bo‘lgan minimal ma'lumotlarni qayta ishlaydi:

### 1.1. Telegram hisob ma'lumotlari (avtomatik)
- Telegram foydalanuvchi identifikatori (`telegram_id`);
- Ism-familiya (`full_name`) va mavjud bo‘lsa Telegram foydalanuvchi nomi (`@username`);
- Telegram Mini App autentifikatsiya ma'lumotlari (`initData` — faqat foydalanuvchi shaxsini kriptografik tasdiqlash uchun).

### 1.2. Foydalanuvchi o‘zi taqdim etadigan ma'lumotlar
- **Telefon raqami** — Telegramning `requestContact` funksiyasi orqali faqat foydalanuvchining roziligi bilan;
- **Hududiy ma'lumotlar** — viloyat, tuman/shahar;
- **Buyurtma ma'lumotlari (Xaridorlar uchun)** — yetkazib berish manzili, geolokatsiya koordinatalari (`latitude`, `longitude`), yetkazish vaqti, buyurtma izohi hamda ixtiyoriy ravishda yuklangan P2P to‘lov cheki rasmi;
- **Do‘kon va biznes ma'lumotlari (Sotuvchilar uchun)** — do‘kon nomi, manzili, ish vaqti, Telegram kanal ID, mahsulotlar ro‘yxati, rasmlar, shuningdek ixtiyoriy ravishda kiritilgan P2P karta raqami va karta egasining ismi (faqat xaridorlarga to‘lov uchun ko‘rsatish maqsadida);
- **Shaxsiy sub-bot tokeni (PRO foydalanuvchilar uchun)** — Telegram `@BotFather` tokeni (faqat shifrlangan holda saqlanadi).

### 1.3. To‘lov va texnik ma'lumotlar
- Ichki hamyon balansi, kirim/chiqim tranzaksiyalari tarixi va to‘lov hisob-fakturalari (`Click`, `Payme`, `Paynet` identifikatorlari);
- Texnik xatoliklarni aniqlash va xavfsizlikni ta'minlash uchun server loglari va so‘rovlar tezligi cheklovi (rate-limit) ma'lumotlari.

### 1.4. Nasiya daftari ma'lumotlari
«Nasiya daftari» — Sotuvchi o‘z mijozlariga bergan nasiyalar hisobini yuritadigan bo‘lim. Unda quyidagilar qayta ishlanadi:
- **Sotuvchi kiritadigan ma'lumotlar:** mijozning ismi, telefon raqami (ixtiyoriy), nasiya va to‘lov summalari, sanasi, qaytarish muddati, izoh va nasiya chegarasi;
- **Buyurtmadan olinadigan ma'lumotlar:** Sotuvchi yakunlangan buyurtmani nasiyaga o‘tkazsa, undagi Xaridor ismi, telefon raqami, buyurtma raqami va summasi;
- **Mijoz o‘zi ulansa:** uning Telegram hisobi daftardagi yozuvga bog‘lanadi hamda nasiyalarni tasdiqlagani yoki noto‘g‘ri degani saqlanadi. Ulanish ixtiyoriy va faqat mijoz Sotuvchi yuborgan havolani ochib, «Ulanish» tugmasini bosganda amalga oshadi.

Mijoz Platformadan foydalanmasa ham, uning ma'lumotlarini daftarga Sotuvchi kiritishi mumkin. Bunda ma'lumotlarning to‘g‘riligi va ularni kiritish uchun mijozning roziligini olish Sotuvchining zimmasida.

> **Muhim:** Platforma **hech qachon** bank kartangizning amal qilish muddati, CVV/CVC kodi, PIN-kodi yoki bank SMS-tasdiqlash kodlarini so‘ramaydi va saqlamaydi. Onlayn to‘lovlar to‘g‘ridan-to‘g‘ri sertifikatlangan to‘lov tizimlarining (`Click`, `Payme`) himoyalangan sahifalarida amalga oshiriladi.

---

## 2. Ma'lumotlarni qayta ishlash maqsadlari

To‘plangan ma'lumotlardan faqat quyidagi maqsadlarda foydalaniladi:
1. Foydalanuvchini autentifikatsiya qilish va shaxsiy kabinetni taqdim etish;
2. Xaridorning buyurtmasini tegishli Sotuvchiga yetkazish va buyurtma holati (qabul qilindi, tayyorlanmoqda, yo‘lda, yakunlandi) haqida Telegram orqali xabarnoma yuborish;
3. Sotuvchining do‘konini, shaxsiy sub-botini va obuna tariflarini boshqarish;
4. Hamyonni to‘ldirish va obuna to‘lovlari bo‘yicha shaffof moliyaviy hisob yuritish;
5. Spam, firibgarlik va ruxsatsiz kirishlardan himoya qilish;
6. Foydalanuvchilarga texnik yordam ko‘rsatish va xizmat sifatini yaxshilash;
7. Sotuvchiga nasiya va to‘lovlar hisobini yuritish, qaytarish muddati o‘tgan nasiyalar haqida xabar berish;
8. Daftarga o‘zi ulangan mijozga qarzini ko‘rsatish, yangi va bekor qilingan yozuvlar hamda yaqinlashgan qaytarish muddati haqida Telegram orqali xabar yuborish.

---

## 3. Ma'lumotlarni uchinchi shaxslarga berish

Operator foydalanuvchilarning shaxsga doir ma'lumotlarini uchinchi shaxslarga **sotmaydi va ijaraga bermaydi**. Ma'lumotlar faqat quyidagi hollarda va zarur hajmda uzatilishi mumkin:
- **Sotuvchiga:** Xaridor ma'lum bir do‘kondan buyurtma berganida, buyurtmani bajarish uchun Xaridorning ismi, telefon raqami, manzili/geolokatsiyasi va buyurtma tarkibi shu do‘kon egasiga (va uning buyurtmalar kanaliga) uzatiladi;
- **Nasiya daftari doirasida:** yozuvlarni faqat shu do‘kon egasi va menejeri hamda daftarga ulangan mijozning o‘zi (faqat o‘ziga tegishlisini) ko‘radi. Mijoz ulanganda do‘kon faqat ulanganini va yozuvlarga bergan javobini ko‘radi, Telegramdagi ismi yoki `@username`i ko‘rsatilmaydi. Ma'lumotlar boshqa do‘konlarga berilmaydi, do‘konlar o‘rtasida umumiy «qarzdorlar ro‘yxati» yuritilmaydi. Sotuvchi daftarni Telegram orqali Excel fayl qilib olsa, shu faylning saqlanishi va maxfiyligi uchun o‘zi javob beradi;
- **To‘lov provayderlariga (`Click`, `Payme`):** Hamyonni to‘ldirish tranzaksiyasini amalga oshirish uchun faqat to‘lov identifikatori va summasi;
- **Texnik infratuzilma provayderlariga:** Ma'lumotlarni saqlash (server/bulut xotirasi), xatoliklarni kuzatish hamda Telegram API orqali xabar yuborish uchun;
- **Qonuniy talab asosida:** O‘zbekiston Respublikasining vakolatli davlat organlarining qonuniy va rasmiy so‘roviga binoan.

---

## 4. Ma'lumotlarni himoya qilish choralari

Operator shaxsga doir ma'lumotlarni ruxsatsiz kirish, o‘zgartirish, oshkor qilish yoki yo‘q qilishdan himoya qilish uchun quyidagi texnik va tashkiliy choralarni qo‘llaydi:
- Barcha ma'lumotlar almashinuvi **HTTPS (TLS/SSL)** protokoli orqali shifrlanadi;
- Telegram Mini App so‘rovlari har safar **HMAC-SHA256** kriptografik imzosi orqali tekshiriladi;
- Sotuvchilarning shaxsiy sub-bot tokenlari ma'lumotlar bazasida **AES-256 (Fernet)** algoritmi bilan shifrlangan holda saqlanadi;
- Har bir do‘kon ma'lumotlari qat'iy **multi-tenant izolyatsiya** va rolga asoslangan ruxsatlar bilan ajratilgan;
- Spam va DDoS hujumlariga qarshi Redis asosida so‘rovlar cheklovi (rate limiting) qo‘llaniladi;
- Ma'lumotlar bazasining muntazam zaxira nusxalari (backup) olinadi.

---

## 5. Ma'lumotlarni saqlash muddati va o‘chirish

5.1. Shaxsga doir ma'lumotlar Foydalanuvchi Platformadan foydalanayotgan davr mobaynida hamda qonunchilikda belgilangan moliyaviy hisobot muddatlari davomida saqlanadi.  
5.2. Foydalanuvchi istalgan vaqtda o‘z shaxsiy ma'lumotlarini yangilash, nusxasini so‘rash yoki akkauntini (va shaxsiy ma'lumotlarini) o‘chirishni talab qilish huquqiga ega.  
5.3. Ma'lumotlarni o‘chirish so‘rovi quyidagi aloqa kanallari orqali yuborilganda, Operator **10 (o‘n) ish kuni** ichida so‘rovni ko‘rib chiqadi va qonunchilikka ko‘ra saqlanishi majburiy bo‘lmagan barcha shaxsiy ma'lumotlarni o‘chiradi (yoki anonimlashtiradi).  
5.4. Nasiya daftaridagi yozuvlar hisob tarixi saqlanishi uchun do‘kon Platformada mavjud bo‘lgan davrda saqlanadi: Sotuvchi xato yozuvni bekor qilishi mumkin, lekin u tarixda «bekor qilingan» belgisi bilan qoladi. Do‘kon o‘chirilsa, uning nasiya daftari ham o‘chiriladi.  
5.5. Nasiya daftariga kiritilgan mijoz, Platformadan foydalanmasa ham, o‘zi haqidagi ma'lumotni bilish, tuzatish yoki o‘chirishni so‘rab Sotuvchiga yoki 8-bo‘limdagi aloqa kanallari orqali Operatorga murojaat qilishi mumkin. Ma'lumotlarni o‘chirish mijozning Sotuvchi oldidagi qarz majburiyatini bekor qilmaydi.  
5.6. Daftarga ulangan mijoz xabar va eslatmalarni istalgan vaqtda to‘xtatishi mumkin: botda «Mening nasiyalarim» bo‘limida do‘konni ochib, «Daftardan uzilish» tugmasini bosadi, Sotuvchidan uzib qo‘yishni so‘raydi yoki botni bloklaydi. Uzilgandan keyin ham yozuvlar do‘kon daftarida qoladi.

---

## 6. Foydalanuvchining huquqlari

«Shaxsga doir ma'lumotlar to‘g‘risida»gi Qonunga muvofiq Foydalanuvchi quyidagi huquqlarga ega:
- O‘ziga tegishli qanday ma'lumotlar qayta ishlanayotgani haqida axborot olish;
- Noto‘g‘ri yoki eskirgan ma'lumotlarni tuzatishni talab qilish;
- Shaxsga doir ma'lumotlarni qayta ishlashga bergan roziligini qaytarib olish;
- Ma'lumotlarini o‘chirish yoki qayta ishlashni cheklashni so‘rash;
- Huquqlari buzilgan taqdirda vakolatli davlat organlariga murojaat qilish.

---

## 7. Siyosatga o‘zgartirish kiritish

Operator ushbu Maxfiylik siyosatiga qonunchilikdagi o‘zgarishlar yoki yangi funksiyalar qo‘shilishi munosabati bilan o‘zgartirish kiritishi mumkin. Yangilangan tahrir Platformada e'lon qilingan kundan boshlab kuchga kiradi.

---

## 8. Operator bilan bog‘lanish

Shaxsga doir ma'lumotlarni qayta ishlash, tuzatish yoki o‘chirish bo‘yicha barcha murojaatlar uchun:

- **Operator:** `[Yuridik shaxs yoki YaTT to‘liq nomi]`
- **STIR (INN) / JShShIR:** `[STIR yoki JShShIR raqami]`
- **Manzil:** `[O‘zbekiston Respublikasi, viloyat, shahar, ko‘cha, uy]`
- **Telegram qo‘llab-quvvatlash:** `@[ADMIN_USERNAME]`
- **Telefon:** `+998 [XX XXX XX XX]`
- **Elektron pochta:** `[privacy@domain.uz]`
