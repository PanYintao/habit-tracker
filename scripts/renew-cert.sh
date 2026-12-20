#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

docker compose --env-file .env.production --profile tools run --rm certbot \
  renew --webroot --webroot-path=/var/www/certbot

docker compose --env-file .env.production exec nginx nginx -s reload
