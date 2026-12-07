# Feature: Training videos and printable SOPs

## Purpose
Jagan's condition for go-live (2 Dec [27:48]): the staff in Hosur have no technical background, the accounts person knows only Tally, and the rest use Excel. They need guides they can replay, which also work for new joiners (Rajagopal, 2 Dec [28:26]).

## Architecture
- **Decision 2026-12-07 (user):** the Help centre already has animated walkthroughs for ~280 tasks in the app, so this feature adds what was missing: shareable MP4s per role and printable SOPs. Not live screen recordings.
- **As built:**
  - `scripts/make-videos.mjs [role]`: one MP4 per role (7–9 key tasks) built with ffmpeg from the existing help captures (`public/help/<topic>/*.webp`). Title card per task; each step = its screenshot, target outlined, step text (plus the typed example) as a caption in a band under the screen. 1280x976, 5 fps, H.264, no audio. Writes `public/help/videos/<role>.mp4|jpg` and `src/content/help/videos.generated.ts` (duration from ffprobe). Checks every topic and capture first and stops if one is missing.
  - Help centre: "Training videos" section (user's role first, `preload="none"`, poster, "What it covers", Download).
  - SOP: `/help/sop/<slug>` renders the role guide in the A4 `DocumentSheet` with "Print or save PDF"; linked from each guide card. Always in step with `docs/user-guides`.
  - `scripts/export-help.ts` now also exports topic title and summary.
  - Recapture help images against a fresh demo DB (`PGLITE_DIR=<empty dir> next dev -p 3100`, then `capture-help.mjs`): a used local DB lacks the demo states some topics need.
- **Original plan (not built):**
- **Recording:** a new script, `scripts/record-videos.mjs`. It reuses the step definitions in `content/help/screens/*.ts` (already used by `capture-help.mjs`), drives the local app with puppeteer-core (already installed), and records with `page.screencast()` (needs ffmpeg, which is installed).
- **Captions:** each help step's text becomes a timed subtitle, burned in with ffmpeg. Language depends on PLAN Q3.
- **Output:** one 1–2 minute MP4 per task at 1280×720. They're linked from the Help page next to the existing walkthroughs.
- **SOPs:** `docs/user-guides/*.md` printed to an A4 PDF per role with the same puppeteer setup.
- **Videos, about 12 tasks:** log in and the home pop-up; new lead; site survey; quotation from a template; import BOQ; follow-up; order and delivery; vendor PO; purchase invoice; payment and advance; expense from a phone; refill and AMC visit.

## Impact map
| Touches | Risk |
|---|---|
| New `scripts/record-videos.mjs` | None at runtime (dev-only script) |
| `public/help/videos/*.mp4` (if hosted in the repo) | Repo size (~25 MB); Vercel serves them as static files |
| `app/(app)/help` page | Adds a video link per topic |
| `content/help/screens/*.ts` | Read only |

## Edge cases and failure modes
- A UI change breaks a recording → the script fails loudly on a missing selector instead of recording a broken video.
- Demo data shows fake names only; no client data appears in videos.
- Slow pages → each step waits for the network to go idle before acting.
- Played on a phone over a slow network → small H.264 files and `preload="none"`.

## Acceptance criteria
1. AC1: One command (`node scripts/make-videos.mjs`) produces one MP4 per role (6) from the committed captures; it stops on a missing capture.
2. AC2: Each video plays on the Help page in Chrome on desktop and Android.
3. AC3: The captions match the help step text, one per step.
4. AC4: The per-role SOP PDFs open and print on A4 with nothing cut off.
