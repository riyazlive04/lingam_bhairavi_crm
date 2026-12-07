# Feature: Tally go-live (connect the real Tally)

## Purpose
Jagan's top priority (2 Dec): stop entering the same data twice in Tally and the CRM. Sync is built and tested against a simulated Tally (`lib/tally/simulator.ts`); it has never been connected to LBE's real Tally.

## Steps
**Now (not blocked)**
1. Produce the "LB Tally integration requirements" PDF (the 9 details plus the connection-string steps) from `docs/TALLY_INTEGRATION.md`, promised on 2 Dec [24:43]. **Done 2026-12-07:** `docs/client/LB-Tally-integration-requirements.md` → `.pdf` (3 pages, A4, git-ignored like all PDFs; rebuild from the `.md`) via `app/scripts/doc-pdf.mjs`. Covers: 9 details with where to find each in Tally, ledger name table (defaults from `lib/tally/xml.ts`), turning on the Tally connection (TallyPrime and ERP 9), safe exposure (HTTPS proxy + password or secret header), go-live steps, what syncs.

**When LBE sends the details (Rajagopal via Vinayagam)**
2. Check the edition and release against what `lib/tally/xml.ts` supports (TallyPrime / ERP 9 XML over HTTP). If it's an older ERP 9 release, make the small XML changes noted in the 2 Dec list.
3. Back up the production database **and** take a Tally backup before the first sync. This was a commitment in the meeting ("we take backups").
4. Enter the URL and credentials on `/integrations/tally`, then press Test connection.
5. Run the first sync against a **copy** of LBE's Tally company, check the ledgers and vouchers with their accountant, then switch to the live company.

## Impact map
`lib/tally/*` (only if XML changes are needed), `tests/tally.test.ts`, `docs/TALLY_INTEGRATION.md`. Risk: wrong ledger mapping posts vouchers into the wrong ledgers in LBE's books. That's why step 5 runs on a copy first.

## Acceptance criteria
1. AC1: The PDF is sent to Haja and Rajagopal.
2. AC2: Test connection lists LBE's company.
3. AC3: One sales invoice, one receipt and one purchase invoice appear correctly in the copy company, and LBE's accountant signs off.
4. AC4: The daily sync runs for 3 days with no errors before going live on the real company.
