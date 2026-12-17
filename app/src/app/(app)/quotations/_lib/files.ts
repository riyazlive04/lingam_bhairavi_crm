/** v6: sketches, drawings and photos on a quotation / BOQ: checks, storage and audit. Maintainer: Sirah Digital. */
import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { quotationFiles, quotations, siteSurveys, surveyFiles, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { AttachmentError, checkUpload, cleanFileName } from "@/lib/attachments";

export const QUOTE_FILES_PER_QUOTE = 15;
export type QuoteFileRow = { id: number; name: string; mime: string; size: number; createdAt: Date; by: string | null };

/** Metadata only: never selects the bytes. */
export function listQuoteFiles(db: DB, quotationId: number): Promise<QuoteFileRow[]> {
  return db.select({ id: quotationFiles.id, name: quotationFiles.name, mime: quotationFiles.mime, size: quotationFiles.size, createdAt: quotationFiles.createdAt, by: users.name })
    .from(quotationFiles).leftJoin(users, eq(users.id, quotationFiles.uploadedBy))
    .where(eq(quotationFiles.quotationId, quotationId)).orderBy(asc(quotationFiles.id));
}

/** Drawings and photos from the site survey this quotation was made from (read only here). */
export async function listSurveyFilesForQuote(db: DB, quotationId: number): Promise<{ surveyId: number; files: QuoteFileRow[] } | null> {
  const [s] = await db.select({ id: siteSurveys.id }).from(siteSurveys).where(eq(siteSurveys.quotationId, quotationId)).limit(1);
  if (!s) return null;
  const files = await db.select({ id: surveyFiles.id, name: surveyFiles.name, mime: surveyFiles.mime, size: surveyFiles.size, createdAt: surveyFiles.createdAt, by: users.name })
    .from(surveyFiles).leftJoin(users, eq(users.id, surveyFiles.uploadedBy)).where(eq(surveyFiles.surveyId, s.id)).orderBy(asc(surveyFiles.id));
  return { surveyId: s.id, files };
}

export async function addQuoteFile(db: DB, userId: number, quotationId: number, fileName: string, bytes: Uint8Array): Promise<number> {
  const mime = checkUpload(bytes, { cad: true });
  const [q] = await db.select({ id: quotations.id }).from(quotations).where(eq(quotations.id, quotationId));
  if (!q) throw new AttachmentError("Quotation not found.");
  const [{ n }] = await db.select({ n: count() }).from(quotationFiles).where(eq(quotationFiles.quotationId, quotationId));
  if (n >= QUOTE_FILES_PER_QUOTE) throw new AttachmentError(`A quotation can hold ${QUOTE_FILES_PER_QUOTE} files. Remove one first.`);
  const name = cleanFileName(fileName);
  const [row] = await db.insert(quotationFiles).values({ quotationId, name, mime, size: bytes.length, data: Buffer.from(bytes), uploadedBy: userId })
    .returning({ id: quotationFiles.id });
  await audit(db, userId, "create", "quotation_file", row.id, { quotationId, name, mime, size: bytes.length });
  return row.id;
}

export async function deleteQuoteFile(db: DB, userId: number, quotationId: number, fileId: number): Promise<void> {
  const [f] = await db.select({ id: quotationFiles.id, name: quotationFiles.name }).from(quotationFiles)
    .where(and(eq(quotationFiles.id, fileId), eq(quotationFiles.quotationId, quotationId)));
  if (!f) throw new AttachmentError("File not found.");
  await db.delete(quotationFiles).where(eq(quotationFiles.id, fileId));
  await audit(db, userId, "delete", "quotation_file", fileId, { quotationId, name: f.name });
}

export async function readQuoteFile(db: DB, quotationId: number, fileId: number) {
  const [f] = await db.select({ name: quotationFiles.name, mime: quotationFiles.mime, data: quotationFiles.data })
    .from(quotationFiles).where(and(eq(quotationFiles.id, fileId), eq(quotationFiles.quotationId, quotationId)));
  return f ?? null;
}

/** v6: a won or lost quotation's sketches are part of the record: no new files, and only the owner (admin) may remove one. */
export function quoteFilesLocked(status: string): boolean {
  return status === "won" || status === "lost";
}
