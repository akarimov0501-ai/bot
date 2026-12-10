#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 2 ]; then
  echo "Foydalanish: $0 <DOMAIN> <EMAIL>"
  echo "Misol: $0 bot.example.uz admin@example.uz"
  exit 1
fi

DOMAIN="$1"
EMAIL="$2"

mkdir -p deploy/certbot/conf/live/app deploy/certbot/www

# 1. Nginx start olishi uchun vaqtinchalik self-signed sertifikat yaratamiz
if [ ! -f deploy/certbot/conf/live/app/fullchain.pem ]; then
  openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
    -keyout deploy/certbot/conf/live/app/privkey.pem \
    -out deploy/certbot/conf/live/app/fullchain.pem \
    -subj "/CN=${DOMAIN}"
fi

COMPOSE="docker compose --env-file backend/.env -f docker-compose.prod.yml"

$COMPOSE up -d nginx

# 2. Vaqtinchalik sertifikatni o'chirib Let's Encrypt dan haqiqiy SSL olamiz
rm -rf deploy/certbot/conf/live/app

docker run --rm \
  -v "$(pwd)/deploy/certbot/conf:/etc/letsencrypt" \
  -v "$(pwd)/deploy/certbot/www:/var/www/certbot" \
  certbot/certbot certonly --webroot \
  -w /var/www/certbot \
  --cert-name app \
  -d "${DOMAIN}" \
  --email "${EMAIL}" \
  --agree-tos \
  --no-eff-email \
  --non-interactive

$COMPOSE restart nginx
echo "✅ SSL tayyor: https://${DOMAIN}"
