# Changelog

| Date | Feature | What | Commit |
|---|---|---|---|
| 2026-12-07 | build-docs | Plan for version 4 (pending items from the 2 Dec meeting) | with state-fire-rules |
| 2026-12-07 | state-fire-rules | State on surveys and rules (migration 0003); state rules shown next to NBC, owner picks where they differ; print/quote name both sources | see git log |
| 2026-12-07 | survey-attachments | Drawings and photos on a survey (migration 0004 `survey_files`, bytea, 4 MB / 15 files, magic-byte check, browser photo resize, auth download route, audit) | see git log |
| 2026-12-07 | training-videos | Six role training MP4s built from help captures (`scripts/make-videos.mjs`), Training videos section and per-role printable SOP in the Help centre; survey help captures refreshed | see git log |
| 2026-12-07 | tally-go-live | Client PDF "LB Tally integration requirements" + `scripts/doc-pdf.mjs`; Tally doc §7 corrected (no IP allow list on Vercel) | see git log |
| 2026-12-07 | expense-receipt-photo | Bill photos on expense vouchers (migration 0005 `expense_files`); shared `lib/attachments.ts`, `components/file-upload.tsx`, `components/attachment-list.tsx` (survey code moved onto them); new voucher opens itself; help, guides and engineer video updated | see git log |
