#!/usr/bin/env bash
set -euo pipefail

# Kunlik PostgreSQL backup -> AWS S3 + Telegram Admin hisoboti
# Cron misoli (har kuni 03:00):
# 0 3 * * * /opt/ecotizim/deploy/aws/backup-db.sh >> /var/log/ecotizim-backup.log 2>&1

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
ENV_FILE="${PROJECT_DIR}/.env.prod"

if [[ -f "${ENV_FILE}" ]]; then
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
fi

TIMESTAMP="$(date -u +%Y-%m-%d_%H-%M-%S)"
BACKUP_DIR="/tmp/ecotizim-backups"
FILENAME="ecotizim_${TIMESTAMP}.sql.gz"
LOCAL_PATH="${BACKUP_DIR}/${FILENAME}"
S3_PREFIX="backups/pg"

mkdir -p "${BACKUP_DIR}"

send_telegram() {
  local text="$1"
  if [[ -z "${BOT_TOKEN:-}" || -z "${ADMIN_TELEGRAM_IDS:-}" ]]; then
    return 0
  fi
  IFS=',' read -ra ADMINS <<< "${ADMIN_TELEGRAM_IDS}"
  for chat_id in "${ADMINS[@]}"; do
    chat_id="$(echo "${chat_id}" | xargs)"
    [[ -z "${chat_id}" ]] && continue
    curl -sS -X POST "https://api.telegram.org/bot${BOT_TOKEN}/sendMessage" \
      -d "chat_id=${chat_id}" \
      -d "parse_mode=HTML" \
      --data-urlencode "text=${text}" >/dev/null || true
  done
}

on_error() {
  local line="$1"
  send_telegram "❌ <b>PostgreSQL Backup XATOLIK!</b>%0AQator: ${line}%0AVaqt (UTC): ${TIMESTAMP}"
  exit 1
}
trap 'on_error $LINENO' ERR

docker compose -f "${PROJECT_DIR}/docker-compose.prod.yml" exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-ecotizim}" "${POSTGRES_DB:-ecotizim}" | gzip > "${LOCAL_PATH}"

FILESIZE="$(du -h "${LOCAL_PATH}" | cut -f1)"

if [[ -n "${S3_BUCKET:-}" ]]; then
  aws s3 cp "${LOCAL_PATH}" "s3://${S3_BUCKET}/${S3_PREFIX}/${FILENAME}" --only-show-errors
  DEST="s3://${S3_BUCKET}/${S3_PREFIX}/${FILENAME}"
else
  DEST="${LOCAL_PATH}"
fi

# 7 kundan eski lokal backuplarni tozalash
find "${BACKUP_DIR}" -type f -name "*.sql.gz" -mtime +7 -delete || true

send_telegram "✅ <b>Kunlik PostgreSQL Backup muvaffaqiyatli!</b>
📦 Fayl: <code>${FILENAME}</code>
📏 Hajm: <b>${FILESIZE}</b>
☁️ Manzil: <code>${DEST}</code>"
