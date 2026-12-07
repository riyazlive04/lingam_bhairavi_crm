# Project memory

## Decisions
| Date | Decision | Why |
|---|---|---|
| 2026-11-20 | Agents are rule-based, with no AI credits | Client asked for a budget-friendly build |
| 2026-11-30 | No reorder levels; warn on shortfall across open orders instead (REQ-060) | Rajagopal: the goal is not to hold stock |
| 2026-11-30 | Tally live sync is outside the original price | Sudha / Jagan; on 2 Dec Jagan said he'll pay for it |
| 2026-11-30 | Refill reminders go to customers by email (REQ-059); kickoff D-04 "internal only" is superseded | Rajagopalan, 30 Nov [00:00-01:40] |
| 2026-12-07 | Refill: one email per customer per run; overdue notices repeat weekly, default 3 (admin can set 1-8) | 2 Dec promise "keep sending"; reviewer saw 8 emails to one customer in one run |
| 2026-12-02 | Website lead webhook dropped; staff enter leads by hand | Jagan: they host the site themselves; no one maintains its code |
| 2026-12-02 | Tally sync is priority 1; NBC/TN is secondary and grows over time | Jagan |
| 2026-12-07 | GitHub repo `riyazlive04/lingam_bhairavi_crm` is the codebase; the local `lb-crm/` folder is not | User |
| 2026-12-07 | Show changes on localhost first; push (= Vercel deploy) only when the user says so | User |
| 2026-12-07 | v4 plan approved: state rules → survey attachments → training videos/SOPs → Tally go-live | User |
| 2026-12-07 | NBC + TN: show both side by side, owner picks where they differ; no automatic "stricter wins" | User. Avoids the CRM deciding a legal requirement |
| 2026-12-07 | Training videos in English, stored in the app | User |
| 2026-12-07 | Keep agents rule-based; explain to the client why (no AI) | User. Budget and predictability |
| 2026-12-07 | No TN rows seeded; real TN Fire Act table is a client input | Engine never invents a requirement |
| 2026-12-07 | Training videos = MP4 per role built from existing help captures + printable SOP pages; no live screen recording | User. In-app walkthroughs already existed; MP4s are for sharing/offline |

## Constraints and conventions
- Pushing `main` deploys to production Vercel. Work happens on a feature branch.
- Migrations are additive only. Old data is fixed behind its own guard key (ADR-007, `app/CONVENTIONS.md`).
- The NBC engine (`app/src/lib/nbc.ts`) never invents a requirement; anything undecided becomes an owner check.
- Vercel function request body limit is 4.5 MB, so any upload must stay under 4 MB.
- Local dev: PGlite in `app/.data/`. The first boot can crash with a V8 "Zone" out-of-memory error when free RAM is low; a restart works.
- `npm install` on npm 11 blocks esbuild's postinstall script (seen 2026-12-07); check whether vitest still runs.
- Run vitest one file at a time on this machine (`npx vitest run <file>`); the full run can hit the V8 "Zone" OOM.
- Tally on Vercel: protect the Tally endpoint with an HTTPS proxy + password or secret header. An IP allow list cannot work (Vercel outgoing IPs change) unless the CRM moves to a VPS (PLAN Q4).
- Embedded migrations normalise CRLF (`scripts/embed-migrations.mjs`) so a Windows checkout does not change old SQL.

## Open questions
See PLAN.md (Q1–Q4). From the 2026-12-07 acceptance review (decision needed, not built):
- Project orders: delivery by challan writes no cost, so project profit, P&L and order profit disagree (PRJ-2026-001: 19.3 / 54.2 / 74.1 %). Cost on delivery, or a hygiene alert for deliveries never issued to the project?
- Profit basis: P&L counts cost on delivery and revenue on invoice (home tile -4,781 %); item margin includes erection labour.
- AMC invoices are not linked to the contract, so a period can be billed twice (needs a migration).
- Service-call SLA is judged on resolution, not response; priority does not change the deadline.
- Website lead webhook: 2 Dec transcript says deferred (Jagan offered access), not dropped as recorded above.
- REQ-068 is Jagan's ask, not Rajagopalan's; client not yet told the NBC tool is rule-based, not AI.
- Sirah Digital as a default security-report recipient; payment chase at 2/3/5 days; hydrant BOQ by size range; missed entries per person; Office 365 SMTP AUTH vs OAuth.

## Known issues
- README still says Version 2.1.
- The local checkout sits in a OneDrive-synced folder: `.next` gave `readlink EINVAL` and `.data/pglite` got corrupted. Fix: delete them (both git-ignored). Better: move the repo out of OneDrive or exclude those folders.
- Help screenshots: 484 frames outside the 20 report topics are still cropped short (capture bug fixed 2026-12-07). Fix: full recapture on a fresh DB, then `node scripts/make-videos.mjs` so the role videos use the corrected frames.
