#!/bin/bash
# Tally PC watch: every 5 minutes the CRM checks when the LBE Tally Connector last checked in and raises (or clears)
# the "Tally PC is offline" alert. Logs only when an alert was raised or cleared, or the call failed.
set -u
out=$(curl -fsS --max-time 60 -H "Authorization: Bearer ${CRON_SECRET}" http://app:3000/api/cron/tally-watch 2>&1)
code=$?
if [ $code -ne 0 ]; then
  echo "[tally-watch] $(date -Is) failed: ${out:0:300}"
elif ! echo "$out" | grep -q '"raised":0,"resolved":0'; then
  echo "[tally-watch] $(date -Is) ${out:0:300}"
fi
