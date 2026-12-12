#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f ".env.production" ]; then
  echo "Error: .env.production not found. Copy .env.production.example to .env.production and fill in all values." >&2
  exit 1
fi

mkdir -p backups

echo "==> Building production image..."
docker compose -f docker-compose.prod.yml build

echo "==> Starting Postgres and waiting for healthy status..."
docker compose -f docker-compose.prod.yml up -d --wait db

echo "==> Running Prisma migrations..."
docker compose -f docker-compose.prod.yml run --rm --no-deps app ./node_modules/.bin/prisma migrate deploy

echo "==> Seeding initial plans and Super Admin..."
docker compose -f docker-compose.prod.yml run --rm --no-deps app ./node_modules/.bin/prisma db seed

echo "==> Setting up pg-boss queues and recurring jobs..."
docker compose -f docker-compose.prod.yml run --rm --no-deps app ./node_modules/.bin/tsx scripts/setup-jobs.ts

echo "First-time setup complete. Run ./scripts/deploy.sh (or docker compose -f docker-compose.prod.yml up -d) to start all services."
