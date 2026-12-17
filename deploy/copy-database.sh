#!/bin/bash
# Copy the CRM database into this server's Supabase Postgres. Run as root on the server.
#   bash copy-database.sh 'postgresql://user:pass@old-host/db?sslmode=require'   # from another Postgres (Neon, an old VPS)
#   bash copy-database.sh /opt/lbe-backups/lbe-20270101-0130.sql.gz            # from a backup file
#   add --replace to overwrite a database that already has CRM tables (the CRM is stopped while copying)
# Only the CRM's public schema is copied. Every file (sketches, PO documents, photos) is inside it.
set -euo pipefail
cd "$(dirname "$0")"
SRC="${1:-}"; REPLACE=0; [ "${2:-}" = "--replace" ] && REPLACE=1
[ -n "$SRC" ] || { sed -n 2,7p "$0"; exit 1; }
TARGET="$(grep '^DATABASE_URL=' .env | cut -d= -f2-)"
[ -n "$TARGET" ] || { echo "DATABASE_URL is empty in deploy/.env (run setup-vps.sh first)"; exit 1; }
NET=supabase_default
pg() { docker run --rm -i --network "$NET" -e PGCONNECT_TIMEOUT=20 postgres:18-alpine "$@"; }

# Neon: dump through the direct host, not the pooler
case "$SRC" in *neon.tech*) SRC="${SRC/-pooler./.}" ;; esac

TABLES="$(pg psql -tA "$TARGET" -c "select count(*) from information_schema.tables where table_schema='public'")"
if [ "$TABLES" != 0 ]; then
  [ "$REPLACE" = 1 ] || { echo "The target already has $TABLES CRM tables. Add --replace to overwrite them."; exit 1; }
  echo "Stopping the CRM and clearing the target public schema"
  docker compose stop app ops >/dev/null 2>&1 || true
  pg psql -q -v ON_ERROR_STOP=1 "$TARGET" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO postgres, service_role; GRANT ALL ON SCHEMA public TO postgres;"
fi

clean() { sed -e '/^SET transaction_timeout/d' -e '/^CREATE SCHEMA public;/d' -e '/^COMMENT ON SCHEMA public/d'; }
echo "Copying $( [ -f "$SRC" ] && echo "backup file $SRC" || echo "from the source database" ) ..."
if [ -f "$SRC" ]; then
  gunzip -c "$SRC" | clean | pg psql -q -v ON_ERROR_STOP=1 "$TARGET" >/dev/null
else
  pg pg_dump --no-owner --no-privileges --schema=public "$SRC" | clean | pg psql -q -v ON_ERROR_STOP=1 "$TARGET" >/dev/null
fi
pg psql -q "$TARGET" < sql/lock-public.sql
pg psql -q "$TARGET" -c "SET client_min_messages = error; ANALYZE"

echo "Checking row counts"
COUNT_SQL="select string_agg(t || '=' || n, ' ' order by t) from (select table_name t, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from public.%I', table_name), false, true, '')))[1]::text n from information_schema.tables where table_schema='public' and table_type='BASE TABLE') x"
NEW="$(pg psql -tA "$TARGET" -c "$COUNT_SQL")"
if [ ! -f "$SRC" ]; then
  OLD="$(pg psql -tA "$SRC" -c "$COUNT_SQL")"
  if [ "$OLD" = "$NEW" ]; then echo "All $(echo "$NEW" | wc -w) tables match the source."
  else echo "MISMATCH between source and copy:"; diff <(echo "$OLD" | tr ' ' '\n') <(echo "$NEW" | tr ' ' '\n') || true; exit 1; fi
else
  echo "$(echo "$NEW" | wc -w) tables restored."
fi
for k in users customers quotations items; do echo "  $(echo "$NEW" | tr ' ' '\n' | grep "^${k}=" || true)"; done
echo "Done. Start or restart the CRM: bash setup-vps.sh --start"
