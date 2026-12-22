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
