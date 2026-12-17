# Self-hosting the LBE CRM (VPS + Supabase)

The CRM runs on one Linux server. Docker runs four parts:

| Part | What it is |
|---|---|
| Supabase (`/opt/supabase`) | Self-hosted Supabase. Its Postgres is the CRM database. Studio is the table viewer. |
| `app` | The CRM (Next.js), built from this repo. |
| `caddy` | HTTPS on ports 80 and 443. The certificate is automatic. |
| `ops` | Runs the agents and Tally sync daily at 08:00 IST, a database backup nightly at 01:30 IST, and checks every 15 minutes from 17:00 to 23:45 IST whether the evening report email is due (switched on under Settings, needs the SMTP settings). |

Uploaded files (sketches, PO documents, survey photos) are stored inside the database, so the database is the only thing to move or back up.

The same steps work on any fresh Ubuntu 22.04/24.04 or Debian 12 server. That covers Sirah's VPS now and the customer's own VPS later. Size: 2 vCPU, 4 GB RAM and 40 GB disk at least (Supabase alone uses about 2 GB of RAM).

## 1. Set up a server

```bash
ssh root@SERVER
curl -fsSL https://raw.githubusercontent.com/riyazlive04/lingam_bhairavi_crm/main/deploy/setup-vps.sh -o setup-vps.sh
bash setup-vps.sh --domain lingam.sirahagents.com
# or, on a server that already runs nginx and other apps (like Sirah's VPS):
bash setup-vps.sh --domain lingam.sirahagents.com --shared
```

`--shared` changes four things:

- The firewall is left alone.
- Caddy is not started. The server's nginx forwards the domain to the CRM on 127.0.0.1:3100, and certbot issues the certificate once DNS points here.
- Supabase's gateway and pooler move to 127.0.0.1:8100, 5442 and 6553, so they don't clash with anything already on 8000 or 5432.
- For Studio, tunnel to port 8100 instead of 8000.

The script does the following. It is safe to run again.

1. Opens only SSH, 80 and 443 in the firewall.
2. Installs Docker and self-hosted Supabase with fresh secrets.
3. Binds Supabase's gateway and pooler to the server only.
4. Clones the CRM to `/opt/lbe-crm`.
5. Writes `deploy/.env`.
6. Stops if anything is missing. It never starts the CRM on an empty database, because that would load demo data.

Fill in `/opt/lbe-crm/deploy/.env` (mode 600). Copy `AUTH_SECRET`, `CRON_SECRET` and any SMTP settings **exactly** from the old server:

- **From Vercel:** run `vercel env pull` in `app/`.
- **From an old VPS:** copy its `deploy/.env`.

`AUTH_SECRET` signs sessions and seals the Tally settings. A new value signs everyone out and the Tally connector must be paired again.

## 2. Copy the data

```bash
# from the old database (Neon, or an old VPS through an SSH tunnel)
bash /opt/lbe-crm/deploy/copy-database.sh 'postgresql://USER:PASS@HOST/DB?sslmode=require'
# or from a nightly backup file
bash /opt/lbe-crm/deploy/copy-database.sh /path/lbe-YYYYMMDD-HHMM.sql.gz
```

What it does:

- Copies the CRM's tables into Supabase Postgres.
- For a database source, it compares the row count of every table with the source and stops if any differ.
- Add `--replace` to copy again over an earlier copy. The CRM is stopped while it copies.

From an old VPS, take a fresh backup there and copy the file across:

```bash
ssh root@OLD_SERVER 'cd /opt/lbe-crm/deploy && docker compose stop app && docker compose exec ops backup.sh && ls -t /opt/lbe-backups | head -1'
scp root@OLD_SERVER:/opt/lbe-backups/THAT_FILE.sql.gz /root/
bash /opt/lbe-crm/deploy/copy-database.sh /root/THAT_FILE.sql.gz
```

## 3. Start and switch over

```bash
bash /opt/lbe-crm/deploy/setup-vps.sh --start
```

Before switching DNS, test the server: `curl --resolve lingam.sirahagents.com:443:SERVER_IP https://lingam.sirahagents.com/api/health`. Until DNS changes, Caddy cannot get a certificate. The CRM itself is checked from inside the server by the script.

Switch-over at a quiet time (evening), in this order:

1. Tell the office not to enter anything for 15 minutes. Close Tally on the connector PC.
2. Run `copy-database.sh ... --replace` once more, so the copy holds the very latest data.
3. Change the DNS A record of the CRM domain to the new server's IP. Use a short TTL (300) a day before.
4. Open `https://DOMAIN` once DNS has changed. Caddy gets the certificate within a minute. Sign in and check a few records.
5. **Old server:**
   - Vercel: remove the domain from the project, or keep it as a fallback for a week and then delete the project.
   - Old VPS: `docker compose stop` in its `deploy/` folder.
   - Either way, stop writing to the old database.

The Tally connector, the leads webhook and users' bookmarks keep the same address, so nothing changes on the connector PC.

## Everyday

| Task | Command |
|---|---|
| Deploy the latest code | `bash /opt/lbe-crm/deploy/update.sh` (migrations run by themselves) |
| CRM logs | `cd /opt/lbe-crm/deploy && docker compose logs -f app` |
| Scheduled jobs log | `docker compose logs -f ops` |
| Back up now | `docker compose exec ops backup.sh` |
| Backups | `/opt/lbe-backups`, nightly, last 14 days kept. Copy them off the server regularly (another VPS, or Backblaze/S3) |
| Restore a backup | `bash copy-database.sh /opt/lbe-backups/FILE.sql.gz --replace` |
| Supabase Studio | `ssh -L 8000:127.0.0.1:8000 root@SERVER`, then open http://localhost:8000 (user and password: `DASHBOARD_USERNAME` and `DASHBOARD_PASSWORD` in `/opt/supabase/.env`) |
| Health | `https://DOMAIN/api/health` returns `{"ok":true}` |

Security notes:

- Only ports 22, 80 and 443 are open.
- Postgres, the pooler and Studio listen on the server only.
- Supabase's REST API roles (`anon`, `authenticated`) have no access to the CRM tables (`sql/lock-public.sql`, applied by both scripts).
- Keep `/opt/supabase/.env` and `/opt/lbe-crm/deploy/.env` private. They hold every secret.

## Moving to the customer's own VPS later

1. Run section 1 on their server. Put the same `deploy/.env` values in, apart from `DATABASE_URL`, which the script writes.
2. Copy the data (section 2): take the latest nightly backup, or a fresh one with `docker compose exec ops backup.sh`, and `scp` it over.
3. Follow the switch-over in section 3, then stop the old server.

If the customer uses their own domain, set `APP_DOMAIN` and `APP_URL` to it and point that domain's DNS at their server. Two things must also follow the new address:

- Change the address the Tally connector uses on the connector PC.
- Update the leads webhook URL with each lead source.
