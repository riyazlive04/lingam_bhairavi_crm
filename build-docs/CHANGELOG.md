# Changelog

| Date | Feature | What | Commit |
|---|---|---|---|
| 2026-12-07 | build-docs | Plan for version 4 (pending items from the 2 Dec meeting) | with state-fire-rules |
| 2026-12-07 | state-fire-rules | State on surveys and rules (migration 0003); state rules shown next to NBC, owner picks where they differ; print/quote name both sources | see git log |
| 2026-12-07 | survey-attachments | Drawings and photos on a survey (migration 0004 `survey_files`, bytea, 4 MB / 15 files, magic-byte check, browser photo resize, auth download route, audit) | see git log |
| 2026-12-07 | training-videos | Six role training MP4s built from help captures (`scripts/make-videos.mjs`), Training videos section and per-role printable SOP in the Help centre; survey help captures refreshed | see git log |
| 2026-12-07 | tally-go-live | Client PDF "LB Tally integration requirements" + `scripts/doc-pdf.mjs`; Tally doc §7 corrected (no IP allow list on Vercel) | see git log |
| 2026-12-07 | expense-receipt-photo | Bill photos on expense vouchers (migration 0005 `expense_files`); shared `lib/attachments.ts`, `components/file-upload.tsx`, `components/attachment-list.tsx` (survey code moved onto them); new voucher opens itself; help, guides and engineer video updated | see git log |
| 2026-12-07 | help-captures | Capture clip started at page top, so scrolled frames lost their top `scrollY` px (504 of 910 screenshots short, markers misplaced). Clip now starts at the scroll offset; the 20 topics used in the client report recaptured | see git log |
| 2026-12-07 | project-report | Client report with how-to screenshots (`docs/client/LB-CRM-project-report.md`); `scripts/doc-pdf.mjs` renders `<!-- help: id -->` and `<!-- videos -->` blocks | see git log |
| 2026-12-07 | form-submitters | Survey "Approve" never worked: hidden field `name="id"` shadows `form.id`, so React dropped the clicked button's `mode`. Renamed to `surveyId` / `poId` (PO save-and-send) / `voucherId` (voucher save-and-new). Alerts "Mark done", "Snooze", "Reopen" never worked: React renames a server-action `formAction` button, so its value was lost → ids bound with `.bind`, still validated | see git log |
| 2026-12-07 | price-feed (REQ-005) | A price typed on the item page or a vendor's quoted rate now becomes the item's latest cost for new quotations (`recordLatestCost`, newest date wins, same rule as posted purchase bills). Before, a typed price was ignored once any purchase bill existed | see git log |
| 2026-12-07 | reports | `marginOf` gave +11,346 % on a month of only credit notes (negative sales); now 0 when sales are nil or negative | see git log |
| 2026-12-07 | receivables-net (REQ-053) | Dashboard Receivables tile shows net due (as the receivables page), not gross. Dunning emails deduct open credit notes and unapplied advances and are skipped when credits cover the overdue amount | see git log |
| 2026-12-07 | returns-gst (REQ-049, BR-17) | Credit / debit note GST could be lowered (0 % on an 18 % line saved 6,000 instead of 7,080). GST now always comes from the original line on the server; the editor shows it read-only | see git log |
| 2026-12-07 | quote-approval (REQ-045/047) | A quantified line with no supply or erection price now needs owner approval (Below margin mode). Before, an imported BOQ row left at 0.00 went into a sent quote with no approval | see git log |
| 2026-12-07 | stale-price (REQ-046) | A list price on a fast-moving item (never bought) now shows "Stale, not checked" on quote lines and in BOQ import, and counts in the quote's stale callout (`isLineCostStale`, one rule for all three screens) | see git log |
| 2026-12-07 | po-prefill (REQ-048) | "Create vendor PO" from a customer order now re-buys goods the customer returned (replacement pending); before it said "nothing left to buy" | see git log |
| 2026-12-07 | purchase-advisor (REQ-064) | Reason text "Only vendor with a price on the last price" → "Only vendor with a price on record"; "Cheapest on the last price" → "Cheapest by last price" | see git log |
| 2026-12-07 | state-fire-rules (REQ-068, AC4) | A Tamil Nadu survey with no TN rows loaded now shows the info check "No TN Fire Act rules loaded yet. NBC only: check the TN Fire Act by hand." (other states stay NBC only, AC3). The old test pinned the opposite of AC4 and was corrected | see git log |
| 2026-12-07 | security-check (REQ-063) | Security page said the report email was "Sent" while SMTP is off and it was only logged; now "Logged only" with a hint until email is set up | see git log |
