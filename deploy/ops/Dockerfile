# Scheduled jobs for the CRM: agents (08:00 IST) and a nightly database backup (01:30 IST).
FROM postgres:17-alpine
RUN apk add --no-cache curl tzdata bash
ENV TZ=Asia/Kolkata
COPY crontab /etc/crontabs/root
COPY backup.sh run-agents.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/run-agents.sh
CMD ["sh", "-c", "printenv | grep -E '^(CRON_SECRET|DATABASE_URL|BACKUP_KEEP_DAYS)=' | sed 's/^/export /; s/=/=\"/; s/$/\"/' > /etc/lbe.env && crond -f -l 6"]
