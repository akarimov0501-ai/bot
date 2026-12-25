#!/usr/bin/env bash
set -euo pipefail

# Kunlik PostgreSQL backup -> yopiq S3 bucket + Telegram Admin hisoboti
# Sozlamalar deploy.sh kabi backend/.env dan olinadi (BACKUP_S3_BUCKET, BOT_TOKEN, ADMIN_TELEGRAM_IDS).
# Cron misoli (har kuni 04:00):
# 0 4 * * * bash /home/ubuntu/bot/deploy/aws/backup-db.sh >> /home/ubuntu/ecotizim-backup.log 2>&1

# Cron'da PATH qisqa bo'ladi, aws esa odatda shu papkalarda turadi
export PATH="${PATH}:/usr/local/bin:/snap/bin"
# Nusxada mijozlar ma'lumoti bor: fayllarni faqat egasi o'qiy oladi
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
ENV_FILE="${PROJECT_DIR}/backend/.env"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "❌ ${ENV_FILE} topilmadi, backup olinmadi" >&2
  exit 1
fi

# .env `source` qilinmaydi: undagi bo'shliqli qiymatlar (APP_NAME=...) bash uchun buyruq bo'lib qoladi
env_value() {
  local value
  value="$(sed -n "s/^$1=//p" "${ENV_FILE}" | tail -n 1 | tr -d '\r')"
  case "${value}" in
    \"*\") value="${value#\"}"; value="${value%\"}" ;;
    \'*\') value="${value#\'}"; value="${value%\'}" ;;
    *) value="$(sed -E 's/[[:space:]]+#.*$//; s/[[:space:]]+$//' <<< "${value}")" ;;
  esac
  printf '%s' "${value}"
}

BOT_TOKEN="$(env_value BOT_TOKEN)"
ADMIN_TELEGRAM_IDS="$(env_value ADMIN_TELEGRAM_IDS)"
POSTGRES_USER="$(env_value POSTGRES_USER)"
POSTGRES_DB="$(env_value POSTGRES_DB)"
MEDIA_BUCKET="$(env_value S3_BUCKET)"
BACKUP_BUCKET="$(env_value BACKUP_S3_BUCKET)"
BACKUP_REGION="$(env_value BACKUP_S3_REGION)"
BACKUP_REGION="${BACKUP_REGION:-$(env_value S3_REGION)}"
S3_KEY_ID="$(env_value S3_ACCESS_KEY_ID)"
S3_SECRET="$(env_value S3_SECRET_ACCESS_KEY)"

TIMESTAMP="$(date -u +%Y-%m-%d_%H-%M-%S)"
BACKUP_DIR="${BACKUP_DIR:-${HOME}/ecotizim-backups}"
FILENAME="ecotizim_${TIMESTAMP}.sql.gz"
LOCAL_PATH="${BACKUP_DIR}/${FILENAME}"
PARTIAL_PATH="${LOCAL_PATH}.partial"
S3_PREFIX="backups/pg"
STEP="tayyorgarlik"

send_telegram() {
  local text="$1" chat_id
  local -a admins
  if [[ -z "${BOT_TOKEN}" || -z "${ADMIN_TELEGRAM_IDS}" ]]; then
    echo "⚠️ BOT_TOKEN yoki ADMIN_TELEGRAM_IDS bo'sh, Telegram hisoboti yuborilmadi" >&2
    return 0
  fi
  IFS=',' read -ra admins <<< "${ADMIN_TELEGRAM_IDS}"
  for chat_id in "${admins[@]}"; do
    chat_id="${chat_id//[[:space:]]/}"
    [[ -z "${chat_id}" ]] && continue
    curl -fsS --max-time 20 -X POST "https://api.telegram.org/bot${BOT_TOKEN}/sendMessage" \
      -d "chat_id=${chat_id}" \
      -d "parse_mode=HTML" \
      --data-urlencode "text=${text}" >/dev/null \
      || echo "⚠️ ${chat_id} ga Telegram hisoboti yetib bormadi" >&2
  done
}

fail() {
  trap - ERR
  rm -f "${PARTIAL_PATH}"
  echo "❌ ${TIMESTAMP} backup xatosi: $1" >&2
  send_telegram "❌ <b>PostgreSQL Backup XATOLIK!</b>
Bosqich: $1
Vaqt (UTC): ${TIMESTAMP}"
  exit 1
}
trap 'fail "${STEP}"' ERR

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

STEP="bazadan nusxa olish (pg_dump)"
docker compose --env-file "${ENV_FILE}" -f "${PROJECT_DIR}/docker-compose.prod.yml" exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-ecotizim}" "${POSTGRES_DB:-ecotizim}" < /dev/null | gzip > "${PARTIAL_PATH}"

STEP="nusxa to'liqligini tekshirish"
gzip -dc "${PARTIAL_PATH}" | tail -n 10 | grep "PostgreSQL database dump complete" > /dev/null
mv "${PARTIAL_PATH}" "${LOCAL_PATH}"

FILESIZE="$(du -h "${LOCAL_PATH}" | cut -f1)"

# 7 kundan eski lokal nusxalarni tozalash (yangisi muvaffaqiyatli olingandan keyin)
find "${BACKUP_DIR}" -type f -name "ecotizim_*.sql.gz" -mtime +7 -delete || true

if [[ -z "${BACKUP_BUCKET}" ]]; then
  echo "⚠️ BACKUP_S3_BUCKET bo'sh, nusxa faqat serverda: ${LOCAL_PATH} (${FILESIZE})" >&2
  send_telegram "⚠️ <b>PostgreSQL Backup faqat serverning o'zida</b>
BACKUP_S3_BUCKET sozlanmagan: server ishdan chiqsa, nusxa ham yo'qoladi.
📦 Fayl: <code>${LOCAL_PATH}</code>
📏 Hajm: <b>${FILESIZE}</b>"
  exit 0
fi

# Rasmlar bucketi hammaga ochiq, bazani u yerga yuklab bo'lmaydi
if [[ "${BACKUP_BUCKET}" == "${MEDIA_BUCKET}" ]]; then
  fail "S3 ga yuklanmadi: BACKUP_S3_BUCKET rasmlar bucketi (S3_BUCKET) bilan bir xil. Alohida yopiq bucket oching. Nusxa serverda qoldi"
fi

STEP="S3 ga yuklash (nusxa serverda qoldi)"
if [[ -n "${S3_KEY_ID}" && -n "${S3_SECRET}" ]]; then
  export AWS_ACCESS_KEY_ID="${S3_KEY_ID}" AWS_SECRET_ACCESS_KEY="${S3_SECRET}"
fi
DEST="s3://${BACKUP_BUCKET}/${S3_PREFIX}/${FILENAME}"
aws s3 cp "${LOCAL_PATH}" "${DEST}" --region "${BACKUP_REGION:-eu-north-1}" --only-show-errors

echo "✅ ${TIMESTAMP} backup tayyor: ${DEST} (${FILESIZE})"
send_telegram "✅ <b>Kunlik PostgreSQL Backup muvaffaqiyatli!</b>
📦 Fayl: <code>${FILENAME}</code>
📏 Hajm: <b>${FILESIZE}</b>
☁️ Manzil: <code>${DEST}</code>"
