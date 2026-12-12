#!/bin/sh
set -eu

STAMP="$(date -u +%Y%m%d-%H%M%S)"
TMP_FILE="/backups/.kivi-${STAMP}.sql.gz.tmp"
OUT_FILE="/backups/kivi-${STAMP}.sql.gz"

export PGPASSWORD="${POSTGRES_PASSWORD}"
pg_dump -h db -U kivi -d kivi --clean --if-exists --no-owner --no-privileges | gzip -c > "${TMP_FILE}"
mv "${TMP_FILE}" "${OUT_FILE}"

# Keep the last 14 days of daily backups
find /backups -type f -name 'kivi-*.sql.gz' -mtime +14 -delete
echo "Backup complete: ${OUT_FILE}"
