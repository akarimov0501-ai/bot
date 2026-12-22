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
| F-003 | O'z domenini ulasa, do'kon alohida saytga aylanadi | sotuvchi | O'z brendi bilan sotish, Telegramsiz xaridorlar | | 2026-12-22 |
| F-004 | Tahrirxona: Tilda kabi, lekin kengroq sayt muharriri | sotuvchi | Dasturchisiz o'z sahifasini erkin yig'ish | | 2026-12-22 |

### F-003 bo'yicha eslatmalar (kod ko'rib chiqildi)

**Tayyor:** vitrina brauzerda ochiladi, buyurtmani Telegramsiz ham (ism va telefon bilan) berish mumkin,
buyurtma sotuvchining kanaliga tushadi.

**Qilish kerak:**
- [ ] Konstruktorda domen kiritish va u sotuvchiniki ekanini DNS orqali tekshirish
- [ ] Har bir domenga avtomatik SSL (hozir server faqat bitta domen sertifikati bilan ishlaydi)
- [ ] Domen ochilganda faqat shu do'kon ko'rinadi: umumiy katalog, konstruktor va admin sahifalarisiz
- [ ] Sayt nomi, tavsifi va rasmi do'konniki bo'ladi (Google va havola ulashish uchun)
- [ ] Chek rasmini Telegramsiz yuklash (hozir faqat Telegram orqali kirganlarga ishlaydi)
- [ ] Brauzerda soxta "Aziz" ismi va +998 90 123-45-67 raqami chiqishini tuzatish
- [ ] Telegramsiz xaridorga buyurtma holatini ko'rsatadigan havola
- [ ] Spam buyurtmalardan himoya (IP bo'yicha cheklov)

**Hal qilinadigan savol:** qaysi tarifda beriladi (taklif: faqat PRO).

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
