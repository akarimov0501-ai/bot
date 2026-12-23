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
| F-007 | Arzonlashtirilgan mahsulotlar, sababi yozilgan holda | sotuvchi, xaridor | Qolib ketgan mol sotiladi, xaridor nega arzonligini biladi va ishonadi | | 2026-12-22 |

### F-004 bo'yicha eslatmalar (kod ko'rib chiqildi)

**Holat:** 1-bosqich va 2-bosqichning sahifalar qismi 🧪 Sinovda bo'limida, qolgani g'oya holatida.

**1-bosqich: blokli muharrir**
- [x] Bloklar kutubxonasi: matn, rasm, galereya, video, tugma, afzalliklar, mijozlar fikri, xarita, taymer
- [x] Blok qo'shish, nusxalash, o'chirish, surib joylashtirish; bitta blokni bir necha marta ishlatish
- [x] Matn sahifaning o'zida yoziladi; rasm bosilsa, sozlamasi ochiladi
- [x] Qoralama va "Chop etish" tugmasi, orqaga qaytarish
- [x] Eski do'konlar dizayni o'zgarmasdan yangi muharrirga o'tadi

**2-bosqich: to'liq sayt**
- [x] Bir nechta sahifa va menyu ("Biz haqimizda", "Yetkazib berish"): 8 tagacha sahifa, jami 60 ta blok
- [ ] Bitta sahifaga Telegram ichida ochiladigan havola (hozir `startapp=shop_...` faqat bosh sahifani ochadi)
- [ ] Blokni boshqa sahifaga ko'chirish
- [x] Soha bo'yicha tayyor shablonlar (bitta sahifa uchun, 8 ta soha)
- [ ] Ariza formalari (javoblar Telegramga keladi)
- [ ] Versiyalar tarixi

**3-bosqich: Tildadan kengroq**
- [ ] AI: biznes tavsifidan butun sahifani yig'ib berish
- [ ] Erkin joylashtirish, animatsiya, telefon va kompyuter uchun alohida ko'rinish

**Bog'liqlik:** 2-bosqich F-003 (o'z domeni) bilan birga eng foydali bo'ladi.

**Hal qilinadigan savol:** qaysi bloklar bepul, qaysilari PRO. Hozir cheklov yo'q: hammaga yoqishdan oldin
hal qilinsin.

### F-006 bo'yicha eslatmalar (kod ko'rib chiqildi)

**Tayyor:** ochiq do'konlar katalogi, viloyat, tuman va soha bo'yicha filtr, admin do'konni
katalogdan yashira oladi, ofertada taqiqlangan tovarlar bandi bor.

**Holat:** 1-bosqich 🧪 Sinovda bo'limida, 2 va 3-bosqich g'oya holatida.
**Yetishmaydi:** do'koni yo'q odam hech narsa sota olmaydi. Qidiruv kirill va lotin yozuvini bog'lamaydi
("торт" deb yozilsa, "tort" topilmaydi).

**1-bosqich: do'konlar mahsulotlari bitta bozorda**
- [x] Hamma ochiq do'konlar mahsulotlari bo'yicha qidiruv ("napoleon tort")
- [x] Kategoriya, narx va hudud filtri, saralash, sahifalab yuklash. Kategoriya hozircha do'kon sohasidan
      olinadi: aralash mol sotadigan do'konlar ko'paysa, mahsulotning o'ziga kategoriya qo'shiladi
- [x] Mahsulotdan do'konga o'tish va odatdagidek buyurtma berish
- [x] Faqat katalogga chiqishga rozi (ochiq) do'konlar ko'rinadi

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

### F-007 bo'yicha eslatmalar (kod ko'rib chiqildi)

**Tayyor:** mahsulotda eski narx va yangi narx bor, vitrinada chegirma foizi ko'rinadi.
**Holat:** ikkala bosqich ham 🧪 Sinovda bo'limida.

**1-bosqich: do'kon ichida**
- [x] Sababni tanlash: muddati yaqin, mavsum oxiri, oxirgi donalar, kichik nuqson, qadoq shikastlangan,
      vitrinada turgan, boshqa (o'zi yozadi)
- [x] Sabab mahsulot kartasida va ichida ko'rinadi; nuqson bo'lsa, izoh majburiy
- [x] "Muddati yaqin" tanlansa, yaroqlilik sanasi majburiy; sana o'tsa, mahsulot sotuvdan o'zi olinadi
- [x] Chegirma tugash sanasi: vaqti kelganda eski narx o'zi qaytadi
- [x] Vitrinada "Arzonlashtirilgan" bo'limi
- [x] Sabab buyurtma va chekka ham yoziladi (keyin bahs chiqmasligi uchun)

**2-bosqich: umumiy bozorda (F-006 dan keyin)**
- [x] Hamma do'konlarning arzonlashtirilgan mahsulotlari bitta bo'limda, sabab va hudud bo'yicha filtr
- [x] Xaridorga yaqin atrofdagi yangi chegirmalar haqida xabar

**Hal qilinadigan savol:** tarif (taklif: hammaga bepul). Hozir kodda tarif cheklovi yo'q.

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

### F-005: Nasiya daftari, 1-bosqich
- **Kimga:** sotuvchi (do'kon egasi va menejer; operator ko'rmaydi)
- **Nima qiladi:** mijoz qo'shish, nasiya va qisman to'lov yozish, qoldiq va muddati o'tgan qarzlar,
  tarix, yozuvni bekor qilish, botda bitta xabar bilan yozish ("Akmal aka 50 ming non")
- **Tarif:** bepul
- **Kaliti:** `debt_ledger` (Super-Admin paneli → Funksiyalar)
- **Branch:** `claude/optimistic-galileo-6uzdec`

**Sinov**
- [x] Backend testlari o'tdi (hisob-kitob, ruxsatlar, takroriy yuborish, bot)
- [x] PostgreSQL'da migratsiya va bir vaqtdagi to'lovlar tekshirildi
- [x] Frontend yig'ildi, sahifa brauzerda telefon o'lchamida sinaldi
- [ ] Haqiqiy botda admin sinadi (o'z do'konida)
- [ ] "O'chiq" holatida hech kimga ko'rinmasligi haqiqiy botda tekshirildi
- [x] Maxfiylik siyosatiga nasiya daftari haqida band yozildi (1.4, 2, 3 va 5-bo'limlar)
- [ ] **Hammaga yoqishdan oldin:** maxfiylik siyosatidagi `[...]` joylar (operator nomi, STIR, aloqa)
      to'ldiriladi va siyosat foydalanuvchilarga ko'rinadigan joyga chiqariladi

### F-005: Nasiya daftari, 2-bosqich (eslatmalar)
- **Kimga:** sotuvchi va uning nasiya mijozi
- **Nima qiladi:**
  - sotuvchi mijozga bir martalik havola yuboradi; mijoz ulangach, botda o'z qarzini ko'radi
    (`/nasiya` yoki Xaridor → Mening nasiyalarim), har bir yozuvga "To'g'ri" yoki "Xato" deydi
  - "Xato" desa, do'kon egasiga xabar boradi; tasdiqlangan yozuvni keyin qaytarib bo'lmaydi
  - har kuni 10:00 da: muddat bugun yoki ertaga bo'lsa mijozga, o'tgan bo'lsa do'kon egasiga eslatma
  - yakunlangan buyurtmani Buyurtmalar sahifasidan nasiyaga o'tkazish
  - har bir mijozga nasiya chegarasi: oshsa, yozuv saqlanmaydi
  - kechki hisobotda nasiya qatori; Excel fayl bot bilan chatga yuboriladi
- **Tarif:** PRO va sinov davri (1-bosqich bepul). PRO tugasa: xabarlar, chegara, yangi havola, buyurtmadan
  o'tkazish va Excel to'xtaydi; daftar va yozuvlar qoladi, ulangan mijoz qarzini ko'raveradi va o'zi uzila oladi
- **Kaliti:** `debt_reminders`, `debt_ledger` ham yoqilgan bo'lishi kerak
- **Branch:** `claude/festive-babbage-qvjtlg`

**Chegaralar:** Telegram xabari faqat havola orqali ulangan mijozga boradi. Mijoz qarzini faqat o'z do'koni
ko'radi, do'konlar o'rtasida "qarzdorlar ro'yxati" qilinmaydi (shaxsiy ma'lumot).

**Sinov**
- [x] Backend testlari o'tdi (ulanish, tasdiqlash, eslatmalar, chegara, buyurtma, Excel, ruxsatlar)
- [x] PostgreSQL'da migratsiya va bir vaqtdagi so'rovlar tekshirildi
- [x] Frontend yig'ildi, sahifalar brauzerda telefon o'lchamida sinaldi
- [x] Tarif cheklovi tekshirildi: PRO tugaganda va qayta yoqilganda (testlar va brauzer)
- [ ] Haqiqiy botda: havola, tasdiqlash, eslatma va Excel fayl (sinov mijozi uchun ikkinchi Telegram hisobi kerak)
- [ ] "O'chiq" holatida hech kimga ko'rinmasligi haqiqiy botda tekshirildi
- [x] Maxfiylik siyosatidagi nasiya bandi qarz eslatmalari va mijozning uzilishini ham qamraydi

### F-007: Arzonlashtirilgan mahsulotlar, 1-bosqich (do'kon ichida)
- **Kimga:** sotuvchi va xaridor
- **Nima qiladi:**
  - Konstruktor → Mahsulotlar: eski narx kiritilganda sabab, izoh va sana so'raladi
  - sabab vitrinada, savatda, buyurtmada, kanaldagi chekda va bot menyusida ko'rinadi
  - sababi yozilganlar vitrinaning "Arzonlashtirilgan" bo'limida alohida chiqadi
  - chegirmaning oxirgi kunidan keyin eski narx qaytadi; yaroqlilik muddati o'tgan mahsulot sotuvdan olinadi
  - xaridor formani to'ldirayotganda narx oshsa, buyurtma yangi narx bilan jimgina ketmaydi, avval ogohlantiriladi
- **Tarif:** hal qilinmagan (taklif: hammaga bepul)
- **Kaliti:** `product_deals`. "Faqat admin" holatida admin do'konining xaridorlari ham sababni ko'radi
- **Branch:** `claude/festive-babbage-qvjtlg`

**Sinov**
- [x] Backend testlari o'tdi (qoidalar, muddatlar, buyurtma, chek, bot, "o'chiq" holat)
- [x] PostgreSQL'da migratsiya tekshirildi
- [x] Frontend yig'ildi, sahifalar brauzerda telefon o'lchamida sinaldi
- [ ] Haqiqiy botda: chegirmali mahsulot qo'shish, buyurtma berish va kanaldagi chekni ko'rish
- [ ] "O'chiq" holatida hech kimga ko'rinmasligi haqiqiy botda tekshirildi

### F-006: Umumiy bozor, 1-bosqich (do'konlar mahsulotlari)
- **Kimga:** xaridor va sotuvchi
- **Nima qiladi:**
  - yangi "Bozor" sahifasi: hamma ochiq do'konlar mahsulotlari bitta ro'yxatda
  - qidiruv mahsulot nomi, tavsifi, bo'limi va do'kon nomi bo'yicha; `go'sht` va `gosht` bir xil topiladi
  - filtr: kategoriya, viloyat, tuman, narx; saralash: yangi, arzon, qimmat
  - mahsulot bosilsa, do'konida o'sha mahsulot oynasi ochiladi va odatdagidek buyurtma beriladi
  - botda Xaridor bo'limida "Bozor" tugmasi
- **Kim ko'rinadi:** katalogga chiqishga rozi, to'lovi joyida bo'lgan do'konlarning sotuvdagi mahsulotlari
- **Tarif:** bepul
- **Kaliti:** `marketplace`
- **Branch:** `claude/festive-babbage-qvjtlg`

**Sinov**
- [x] Backend testlari o'tdi (qidiruv, filtr, sahifalash, yopiq va to'lanmagan do'konlar, chegirma, holatlar)
- [x] PostgreSQL'da 1000 do'kon va 50 000 mahsulot bilan sinaldi: qidiruv 0,4 soniyadan kam
- [x] Frontend yig'ildi, sahifa brauzerda telefon va kompyuter o'lchamida sinaldi
- [ ] Haqiqiy botda: bozordan mahsulot topib buyurtma berish
- [ ] "O'chiq" holatida hech kimga ko'rinmasligi haqiqiy botda tekshirildi
- [ ] **Hammaga yoqishdan oldin:** ochiq do'konlar va mahsulotlar soni yetarlimi (bo'sh bozor xavfi)

### F-007: Arzonlashtirilgan mahsulotlar, 2-bosqich (umumiy bozorda)
- **Kimga:** xaridor
- **Nima qiladi:**
  - Bozorda "Arzonlashtirilgan" bo'limi: sababi yozilgan chegirmalar, sabab bo'yicha filtr (hudud, narx va
    kategoriya filtrlari ham ishlaydi)
  - xaridor viloyat yoki tumanini tanlab, yangi chegirmalar haqida xabarga yoziladi; o'zgartirish va o'chirish shu yerda,
    o'chirish botdagi xabar ostida ham bor
  - har kuni 11:00 da bitta xabar, yangi chegirma bo'lmasa xabar kelmaydi; ko'pi bilan 8 ta mahsulot,
    bitta do'kondan 3 tadan oshmaydi, eng katta chegirma tepada
- **Chegaralar:** yozilishdan oldingi chegirmalar xabar qilinmaydi. Sababni o'chirib qayta yozish 7 kun ichida
  yangi chegirma hisoblanmaydi. Sub-botdan yozilib bo'lmaydi, chunki xabarni asosiy bot yuboradi
- **Tarif:** hal qilinmagan (taklif: hammaga bepul)
- **Kaliti:** `market_deals`; `marketplace` va `product_deals` ham yoqilgan bo'lishi kerak
- **Branch:** `claude/festive-babbage-qvjtlg`

**Sinov**
- [x] Backend testlari o'tdi (bo'lim, filtr, yozilish, kunlik xabar, takrorlanmaslik, holatlar)
- [x] PostgreSQL'da migratsiya va vazifaning parallel ishga tushishi tekshirildi: xabar bitta ketadi
- [x] Frontend yig'ildi, sahifa brauzerda telefon o'lchamida sinaldi
- [ ] Haqiqiy botda: yozilish, 11:00 dagi xabar, undagi havola va to'xtatish tugmasi
- [ ] "O'chiq" holatida hech kimga ko'rinmasligi haqiqiy botda tekshirildi
- [ ] **Hammaga yoqishdan oldin:** maxfiylik siyosatining 2-bo'limiga (maqsadlar) xaridor roziligi bilan
      chegirmalar haqida xabar yuborish qo'shiladi

### F-004: Tahrirxona, 1-bosqich (blokli muharrir) va sahifalar
- **Kimga:** sotuvchi
- **Nima qiladi:** do'kon sahifasi o'z ko'rinishida ochiladi: matn ustiga bosib yoziladi, bloklar qo'shiladi,
  suriladi, nusxalanadi va o'chiriladi. O'zgarishlar qoralamada turadi, xaridorga "Chop etish"dan keyin chiqadi
- **Sahifalar:** "Sahifalar" bo'limida yangi sahifa ochiladi (tayyor yoki o'z nomi bilan), menyudagi joyi suriladi.
  Manzili `/shop/<do'kon>/<sahifa>`, nomi o'zgarsa ham manzil o'zgarmaydi. To'ldirilmagan sahifa menyuda chiqmaydi
- **Qayerda:** Konstruktor → "Tahrirxona" kartasi (`/editor/:slug`), faqat do'kon egasiga
- **Kalit:** `page_editor`. Vitrina uslublari, soha shablonlari va blok qo'shish ham shu kalit ortida
- **Branch:** `claude/clever-edison-mbyay6` (uslub, blok va shablonlar `claude/tender-johnson-7bix1p`dan qo'shilgan)

**Sinov**
- [x] Backend testlari o'tdi, migratsiya (`0013`) PostgreSQL'da oldinga va orqaga sinaldi
- [x] Frontend yig'ildi, brauzer testlari yozildi (`frontend/e2e/page-editor.spec.ts`, `shop-pages.spec.ts`)
- [x] Telefon va kompyuter o'lchamida brauzerda sinaldi
- [ ] Haqiqiy botda (Telegramda) telefonda sinaldi: matn yozish, klaviatura ochilganda ko'rinish, surish
- [ ] Yandex xarita va YouTube video haqiqiy do'konda ochildi
- [ ] Rasm yuklash haqiqiy serverda sinaldi
- [ ] Telegramda sahifalar orasida yurish va telefonning "orqaga" tugmasi sinaldi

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
