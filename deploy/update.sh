#!/bin/bash
# Deploy the latest code from GitHub (main) on the server: bash /opt/lbe-crm/deploy/update.sh
# Database migrations run by themselves when the new version starts.
set -euo pipefail
cd /opt/lbe-crm
git pull -q --ff-only
cd deploy
APP_COMMIT="$(git rev-parse --short HEAD)" docker compose up -d --build app ops
docker image prune -f >/dev/null
echo "Deployed $(git rev-parse --short HEAD)"
