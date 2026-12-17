#!/bin/bash
# Nightly backup of the CRM tables (public schema) to /backups, gzipped; keeps BACKUP_KEEP_DAYS (default 14).
set -euo pipefail
f="/backups/lbe-$(date +%Y%m%d-%H%M).sql.gz"
echo "[backup] $(date -Is) writing $f"
pg_dump --no-owner --no-privileges --schema=public "$DATABASE_URL" | gzip -9 > "$f.part"
mv "$f.part" "$f"
find /backups -name 'lbe-*.sql.gz' -mtime +"${BACKUP_KEEP_DAYS:-14}" -delete
echo "[backup] $(date -Is) done ($(du -h "$f" | cut -f1))"
