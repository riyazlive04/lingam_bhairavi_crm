# Testing

- Unit and integration: `cd app && npm test` (vitest). The existing suites are in `app/tests/`.
- Smoke test: `node scripts/smoke-crawl.mjs http://localhost:3000 300` crawls every page as every role.
- Test names start with the feature and AC id, for example `state-fire-rules AC2: larger TN figure wins`.

## Results
| Date | Feature | Result | Failures found → fix |
|---|---|---|---|
| 2026-12-07 | state-fire-rules | `tests/nbc.test.ts` 56/56 (AC1–AC6, all old cases unchanged = AC5); `tests/integration/state-fire-rules.test.ts` AC7 pass; all 30 test files pass run one by one; `tsc --noEmit` clean; browser check on localhost 13/13 | Test "NBC undecided but TN decides" asserted nothing at 70 m → rewritten with a 16 m lodge. CRLF changed embedded old migrations → embed script normalises line endings |
| 2026-12-07 | survey-attachments | `tests/integration/survey-attachments.test.ts` 8/8 (AC1, AC3–AC6, size/empty/count caps, name cleaning, delete rules); all 31 test files pass one by one; `tsc` and eslint clean; browser check 10/10 incl. AC2 (11.6 MB photo → 2000x1500, 1.4 MB) | None in the feature. Browser script fixes only (approved survey has no Remove for sales: correct behaviour) |
| 2026-12-07 | training-videos | `tests/unit/training-videos.test.ts` 3/3 (AC1 manifest, AC3 captions keep every word, step timing); help tests 24/24; `tsc`, eslint clean; browser check 11/11: six videos with own role first, video plays in Chrome (1280x976), download link, six SOPs print to A4, unknown SOP 404 | Caption band clipped a 3-line caption → band 144→176 px. SOP title "Standard operating procedure" cut off on A4 → "SOP". Help walkthrough `site-surveys-rules` steps 3–5 captured on the wrong page (old bug) → `path` added. Stale survey captures recaptured on a fresh DB |
| 2026-12-07 | tally-go-live (step 1) | PDF generated (3 A4 pages); each page rendered and checked by eye: tables fit, page numbers, no cut text. Ledger and voucher defaults checked against `lib/tally/xml.ts`, security wording against `lib/tally/config.ts`. No app code changed, so no test run needed | `docs/TALLY_INTEGRATION.md` §7 suggested an IP allow list; wrong on Vercel (outgoing addresses change) → corrected |
| 2026-12-07 | expense-receipt-photo | `tests/integration/expense-receipt-photo.test.ts` 6/6 (AC1, AC3–AC6 incl. voucher delete removing files); survey-attachments 8/8 after the shared-code move (AC7); all test files pass one by one; `tsc` and eslint clean; browser check on a phone viewport 7/7 (new voucher opens with add-photo, 11.6 MB photo → 1500x2000, .exe refused, sales 404, accounts opens and approves, approved voucher locked) | None in the feature. Script waited for a URL change after approval; the page reloads in place → wait for the button to go |
