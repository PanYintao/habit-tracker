#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ! -f .env.production ]]; then
  echo "缺少 .env.production，请先从 .env.production.example 创建并修改。" >&2
  exit 1
fi

compose() {
  docker compose --env-file .env.production "$@"
}

compose build api nginx
compose --profile tools run --rm migrate
compose up -d --remove-orphans

echo "等待 API 就绪..."
for attempt in {1..30}; do
  if curl --fail --silent --show-error --max-time 3 \
    http://127.0.0.1/api/health/ready >/dev/null; then
    compose ps
    echo "部署完成。"
    exit 0
  fi

  sleep 2
done

echo "API 未在预期时间内就绪，请检查：docker compose --env-file .env.production logs api" >&2
exit 1
