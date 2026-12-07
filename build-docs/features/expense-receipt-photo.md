# Feature: Receipt photo on an expense voucher (REQ-037)

## Purpose
REQ-037 (20 Nov) asked for a receipt photo on expense vouchers; only a bill number was built. Site engineers hand paper bills to accounts later, and accounts approve without seeing the bill.

## Architecture
- **Table** `expense_files` (additive migration 0005): same shape as `survey_files` (id, expense_id, name, mime, size, data bytea, uploaded_by, created_at), index on expense_id. Up to 5 files per voucher, 4 MB each.
- **Shared with survey attachments** (no copy): `lib/attachments.ts` (was `lib/survey-files.ts`: limits, magic-byte sniff, `checkUpload`, `AttachmentError`), `components/file-upload.tsx` (was the survey upload: browser photo resize, one file per request), `components/attachment-list.tsx` (thumbnails, open, remove).
- **Server** `expenses/_lib/files.ts`: list (metadata only), add, delete, read; actions `uploadExpenseFile`, `removeExpenseFile`; `deleteExpense` deletes the voucher's files in the same transaction.
- **Download** `GET /expenses/[id]/files/[fileId]`: session, and the same rule as the voucher page (approver, or the voucher's owner); otherwise 404.
- **UI**: "Bill photos" card on the voucher page. A new voucher (not "save and add another") now opens the voucher page with "Add a photo of the bill" instead of the list.

## Who can do what
| Action | Rule (same as editing the voucher) |
|---|---|
| View / open | Admin and accounts (approvers), or the voucher's owner |
| Add, remove | Voucher awaiting approval, and the owner or admin |

## Impact map
| Touches | Risk |
|---|---|
| `db/schema.ts`, `drizzle/0005_*`, `migrations.generated.ts` | Additive only |
| `lib/survey-files.ts` → `lib/attachments.ts`; survey `_lib/files.ts`, survey page, survey upload component | Rename must not change survey behaviour: survey-attachments tests rerun |
| `expenses/actions.ts` (`saveExpense` redirect, `deleteExpense`) | New-voucher redirect changes; delete must remove files |
| `expenses/[id]/page.tsx` | Page must not load file bytes |
| Help: `expenses-submit-voucher` topic, `docs/user-guides/site-engineer.md` ("not yet" answer) | Text only; capture refresh |

## Edge cases
- Wrong type (renamed .exe), empty file, over 4 MB after resize → refused with a message; nothing stored.
- Sixth file → refused.
- Approved or rejected voucher → no add or remove (record is final), photos stay viewable.
- Another engineer's voucher → 404 on the file URL, no card shown.
- File id from another voucher → 404.
- Voucher deleted → its files deleted in the same transaction.

## Acceptance criteria
1. AC1: The owner adds a bill photo to a pending voucher; it is listed with a thumbnail and opens.
2. AC2: After saving a new voucher the voucher page opens with the add-photo button.
3. AC3: A renamed .exe, an empty file and a sixth file are refused.
4. AC4: Another non-approver user gets 404 on the file URL; accounts can open it; logged out goes to login.
5. AC5: Approved voucher: no add or remove, even for the owner.
6. AC6: Deleting the voucher deletes its files. Add, remove and delete are in the audit log.
7. AC7: Survey attachment tests still pass after the shared-code move.
