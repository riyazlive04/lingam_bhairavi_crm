#!/bin/bash
# Daily agent run and Tally sync, the job Vercel Cron used to call.
set -u
echo "[agents] $(date -Is) start"
curl -fsS --max-time 300 -H "Authorization: Bearer ${CRON_SECRET}" http://app:3000/api/cron/agents | head -c 500
echo; echo "[agents] $(date -Is) done"
