#!/bin/bash
# Evening report email. Runs every 15 minutes in the evening; the CRM sends once a day, after the time set on
# Settings, and only when it is switched on there. Logs only when something was sent or went wrong.
set -u
out=$(curl -fsS --max-time 120 -H "Authorization: Bearer ${CRON_SECRET}" http://app:3000/api/cron/evening-report 2>&1)
code=$?
if [ $code -ne 0 ]; then
  echo "[evening-report] $(date -Is) failed: ${out:0:300}"
elif echo "$out" | grep -q '"sent":true'; then
  echo "[evening-report] $(date -Is) sent: ${out:0:300}"
fi
