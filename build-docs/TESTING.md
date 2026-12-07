# Testing

- Unit and integration: `cd app && npm test` (vitest). The existing suites are in `app/tests/`.
- Smoke test: `node scripts/smoke-crawl.mjs http://localhost:3000 300` crawls every page as every role.
- Test names start with the feature and AC id, for example `state-fire-rules AC2: larger TN figure wins`.

## Results
| Date | Feature | Result | Failures found → fix |
|---|---|---|---|
| 2026-12-07 | state-fire-rules | `tests/nbc.test.ts` 56/56 (AC1–AC6, all old cases unchanged = AC5); `tests/integration/state-fire-rules.test.ts` AC7 pass; all 30 test files pass run one by one; `tsc --noEmit` clean; browser check on localhost 13/13 | Test "NBC undecided but TN decides" asserted nothing at 70 m → rewritten with a 16 m lodge. CRLF changed embedded old migrations → embed script normalises line endings |
| 2026-12-07 | survey-attachments | `tests/integration/survey-attachments.test.ts` 8/8 (AC1, AC3–AC6, size/empty/count caps, name cleaning, delete rules); all 31 test files pass one by one; `tsc` and eslint clean; browser check 10/10 incl. AC2 (11.6 MB photo → 2000x1500, 1.4 MB) | None in the feature. Browser script fixes only (approved survey has no Remove for sales: correct behaviour) |
