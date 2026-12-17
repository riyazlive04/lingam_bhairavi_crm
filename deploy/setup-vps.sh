#!/bin/bash
# LBE CRM: prepare a fresh Ubuntu/Debian VPS with self-hosted Supabase and the CRM.
# Run as root on the server:
#   bash setup-vps.sh --domain lingam.sirahagents.com --acme-email ops@example.com
# Safe to run again: it skips what is already done. It does NOT start the CRM on an empty database
# (that would load demo data); copy the data first with copy-database.sh, then: bash setup-vps.sh --start
set -euo pipefail

REPO="${REPO:-https://github.com/riyazlive04/lingam_bhairavi_crm.git}"
CRM_DIR=/opt/lbe-crm
SUPA_DIR=/opt/supabase
DOMAIN=""; ACME=""; START=0; NEW_SECRETS=0
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    --acme-email) ACME="$2"; shift 2 ;;
    --start) START=1; shift ;;
    --new-secrets) NEW_SECRETS=1; shift ;;   # brand-new install with no old server to copy secrets from
    *) echo "Unknown option $1"; exit 1 ;;
  esac
done
[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
say() { echo -e "\n== $*"; }

say "Packages and firewall"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git curl jq ufw openssl ca-certificates >/dev/null
SSH_PORT="$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}')"; SSH_PORT="${SSH_PORT:-22}"
ufw allow "${SSH_PORT}/tcp" >/dev/null
ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null
echo "firewall: ssh ${SSH_PORT}, 80, 443 open"

say "CRM code in ${CRM_DIR}"
if [ ! -d "${CRM_DIR}/.git" ]; then git clone -q "$REPO" "$CRM_DIR"; else git -C "$CRM_DIR" pull -q --ff-only; fi

say "Supabase (self-hosted) in ${SUPA_DIR}"
if [ ! -f "${SUPA_DIR}/docker-compose.yml" ]; then
  cd /opt
  curl -fsSL https://raw.githubusercontent.com/supabase/supabase/master/docker/setup.sh -o /tmp/supabase-setup.sh
  sh /tmp/supabase-setup.sh -y --project-dir supabase
fi
command -v docker >/dev/null || { echo "Docker is missing after Supabase setup"; exit 1; }
cd "$SUPA_DIR"
cp "${CRM_DIR}/deploy/supabase-override.yml" docker-compose.lbe.yml
if grep -q '^COMPOSE_FILE=' .env; then
  grep -q 'docker-compose.lbe.yml' .env || sed -i 's#^COMPOSE_FILE=\(.*\)#COMPOSE_FILE=\1:docker-compose.lbe.yml#' .env
else
  echo 'COMPOSE_FILE=docker-compose.yml:docker-compose.lbe.yml' >> .env
fi
docker compose pull -q
docker compose up -d
echo -n "waiting for Postgres"
for _ in $(seq 1 60); do
  docker exec supabase-db pg_isready -U postgres -h localhost >/dev/null 2>&1 && break
  echo -n "."; sleep 3
done
echo
PGPASS="$(grep '^POSTGRES_PASSWORD=' .env | cut -d= -f2-)"

cd "${CRM_DIR}/deploy"
docker exec -i supabase-db psql -q -U postgres -d postgres < sql/lock-public.sql

say "Settings (deploy/.env)"
if [ ! -f .env ]; then cp .env.example .env; chmod 600 .env; fi
setv() { # setv KEY VALUE: set a key in .env (value written literally)
  local k="$1" v="$2"
  if grep -q "^${k}=" .env; then
    awk -v k="$k" -v v="$v" 'BEGIN{FS=OFS="="} $1==k{print k"="v; next} {print}' .env > .env.tmp && mv .env.tmp .env
  else echo "${k}=${v}" >> .env; fi
  chmod 600 .env
}
getv() { grep "^$1=" .env | head -1 | cut -d= -f2-; }
ENC_PASS="$(jq -rn --arg p "$PGPASS" '$p|@uri')"
setv DATABASE_URL "postgresql://postgres:${ENC_PASS}@db:5432/postgres"
[ -n "$DOMAIN" ] && { setv APP_DOMAIN "$DOMAIN"; setv APP_URL "https://${DOMAIN}"; }
[ -n "$ACME" ] && setv ACME_EMAIL "$ACME"
if [ "$NEW_SECRETS" = 1 ]; then
  for k in AUTH_SECRET CRON_SECRET LEADS_WEBHOOK_SECRET; do [ -n "$(getv $k)" ] || setv "$k" "$(openssl rand -hex 32)"; done
fi
mkdir -p "$(getv BACKUP_DIR || echo /opt/lbe-backups)"

missing=""
for k in APP_DOMAIN ACME_EMAIL DATABASE_URL AUTH_SECRET CRON_SECRET; do [ -n "$(getv $k)" ] || missing="$missing $k"; done
if [ -n "$missing" ]; then
  echo "Fill these in ${CRM_DIR}/deploy/.env, then run this script again:$missing"
  echo "(AUTH_SECRET and CRON_SECRET: copy from the old server so sessions and Tally pairing keep working)"
  exit 0
fi

TABLES="$(docker exec supabase-db psql -tA -U postgres -d postgres -c "select count(*) from information_schema.tables where table_schema='public'")"
if [ "$START" != 1 ] && [ "$TABLES" = 0 ]; then
  echo "The CRM database is empty. Copy the data first:"
  echo "  bash ${CRM_DIR}/deploy/copy-database.sh '<old database URL>'   (or a backup .sql.gz file)"
  echo "then start the CRM:  bash ${CRM_DIR}/deploy/setup-vps.sh --start"
  exit 0
fi

say "Building and starting the CRM"
cd "${CRM_DIR}/deploy"
APP_COMMIT="$(git -C "$CRM_DIR" rev-parse --short HEAD)" docker compose up -d --build
echo -n "waiting for the CRM"
for _ in $(seq 1 60); do
  docker compose exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null && { echo " up"; break; }
  echo -n "."; sleep 5
done
echo "Done. Once DNS for $(getv APP_DOMAIN) points at this server, https://$(getv APP_DOMAIN) is live."
