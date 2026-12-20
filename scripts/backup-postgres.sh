#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
set -a
source .env.production
set +a

mkdir -p backups
timestamp="$(date +%Y%m%d-%H%M%S)"
backup_file="backups/habit-tracker-${timestamp}.dump"

docker compose --env-file .env.production exec -T \
  -e PGPASSWORD="$POSTGRES_PASSWORD" \
  postgres pg_dump --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" \
  --format=custom --no-owner --no-privileges > "$backup_file"

chmod 600 "$backup_file"
echo "备份完成：$backup_file"

retention_days="${BACKUP_RETENTION_DAYS:-30}"
find backups -type f -name 'habit-tracker-*.dump' -mtime +"$retention_days" -delete
