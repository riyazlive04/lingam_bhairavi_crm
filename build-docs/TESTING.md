# Testing

- Unit and integration: `cd app && npm test` (vitest). The existing suites are in `app/tests/`.
- Smoke test: `node scripts/smoke-crawl.mjs http://localhost:3000 300` crawls every page as every role.
- Test names start with the feature and AC id, for example `state-fire-rules AC2: larger TN figure wins`.

## Results
| Date | Feature | Result | Failures found → fix |
|---|---|---|---|
| 2026-12-07 | state-fire-rules | `tests/nbc.test.ts` 56/56 (AC1–AC6, all old cases unchanged = AC5); `tests/integration/state-fire-rules.test.ts` AC7 pass; all 30 test files pass run one by one; `tsc --noEmit` clean; browser check on localhost 13/13 | Test "NBC undecided but TN decides" asserted nothing at 70 m → rewritten with a 16 m lodge. CRLF changed embedded old migrations → embed script normalises line endings |
