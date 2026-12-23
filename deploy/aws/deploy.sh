#!/usr/bin/env bash
set -euo pipefail

echo "🚀 Ecotizim AWS Production Deploy boshlanmoqda..."

if [ ! -f backend/.env ]; then
  echo "❌ backend/.env topilmadi! Avval backend/.env.production.example asosida yarating."
  exit 1
fi

COMPOSE="docker compose --env-file backend/.env -f docker-compose.prod.yml"

# Docker Compose orqali build va ishga tushirish (g4dn.xlarge limitlari bilan)
$COMPOSE build --pull
$COMPOSE up -d postgres redis
$COMPOSE up -d backend worker frontend nginx domains

echo "⏳ Readiness tekshirilmoqda..."
for i in $(seq 1 20); do
  if $COMPOSE exec -T backend python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/ready')" >/dev/null 2>&1; then
    echo "✅ Backend va PostgreSQL/Redis tayyor!"
    break
  fi
  sleep 2
done

echo "🔁 Nginx konfiguratsiyasi tekshirilib qayta yuklanmoqda (yangi konteyner IP'lari uchun)..."
$COMPOSE exec -T nginx nginx -t
$COMPOSE exec -T nginx nginx -s reload || $COMPOSE restart nginx

echo "🤖 Asosiy Telegram bot webhook o'rnatilmoqda..."
$COMPOSE exec -T backend python -m app.bot.setup_webhook
$COMPOSE exec -T backend python -m app.bot.refresh_custom_webhooks || echo "⚠️ Shaxsiy botlar webhook'i yangilanmadi (deploy davom etadi)"

echo "✅ Deploy muvaffaqiyatli yakunlandi!"
