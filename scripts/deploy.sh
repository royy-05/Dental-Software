#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f ".env.production" ]; then
  echo "Error: .env.production not found. Copy .env.production.example to .env.production and fill in all values." >&2
  exit 1
fi

mkdir -p backups

echo "==> Pulling latest changes..."
git pull --ff-only

echo "==> Building production image..."
docker compose -f docker-compose.prod.yml build

echo "==> Ensuring Postgres is running and healthy..."
docker compose -f docker-compose.prod.yml up -d --wait db

echo "==> Applying database migrations..."
docker compose -f docker-compose.prod.yml run --rm --no-deps app ./node_modules/.bin/prisma migrate deploy

echo "==> Ensuring pg-boss queues and schedules..."
docker compose -f docker-compose.prod.yml run --rm --no-deps app ./node_modules/.bin/tsx scripts/setup-jobs.ts

echo "==> Starting production services..."
docker compose -f docker-compose.prod.yml up -d --remove-orphans

echo "Deployment complete."
