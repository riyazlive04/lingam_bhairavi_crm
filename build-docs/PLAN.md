# PLAN — Version 4: pending items from the 2 Dec 2026 meeting

Status: **Approved 2026-12-07.** Features 1–3 built; feature 4 step 1 (requirements PDF) built, steps 2–5 wait for LBE's Tally details. Not pushed yet.

## Goal and scope
Close the development items still open after the three client meetings (20 Nov, 30 Nov, 2 Dec), so LBE's team can start using the CRM.

**In scope**
1. State fire rules (TN Fire Act / GOs) layered on top of NBC in the site survey.
2. Drawings and photos attached to a site survey.
3. Training videos for non-technical staff, plus printable SOPs.
4. Tally go-live preparation: the requirements PDF now, and the real connection once LBE sends its details.

**Out of scope (and why)**
- NBC rules for groups other than Residential: **no code is needed.** The Rules page (`/site-surveys/rules/new`) already adds rows. This is data entry from the NBC tables once LBE sends them.
- Website lead webhook: dropped by Jagan on 2 Dec (leads are entered by hand).
- AI / LLM recommendation: not planned. See open question Q1.
- Canada CRM, distributor sales (REQ-024): future.
- Production hosting move (VPS vs Vercel): a decision, not a build item (Q4).

## Project memory that applies
See [MEMORY.md](MEMORY.md). Key constraints:
- The NBC engine never invents a code requirement; every requirement traces to a rule row. The TN layer keeps this.
- Agents are rule-based (zero AI credits, a "budget-friendly" ask from 20 Nov).
- Pushing `main` deploys to Vercel. Work goes on a branch, and nothing is pushed until the user approves on localhost.
- Migrations are additive only (ADR-007).

## Features, prioritized
| # | Feature | Doc | Blocked on client? | Value |
|---|---|---|---|---|
| 1 | State fire rules layer (TN) | [features/state-fire-rules.md](features/state-fire-rules.md) | Code: no. Rule rows: yes (TN Act text) | Rajagopal's main time saver; TN quotes must meet both NBC and the TN Act |
| 2 | Survey attachments | [features/survey-attachments.md](features/survey-attachments.md) | No | The site engineer's drawing and photos sit with the survey the owner reviews |
| 3 | Training videos + SOPs | [features/training-videos.md](features/training-videos.md) | No | Jagan's go-live condition: staff with no technical background must actually use it |
| 5 | Expense bill photo (REQ-037), added 2026-12-07 at the user's request | [features/expense-receipt-photo.md](features/expense-receipt-photo.md) | No | Accounts see the bill when approving |
| 4 | Tally go-live | [features/tally-go-live.md](features/tally-go-live.md) | Yes (9 details + connection string) | Jagan's top priority; removes double entry |

## Build order
1 → 2 → 3, then 4 when LBE's Tally details arrive. Feature 1 changes the survey form and survey page; feature 2 adds to the same page, so it goes second to avoid rework. Feature 3 records the screens last, so the videos show the final UI.

## Open questions (need answers before or while building)
- **Q1 AI vs rules.** Sudha asked for "intelligent agents" (30 Nov), and on 2 Dec we said "AI will recommend". Proposal: keep NBC/TN rule-based (it's a safety code: every answer must trace to a rule) and say so to the client. Decide with the user.
- **Q2 Combining NBC + TN.** Proposal: the stricter rule wins (a system is required if either rule requires it; take the larger tank or pump figure), with both sources shown. Rajagopal to confirm.
- **Q3 Video language and hosting.** English captions or Tamil? Videos in the repo (~25 MB) or on unlisted YouTube? **Decided 2026-12-07:** English, in the app (repo, 18 MB). Q1 decided: keep rules. Q2 decided: show both, owner picks.
- **Q4 Production hosting.** Vercel + Neon (current) or a VPS (what we told Sudha). This affects attachment storage size limits.
