# Funksiyalar daftari (`funksiyalar.md`)

Yangi g'oyalar shu yerga yoziladi, sinaladi va payti kelganda **bittadan** chiqariladi.
Har bir funksiya faqat bitta bo'limda turadi: holati o'zgarsa, keyingi bo'limga ko'chiriladi.

`💡 G'oya → 🔨 Ishlanmoqda → 🧪 Sinovda → ✅ Tayyor → 🚀 Chiqarilgan`

**Qoidalar**

1. G'oyani bir qatorda yozish kifoya. Batafsil tavsif ish boshlanganda yoziladi.
2. Raqam (F-001, F-002 ...) o'zgarmaydi va qayta ishlatilmaydi.
3. Har bir funksiya alohida git branchda qilinadi (`f-001-qisqa-nom`), `main`ga faqat chiqarish vaqtida qo'shiladi.
4. Bir vaqtda bitta funksiya chiqariladi: muammo chiqsa, sababi darhol ma'lum bo'ladi.
5. Yangi funksiya `backend/app/core/features.py` ro'yxatiga qo'shiladi. Deploydan keyin u faqat adminga
   ko'rinadi, hammaga yoqish yoki o'chirish **Super-Admin paneli → Funksiyalar** bo'limidan qilinadi.

---

## 💡 G'oyalar

| № | Funksiya | Kimga (sotuvchi / xaridor / admin) | Nega kerak | Muhimligi (1–3) | Sana |
|---|---|---|---|---|---|
| F-004 | Tahrirxona: Tilda kabi, lekin kengroq sayt muharriri | sotuvchi | Dasturchisiz o'z sahifasini erkin yig'ish | | 2026-12-22 |
| F-006 | Umumiy bozor: OLX kabi, hamma mahsulot va e'lonlar bir joyda | xaridor, sotuvchi | Xaridor mahsulotni topadi, do'konlarga bepul mijoz keladi | | 2026-12-22 |

### F-004 bo'yicha eslatmalar (kod ko'rib chiqildi)

**Tayyor:** ranglar, logo, muqova, matnlar, FAQ, jonli ko'rish; 7 ta tayyor blokni yoqish-o'chirish
va tartibini o'zgartirish.

**Yetishmaydi:** yangi blok qo'shib bo'lmaydi, har bir blok faqat bitta, sahifa ham bitta. "Saqlash"
bosilsa o'zgarish darhol xaridorlarga chiqadi (qoralama yo'q).

**1-bosqich: blokli muharrir**
- [ ] Bloklar kutubxonasi: matn, rasm, galereya, video, tugma, afzalliklar, mijozlar fikri, xarita, taymer
- [ ] Blok qo'shish, nusxalash, o'chirish, surib joylashtirish; bitta blokni bir necha marta ishlatish
- [ ] Matn va rasmni sahifaning o'zida bosib tahrirlash
- [ ] Qoralama va "Chop etish" tugmasi, orqaga qaytarish
- [ ] Eski do'konlar dizayni o'zgarmasdan yangi muharrirga o'tadi

**2-bosqich: to'liq sayt**
- [ ] Bir nechta sahifa va menyu ("Biz haqimizda", "Yetkazib berish")
- [ ] Soha bo'yicha tayyor shablonlar
- [ ] Ariza formalari (javoblar Telegramga keladi)
- [ ] Versiyalar tarixi

**3-bosqich: Tildadan kengroq**
- [ ] AI: biznes tavsifidan butun sahifani yig'ib berish
- [ ] Erkin joylashtirish, animatsiya, telefon va kompyuter uchun alohida ko'rinish

**Bog'liqlik:** 2-bosqich F-003 (o'z domeni) bilan birga eng foydali bo'ladi.

**Hal qilinadigan savol:** qaysi bloklar bepul, qaysilari PRO.

### F-006 bo'yicha eslatmalar (kod ko'rib chiqildi)

**Tayyor:** ochiq do'konlar katalogi, viloyat, tuman va soha bo'yicha filtr, admin do'konni
katalogdan yashira oladi, ofertada taqiqlangan tovarlar bandi bor.

**Yetishmaydi:** qidiruv faqat do'kon nomi va sohasi bo'yicha, mahsulotni topib bo'lmaydi.
Do'koni yo'q odam hech narsa sota olmaydi.

**1-bosqich: do'konlar mahsulotlari bitta bozorda**
- [ ] Hamma ochiq do'konlar mahsulotlari bo'yicha qidiruv ("napoleon tort")
- [ ] Mahsulot kategoriyalari, narx va hudud filtri, saralash, sahifalab yuklash
- [ ] Mahsulotdan do'konga o'tish va odatdagidek buyurtma berish
- [ ] Faqat katalogga chiqishga rozi (ochiq) do'konlar ko'rinadi

**2-bosqich: oddiy odamlar e'loni**
- [ ] Do'konsiz e'lon: rasm, narx, hudud, yangi yoki ishlatilgan, 30 kundan keyin yopiladi
- [ ] Sotuvchi bilan Telegramda bog'lanish, telefon raqami faqat rozilik bilan ko'rinadi
- [ ] Chop etishdan oldin moderatsiya, shikoyat tugmasi, bloklash, kunlik e'lon chegarasi
- [ ] Sevimlilar va "sotildi" belgisi

**3-bosqich: daromad va ishonch**
- [ ] Pullik: e'lonni tepaga ko'tarish, VIP
- [ ] Sotuvchi reytingi va tasdiqlangan sotuvchi belgisi
- [ ] Yangi mos e'lon chiqsa Telegramga xabar

**Xavflar:** firibgarlik va taqiqlangan tovarlar (2-bosqich moderatsiyasiz chiqarilmaydi); bo'sh bozor
(1-bosqich do'konlar soni yetarli bo'lganda ma'noga ega). 2-bosqich uchun oferta yangilanadi.

**Hal qilinadigan savol:** e'lon berish bepulmi va kuniga nechta.

### F-007, 2-bosqich: umumiy bozorda (F-006 dan keyin)

- [ ] Hamma do'konlarning arzonlashtirilgan mahsulotlari bitta bo'limda, sabab va hudud bo'yicha filtr
- [ ] Xaridorga yaqin atrofdagi yangi chegirmalar haqida xabar

## 🔨 Ishlanmoqda

_Hozircha bo'sh. Pastdagi shablondan nusxa oling._

## 🧪 Sinovda

### F-001: Funksiyalarni yoqib-o'chirish tugmasi
- **Kimga:** admin
- **Nima qiladi:** har bir yangi funksiyani "O'chiq / Faqat admin / Hammaga" holatiga o'tkazadi
- **Branch:** `claude/optimistic-galileo-6uzdec`

**Sinov**
- [x] Backend testlari o'tdi
- [x] Frontend yig'ildi
- [x] Panel brauzerda sinaldi
- [ ] Haqiqiy botda (Telegramda) admin sifatida sinaldi

### F-002: Kirish xavfsizligi (sub-bot orqali soxta kirishni yopish)
- **Kimga:** hammaga
- **Nima qiladi:** sub-bot orqali kirganda Telegram imzosi tekshiriladi; sub-botda faqat xaridor amallari
  ishlaydi, sotuvchi, hamyon va admin bo'limlari faqat asosiy botda ochiladi
- **Branch:** `claude/optimistic-galileo-6uzdec`

**Sinov**
- [x] Backend testlari o'tdi (soxta kirish, sub-bot xaridori, yangi foydalanuvchi)
- [x] Frontend yig'ildi
- [ ] Haqiqiy sub-botda xaridor sifatida buyurtma berildi
- [ ] Asosiy botda sotuvchi va admin sifatida kirildi

### F-005: Nasiya daftari
- **Kimga:** sotuvchi (do'kon egasi va menejer; operator ko'rmaydi), ulangan mijoz o'z qarzini ko'radi
- **1-bosqich (bepul):** mijoz qo'shish, nasiya va qisman to'lov yozish, qoldiq va muddati o'tgan
  qarzlar, tarix, yozuvni bekor qilish, botda bitta xabar bilan yozish ("Akmal aka 50 ming non")
- **2-bosqich (PRO va sinov davri):**
  - bir martalik havola orqali mijoz ulanadi, botda qarzini ko'radi ("Nasiyalarim"), har bir nasiyani
    tasdiqlaydi yoki "noto'g'ri" deydi; e'tiroz va yangi ulanish haqida sotuvchiga xabar boradi
  - har kuni 10:00 da eslatma: mijozga muddatdan bir kun oldin, sotuvchiga muddat o'tgach (bir martadan)
  - yakunlangan buyurtmani nasiyaga o'tkazish, har bir mijozga nasiya chegarasi
  - kechki hisobotda nasiya qatori, Excel fayl (bot suhbatiga keladi)
- **Maxfiylik:** havola faqat bir kishini ulaydi, summa tasdiqlashdan keyin ko'rinadi, sotuvchi mijozni
  uzib qo'ya oladi. Mijoz qarzini faqat o'z do'koni ko'radi, do'konlar o'rtasida ro'yxat yo'q
- **Kaliti:** `debt_ledger` (Super-Admin paneli → Funksiyalar). Mijozga ruxsat do'kon egasiga qarab
  beriladi: "Faqat admin" holatida admin do'konining havolasini olgan mijoz ham ko'radi
- **Branch:** 1-bosqich `main` da, 2-bosqich `claude/wonderful-feynman-eqwz52` (F-003 ustiga qurilgan,
  `main`ga F-003 dan keyin qo'shiladi)

**Sinov**
- [x] Backend testlari o'tdi (hisob-kitob, ruxsatlar, takroriy yuborish, bot, havola, eslatma, Excel)
- [x] PostgreSQL'da migratsiya va bir vaqtdagi amallar tekshirildi (to'lov, chegara, buyurtma, havola)
- [x] Frontend yig'ildi, sahifalar brauzerda telefon o'lchamida sinaldi
- [ ] Haqiqiy botda admin sinadi (o'z do'konida)
- [ ] Haqiqiy botda ikkinchi akkaunt mijoz bo'lib ulandi, tasdiqladi va eslatma oldi
- [ ] Haqiqiy botda Excel fayl keldi
- [ ] "O'chiq" holatida hech kimga ko'rinmasligi haqiqiy botda tekshirildi
- [x] Maxfiylik siyosatiga nasiya daftari haqida band yozildi (1.4, 2, 3 va 5-bo'limlar)
- [ ] **Hammaga yoqishdan oldin:** maxfiylik siyosatidagi `[...]` joylar (operator nomi, STIR, aloqa)
      to'ldiriladi va siyosat foydalanuvchilarga ko'rinadigan joyga chiqariladi

**Tarif qarori (2026-12-23):** 1-bosqich bepul, 2-bosqich PRO va sinov davrida.

### F-003: O'z domeni
- **Kimga:** sotuvchi (faqat do'kon egasi)
- **Nima qiladi:** konstruktorda ("To'lov & Bot") domen kiritiladi, egaligi DNS (TXT va A yozuvi) orqali
  tekshiriladi, SSL o'zi olinadi va yangilanadi; domenda faqat shu do'kon ochiladi, katalog, konstruktor
  va admin sahifalari yo'q. Brauzerdagi soxta "Aziz" ismi va telefon raqami ham olib tashlandi
- **Domendagi sayt:** Google va havola ulashish uchun do'kon nomi, tavsifi va rasmi; to'lov chekini
  Telegramsiz yuklash; buyurtma holatini ko'rsatadigan maxfiy havola (ism, telefon va manzilsiz)
- **Spamdan himoya:** Telegramsiz buyurtma bitta IP dan bitta do'konga 10 daqiqada 10 ta, kuniga 40 ta;
  chek yuklash ham shuncha. Bu cheklov asosiy domendagi Telegramsiz buyurtmalarga ham ishlaydi
- **Tarif:** faqat PRO (sinov davrida ham yo'q). PRO tugasa, domenda "vaqtincha ishlamayapti" xabari chiqadi
- **Kaliti:** `custom_domain` (Super-Admin paneli → Funksiyalar)
- **Branch:** `claude/focused-rubin-rryylt`
- **Serverda:** yangi `domains` konteyneri (`deploy/domains/sync_domains.py`). Asosiy domen Cloudflare
  proksisi ortida bo'lsa, `backend/.env` ga `CUSTOM_DOMAIN_IPS` yozish shart
  (proksi ortida hamma xaridor bir xil IP bo'lib ko'rinadi, unda IP cheklovini qayta ko'rib chiqish kerak)

**Sinov**
- [x] Backend testlari o'tdi (domen, DNS, ruxsatlar, tarif, domen egasi almashishi, SSL navbati)
- [x] PostgreSQL'da migratsiya tekshirildi
- [x] Frontend yig'ildi, domendagi sayt va buyurtma brauzerda nginx orqali sinaldi
- [x] Domendagi xaridor yo'li brauzerda sinaldi (karta, chek rasmi, holat havolasi, PRO tugashi)
- [x] Xato nginx sozlamasi asosiy botni to'xtatmasligi tekshirildi
- [ ] Haqiqiy serverda haqiqiy domen ulandi va Let's Encrypt sertifikati olindi
- [ ] Haqiqiy domen havolasi Telegramda ulashilganda do'kon nomi va rasmi chiqdi
- [ ] "O'chiq" holatida panel hech kimga ko'rinmasligi haqiqiy botda tekshirildi

### F-007: Arzonlashtirish sababi, 1-bosqich
- **Kimga:** sotuvchi, xaridor
- **Nima qiladi:** eski narx kiritilgan mahsulotga sabab yoziladi (muddati yaqin, mavsum oxiri, oxirgi
  donalar, kichik nuqson, qadoq shikastlangan, vitrinada turgan, boshqa). Sabab vitrinada, savatda,
  buyurtmada va chekda ko'rinadi, vitrinada "Arzonlashtirilgan" bo'limi chiqadi
- **Muddatlar (Toshkent vaqti, oxirgi kun ham kiradi):** chegirma tugasa, eski narx o'zi qaytadi;
  yaroqlilik sanasi o'tsa, mahsulot sotuvdan olinadi. Kalit o'chirilsa ham bu ikkisi ishlayveradi
- **Tarif:** hammaga bepul
- **Kaliti:** `discount_reason` (Super-Admin paneli → Funksiyalar)
- **Branch:** `claude/bold-allen-vwjmc2` (F-003 va F-005, 2-bosqich ustiga qurilgan)

**Sinov**
- [x] Backend testlari o'tdi (sabab va sanalar, narx qaytishi, sotuvdan olish, chek, ruxsatlar, bot)
- [x] PostgreSQL'da migratsiya va bir vaqtdagi so'rovlar tekshirildi
- [x] Frontend yig'ildi, sotuvchi va xaridor yo'li brauzerda telefon o'lchamida sinaldi
- [ ] Haqiqiy botda admin o'z do'konida sinadi (kanalga tushgan chek ham)
- [ ] "O'chiq" holatida hech kimga ko'rinmasligi haqiqiy botda tekshirildi

## ✅ Tayyor, chiqarish navbatida

| Navbat | № | Funksiya | Qachon chiqariladi (sana yoki shart) |
|---|---|---|---|

## 🚀 Chiqarilgan

| Sana | № | Funksiya | Natija / foydalanuvchilar fikri |
|---|---|---|---|

## 🗑 Voz kechilgan

| № | Funksiya | Sababi |
|---|---|---|

---

## Shablon

```markdown
### F-000: Funksiya nomi
- **Kimga:**
- **Nima qiladi:**
- **Tarif:** bepul / PRO
- **Branch:** `f-000-qisqa-nom`

**Sinov**
- [ ] Backend testlari o'tdi (`cd backend && pytest`)
- [ ] Frontend yig'ildi (`cd frontend && npm run build`)
- [ ] Telegramda sotuvchi sifatida sinaldi
- [ ] Telegramda xaridor sifatida sinaldi
- [ ] "O'chiq" holatida funksiya hech kimga ko'rinmaydi
- [ ] Eski funksiyalar buzilmadi (buyurtma, to'lov, konstruktor)

**Topilgan kamchiliklar:**
```
