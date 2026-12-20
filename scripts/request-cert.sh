#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
set -a
source .env.production
set +a

: "${DOMAIN:?DOMAIN 未配置}"
: "${CERTBOT_EMAIL:?CERTBOT_EMAIL 未配置}"

docker compose --env-file .env.production --profile tools run --rm certbot \
  certonly --webroot --webroot-path=/var/www/certbot \
  --email "$CERTBOT_EMAIL" --agree-tos --no-eff-email --non-interactive \
  --domain "$DOMAIN" --domain "${WWW_DOMAIN:-www.$DOMAIN}"

echo "证书签发完成。将 .env.production 中的 NGINX_CONFIG 改为 ./docker/nginx/https.conf 后执行："
echo "docker compose --env-file .env.production up -d --force-recreate nginx"
