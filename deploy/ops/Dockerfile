# Scheduled jobs for the CRM: agents (08:00 IST), a nightly database backup (01:30 IST) the evening report email check and the Tally PC watch.
FROM postgres:17-alpine
RUN apk add --no-cache curl tzdata bash
ENV TZ=Asia/Kolkata
COPY crontab /etc/crontabs/root
COPY backup.sh run-agents.sh run-evening-report.sh run-tally-watch.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/run-agents.sh /usr/local/bin/run-evening-report.sh /usr/local/bin/run-tally-watch.sh
CMD ["sh", "-c", "printenv | grep -E '^(CRON_SECRET|DATABASE_URL|BACKUP_KEEP_DAYS)=' | sed 's/^/export /; s/=/=\"/; s/$/\"/' > /etc/lbe.env && crond -f -l 6"]
