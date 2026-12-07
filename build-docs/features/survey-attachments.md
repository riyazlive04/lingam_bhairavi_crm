# Feature: Drawings and photos on a site survey

## Purpose
Rajagopal reviews surveys from building drawings and site photos (30 Nov [41:40, 45:50]). Today they arrive on WhatsApp, separate from the survey, so the review loses context.

## Architecture
- **Storage:** a new table `survey_files` (id, survey_id, name, mime, size, data `bytea`, uploaded_by, created_at), in an additive migration. Files live in Postgres, so this works on both Vercel+Neon and a VPS with no new service.
  - `shortcut: files are stored in Postgres, capped at 4 MB each; move to object storage (Vercel Blob / S3) if total size passes ~300 MB or drawings need to be larger.`
- **Upload:** a server action on the survey page. Phone photos are resized in the browser (longest side 2000 px, JPEG) before upload, so they fit under the cap.
- **Download:** route `GET /site-surveys/[id]/files/[fileId]` requires a session and the same role check as the survey page. It sends the stored MIME type with `nosniff`, shows images inline, and sends PDFs as downloads.
- **UI:** an "Drawings & photos" card on the survey page (list, upload, delete) and a thumbnail strip on the review screen.

## Impact map
| Touches | Risk |
|---|---|
| `db/schema.ts`, migration 0004, `migrations.generated.ts` | DB size on Neon (free tier 0.5 GB) |
| `site-surveys/[id]/page.tsx`, new `_components/survey-files.tsx`, `actions.ts` | Survey page load must not pull file bytes (list metadata only) |
| New route handler | Auth and RBAC bypass if done wrong; covered by a test |
| `next.config.ts` | Body limit is already 8 MB; Vercel caps requests at 4.5 MB, hence the 4 MB file cap |
| Audit log | Upload and delete are logged |

## Edge cases and failure modes
- Wrong type: the content's magic bytes are checked (PDF / JPEG / PNG / WebP), not the file extension. Anything else is rejected.
- Over 4 MB after resizing (for example a big PDF) → a clear message: "Over 4 MB. Export the drawing pages as a smaller PDF or as images."
- More than 15 files on one survey → rejected.
- An empty file or a duplicate name → rejected or auto-renamed.
- Upload fails on a bad network → no partial row (single insert), and the user is told to retry.
- A user without access to the survey → 404 on download (doesn't reveal that the file exists).
- Deleting a survey deletes its files.
- An approved survey: files can still be added (evidence), but deleting needs the owner/admin role.

## Acceptance criteria
1. AC1: Upload a PDF ≤ 4 MB and a phone photo; both are listed with name and size.
2. AC2: A 6 MB photo is resized in the browser and uploads successfully.
3. AC3: A `.exe` renamed to `.pdf` is rejected.
4. AC4: A user of a role without survey access gets 404 on the file URL; a logged-out user is redirected to login.
5. AC5: The survey page HTML doesn't contain file bytes, and its load time is unchanged.
6. AC6: Upload and delete are written to the audit log.
