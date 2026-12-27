# AWS Serverga Joylash Rejasi (`aws_deploy_reja.md`)

Ushbu hujjat **Yagona Telegram Super-Bot + Mini App Ekotizimi**ni (`https://github.com/akarimov0501-ai/bot.git`) AWS infratuzilmasiga noldan xavfsiz joylash va ishga tushirish bo‘yicha bosqichma-bosqich qo‘llanmadir.

> **Muhim:** Barcha modullar — **Do‘kon/Kafe Konstruktori (Modul A)**, **Sex ERP (Modul B)**, **Futbol Ligasi (Modul D)** hamda **Core (Bot + Redis + PostgreSQL)** — bitta serverda, bitta Docker Compose to‘plamida ishlaydi.

---

## 1. Server va Region Tanlovi (Byudjet)

- **Tavsiya etilgan regionlar:** `eu-north-1` (Stokgolm — arzonroq) yoki `eu-central-1` (Frankfurt). O‘zbekistondan Telegram API serverlariga eng barqaror ping shu regionlarda bo‘ladi.
- **EC2 va S3 bir xil regionda bo‘lishi shart.**

| Variant | Server | Resurs | Taxminiy oylik xarajat (EC2 + 40 GB SSD + Elastic IP + 10 GB S3) | Qachon tanlanadi |
|---|---|---|---|---|
| **Tejamkor Start (Tavsiya)** | `t4g.medium` (ARM64) | 2 vCPU, 4 GB RAM | **~$32.5 / oy** | Boshlang‘ich bosqich (o‘nlab do‘kon va sexlar) |
| **Standart Start** | `t3.medium` (x86_64) | 2 vCPU, 4 GB RAM | **~$38 / oy** | Standart x86 muhiti kerak bo‘lsa |
| **O‘sish bosqichi** | `t3.large` / `m6i.large` | 2 vCPU, 8 GB RAM | **~$70 – $92 / oy** | 50–300+ faol do‘kon/sex va ko‘p rasm yuklash |
| **Mavjud AI server** | `g4dn.xlarge` | 4 vCPU, 16 GB RAM + T4 | Server mavjud bo‘lsa bot uchun **~$0.25–$2/oy (S3)** | AI servislar bilan bitta serverda yuritilsa |

*Konteyner resurs limitlari (`docker-compose.prod.yml`):* `backend` (768 MB) + `postgres` (512 MB) + `worker` (384 MB) + `redis` (192 MB) + `frontend` (128 MB) + `nginx` (128 MB) ≈ **~2.1 GB RAM**.

---

## 2. 1-bosqich: AWS Infratuzilmasini Tayyorlash

### 2.1. EC2 Instance ochish
1. AWS Console → **EC2 → Launch Instance**:
   - **OS:** Ubuntu Server 24.04 LTS (`arm64` — `t4g.medium` uchun, yoki `amd64` — `t3.medium`/`g4dn.xlarge` uchun).
   - **Storage:** **40 GB `gp3`** SSD.
   - **Key pair:** `.pem` SSH kalitini yuklab oling.
2. **Elastic IP biriktirish:**
   - EC2 → **Network & Security → Elastic IPs → Allocate Elastic IP address** → **Associate Elastic IP** orqali EC2’ga ulang (restart bo‘lganda IP o‘zgarmasligi uchun).
3. **Security Group (Firewall):**
   - `22` (TCP — SSH): **Faqat o‘z IP manzilingiz** (*My IP*).
   - `80` (TCP — HTTP): `0.0.0.0/0` (Let's Encrypt SSL va HTTPS redirect uchun).
   - `443` (TCP — HTTPS): `0.0.0.0/0` (Telegram Webhook va Mini App uchun).
   - `5432` (PostgreSQL), `6379` (Redis), `8000` (Backend) portlarini **tashqariga ochmang**.

### 2.2. Domen (DNS) ulash
Telegram Mini App va Webhook faqat **HTTPS domen** bilan ishlaydi:
- Domen registratoringizda (masalan `Cloudflare`, `Namecheap`, `.uz` paneli) **A-record** yarating:
  - Name: `bot` (yoki `@`) → Value: `<EC2_ELASTIC_IP>`
- Tekshirish (1–5 daqiqadan so‘ng):
  ```bash
  ping -c 2 bot.domeningiz.uz
  ```

### 2.3. AWS S3 Bucket va IAM Role sozlash
1. **S3 Bucket ochish:**
   - S3 → **Create bucket** (masalan, `ecotizim-media-uz`, region: `eu-north-1`).
   - **Block Public Access:** Mini App rasmlarni to‘g‘ridan-to‘g‘ri S3’dan o‘qishi uchun *Block all public access* ni o‘chiring (yoki CloudFront OAC ishlating).
   - **Bucket Policy** (faqat rasmlarni o‘qish uchun, boshqa fayllar yopiq qoladi):
     ```json
     {
       "Version": "2012-10-17",
       "Statement": [
         {
           "Sid": "PublicReadMedia",
           "Effect": "Allow",
           "Principal": "*",
           "Action": "s3:GetObject",
           "Resource": "arn:aws:s3:::ecotizim-media-uz/*.webp"
         }
       ]
     }
     ```
   - **CORS sozlamasi:** `deploy/aws/s3-cors.json` tarkibini bucketning *Permissions → CORS* bo‘limiga joylang.
2. **Zaxira nusxalar uchun alohida YOPIQ bucket:**
   - S3 → **Create bucket** (masalan, `ecotizim-backup-uz`). **Block all public access yoqilgan holida qolsin**, Bucket Policy va CORS qo‘shmang.
   - *Management → Lifecycle rules*: `backups/pg/` prefiksidagi fayllar 30 kundan keyin o‘chsin.
   - Bazani rasmlar bucketiga yuklamang: u hammaga ochiq, nusxada esa mijozlarning telefoni va manzili bor.
3. **IAM Role (Access Key saqlamaslik uchun eng xavfsiz usul):**
   - IAM → **Roles → Create role → AWS service → EC2**.
   - `deploy/aws/s3-iam-policy.json` ichidagi `YOUR_BUCKET_NAME` ni rasmlar bucketi, `YOUR_BACKUP_BUCKET_NAME` ni zaxira bucketi nomiga almashtirib Inline Policy qo‘shing.
   - EC2 Console → Instance → **Actions → Security → Modify IAM role** orqali ushbu rolni biriktiring.

---

## 3. 2-bosqich: Serverni Sozlash va Loyihani Yuklash

EC2 serverga SSH orqali kiring:
```bash
ssh -i kalit.pem ubuntu@<EC2_ELASTIC_IP>
```

### 3.1. Docker, Git va Swap o‘rnatish
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y docker.io docker-compose-plugin git openssl

sudo usermod -aG docker $USER
newgrp docker

# Xotira pik yuklamada yetishi uchun 2 GB swap
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Zaxira nusxani S3 ga yuklash uchun AWS CLI
sudo snap install aws-cli --classic
```

### 3.2. Loyihani GitHub'dan klonlash
```bash
git clone https://github.com/akarimov0501-ai/bot.git
cd bot
```

---

## 4. 3-bosqich: Konfiguratsiya (`backend/.env`)

Production shablonidan nusxa oling:
```bash
cp backend/.env.production.example backend/.env
```

Kerakli maxfiy kalitlarni generatsiya qiling:
```bash
# 1) FERNET_KEY (sub-bot tokenlarini AES-256 bilan shifrlash uchun)
python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

# 2) WEBHOOK_SECRET va POSTGRES_PASSWORD uchun tasodifiy kalit
openssl rand -hex 24
```

`nano backend/.env` orqali quyidagi qiymatlarni albatta to‘ldiring:
- `POSTGRES_PASSWORD` — kuchli DB paroli (`DATABASE_URL` ichiga ham xuddi shu parolni yozing).
- `BOT_TOKEN` — `@BotFather` dan olingan asosiy Super-Bot tokeni.
- `BOT_USERNAME` — bot username’i (`@` belgisiz).
- `WEBHOOK_BASE_URL` — `https://bot.domeningiz.uz` (oxirida `/` bo‘lmasin).
- `WEBHOOK_SECRET` — `openssl rand -hex 24` chiqargan qiymat.
- `FERNET_KEY` — yuqorida olingan Fernet kaliti.
- `ALLOW_DEV_AUTH=false` — **productionda qat'iy `false` bo‘lishi shart!**
- `S3_BUCKET` — bucket nomingiz (masalan `ecotizim-media-uz`).
- `S3_REGION` — `eu-north-1` (yoki o‘z regioningiz).
- `S3_PUBLIC_BASE_URL` — `https://ecotizim-media-uz.s3.eu-north-1.amazonaws.com`.
- `BACKUP_S3_BUCKET` — zaxira nusxalar uchun yopiq bucket (masalan `ecotizim-backup-uz`), `S3_BUCKET` bilan bir xil bo‘lmasin.
- `CORS_ORIGINS` — `["https://bot.domeningiz.uz","https://web.telegram.org"]`.

*(Agar EC2 IAM Role o‘rniga IAM User kaliti ishlatsangiz, `S3_ACCESS_KEY_ID` va `S3_SECRET_ACCESS_KEY` ni ham to‘ldiring).*

---

## 5. 4-bosqich: SSL Sertifikat va Ishga Tushirish

1. **Let's Encrypt HTTPS sertifikatini olish:**
   ```bash
   bash deploy/aws/init-ssl.sh bot.domeningiz.uz sizning@email.uz
   ```
   Bu skript vaqtinchalik sertifikat bilan Nginx’ni ko‘taradi, Certbot orqali haqiqiy TLS sertifikat oladi va Nginx’ni qayta ishga tushiradi.

2. **To‘liq tizimni build va deploy qilish:**
   ```bash
   bash deploy/aws/deploy.sh
   ```
   Bu skript:
   - PostgreSQL 16 va Redis 7 ni ishga tushiradi;
   - `alembic upgrade head` orqali barcha jadvallarni (Core, Shop, ERP, Edu, Liga) yaratadi;
   - `backend`, `worker`, `frontend`, `nginx` konteynerlarini ko‘taradi;
   - `/health/ready` tayyorligini tekshiradi;
   - `python -m app.bot.setup_webhook` orqali Telegramga `/webhook/main` va Menu tugmasini avtomatik ulaydi.

3. **(Ixtiyoriy) Demo ma'lumotlarni bazaga kiritish (`Madina Tortlari`):**
   ```bash
   docker compose --env-file backend/.env -f docker-compose.prod.yml exec backend python -m app.db.seed
   ```

---

## 6. 5-bosqich: Ishga Tushganini Tekshirish

1. **API & SSL tekshiruvi:**
   ```bash
   curl -i https://bot.domeningiz.uz/health/ready
   ```
   Kutilayotgan javob: `{"status":"ready","database":"ok","redis":"ok"}`.
2. **Telegram Webhook tekshiruvi:**
   - Botingizga Telegramda `/start` yozing — menyu tugmalari (Katalog, Konstruktor, Sex ERP, Futbol Ligasi) chiqishi kerak.
3. **Kanal cheklari va Jonli Audit:**
   - Do‘kon yoki Sex uchun yopiq Telegram kanal oching, botni kanalga **Admin** qiling (xabar yuborish va tahrirlash huquqi bilan) va kanal ID’sini (`-100...`) sozlamaga kiriting.

---

## 7. Doimiy Xizmat Ko‘rsatish va Yangilash

### Kodni yangilash (keyingi yaxshilanishlar kiritilganda)
```bash
cd ~/bot
git pull origin main
bash deploy/aws/deploy.sh
```

### Loglarni kuzatish
```bash
docker compose --env-file backend/.env -f docker-compose.prod.yml logs -f --tail=100 backend worker
```

### SSL sertifikatini avtomatik yangilash (Cron)
`crontab -e` orqali har oyning 1-kuni soat 03:00 da yangilash qo‘shing:
```cron
0 3 1 * * cd /home/ubuntu/bot && docker run --rm -v "$(pwd)/deploy/certbot/conf:/etc/letsencrypt" -v "$(pwd)/deploy/certbot/www:/var/www/certbot" certbot/certbot renew --quiet && docker compose --env-file backend/.env -f docker-compose.prod.yml restart nginx
```

### Kunlik PostgreSQL zaxira nusxasi (Backup → yopiq S3 bucket)
`backend/.env` da `BACKUP_S3_BUCKET` va `ADMIN_TELEGRAM_IDS` to‘ldirilgan bo‘lsin. Avval bir marta qo‘lda ishga tushiring:
```bash
bash deploy/aws/backup-db.sh
```
Telegramga ✅ xabari kelsa, `crontab -e` orqali har kuni 04:00 ga qo‘ying:
```cron
0 4 * * * bash /home/ubuntu/bot/deploy/aws/backup-db.sh >> /home/ubuntu/ecotizim-backup.log 2>&1
```
- Xato bo‘lsa, Telegramga ❌ xabari keladi. Umuman xabar kelmasa ham tekshiring: cron yoki server ishlamayotgan bo‘lishi mumkin.
- Oxirgi 7 kunlik nusxalar serverda ham turadi: `~/ecotizim-backups`.
- `FERNET_KEY` nusxaga kirmaydi. Uni alohida xavfsiz joyda saqlang, usiz ulangan sub-botlarning tokenlarini ochib bo‘lmaydi.

**Nusxa ochilishini tekshirish** (asosiy bazaga tegmaydi, oyda bir marta qilib turing):
```bash
COMPOSE="docker compose --env-file backend/.env -f docker-compose.prod.yml"
FILE=$(ls -t ~/ecotizim-backups/ecotizim_*.sql.gz | head -1)
$COMPOSE exec -T postgres createdb -U ecotizim restore_test
gunzip -c "$FILE" | $COMPOSE exec -T postgres psql -q -v ON_ERROR_STOP=1 -U ecotizim restore_test
$COMPOSE exec -T postgres psql -U ecotizim restore_test -c "select count(*) from shops"
$COMPOSE exec -T postgres dropdb -U ecotizim restore_test
```

> **Eski qo‘llanma bo‘yicha sozlangan serverda:** oldingi cron bazani hammaga ochiq rasmlar bucketiga yuklagan.
> 1. `crontab -e` dan eski qatorni olib tashlang.
> 2. Bucket Policy ni 2.3-banddagi yangi ko‘rinishga o‘tkazing (faqat `*.webp`).
> 3. `aws s3 ls s3://ecotizim-media-uz/backups/ --recursive` bilan qolgan nusxalarni ko‘ring, keraklisini yopiq bucketga ko‘chiring va ochiq bucketdan o‘chiring.
