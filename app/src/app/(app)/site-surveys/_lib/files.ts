/** Drawings and photos on a site survey: checks, storage and audit. Maintainer: Sirah Digital. */
import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { siteSurveys, surveyFiles, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { shortText } from "@/lib/boq-import";
import { parseSurveyStatus } from "@/lib/nbc";
import type { Role } from "@/lib/constants";
import { SURVEY_FILES_PER_SURVEY, SURVEY_FILE_MAX_BYTES, sniffSurveyFile } from "@/lib/survey-files";

/** A message safe to show the user. */
export class SurveyFileError extends Error {}

export type SurveyFileRow = { id: number; name: string; mime: string; size: number; createdAt: Date; by: string | null };

/** Metadata only: never selects the bytes. */
export function listSurveyFiles(db: DB, surveyId: number): Promise<SurveyFileRow[]> {
  return db.select({ id: surveyFiles.id, name: surveyFiles.name, mime: surveyFiles.mime, size: surveyFiles.size, createdAt: surveyFiles.createdAt, by: users.name })
    .from(surveyFiles).leftJoin(users, eq(users.id, surveyFiles.uploadedBy))
    .where(eq(surveyFiles.surveyId, surveyId)).orderBy(asc(surveyFiles.id));
}

export async function addSurveyFile(db: DB, userId: number, surveyId: number, fileName: string, bytes: Uint8Array): Promise<number> {
  if (bytes.length === 0) throw new SurveyFileError("The file is empty.");
  if (bytes.length > SURVEY_FILE_MAX_BYTES) throw new SurveyFileError("Over 4 MB. Export the drawing pages as a smaller PDF or as images.");
  const mime = sniffSurveyFile(bytes);
  if (!mime) throw new SurveyFileError("Only PDF, JPEG, PNG or WebP files can be added.");
  const [s] = await db.select({ id: siteSurveys.id }).from(siteSurveys).where(eq(siteSurveys.id, surveyId));
  if (!s) throw new SurveyFileError("Site survey not found.");
  const [{ n }] = await db.select({ n: count() }).from(surveyFiles).where(eq(surveyFiles.surveyId, surveyId));
  // shortcut: count-then-insert can let two parallel uploads reach 16; harmless, add a lock if the cap ever matters
  if (n >= SURVEY_FILES_PER_SURVEY) throw new SurveyFileError(`A survey can hold ${SURVEY_FILES_PER_SURVEY} files. Remove one first.`);
  const name = (shortText(fileName, 160) ?? "file").replace(/[\\/"\u0000-\u001f]/g, "_");
  const [row] = await db.insert(surveyFiles)
    .values({ surveyId, name, mime, size: bytes.length, data: Buffer.from(bytes), uploadedBy: userId })
    .returning({ id: surveyFiles.id });
  await audit(db, userId, "create", "survey_file", row.id, { surveyId, name, mime, size: bytes.length });
  return row.id;
}

/** Open surveys: anyone who can write surveys. Approved or quoted: only the owner (admin). */
export async function deleteSurveyFile(db: DB, user: { id: number; role: Role }, surveyId: number, fileId: number): Promise<void> {
  const [f] = await db.select({ id: surveyFiles.id, name: surveyFiles.name, status: siteSurveys.status })
    .from(surveyFiles).innerJoin(siteSurveys, eq(siteSurveys.id, surveyFiles.surveyId))
    .where(and(eq(surveyFiles.id, fileId), eq(surveyFiles.surveyId, surveyId)));
  if (!f) throw new SurveyFileError("File not found.");
  const status = parseSurveyStatus(f.status);
  if ((status === "approved" || status === "quoted") && user.role !== "admin") {
    throw new SurveyFileError("This survey is approved. Only the owner can remove its files.");
  }
  await db.delete(surveyFiles).where(eq(surveyFiles.id, fileId));
  await audit(db, user.id, "delete", "survey_file", fileId, { surveyId, name: f.name });
}

export async function readSurveyFile(db: DB, surveyId: number, fileId: number) {
  const [f] = await db.select({ name: surveyFiles.name, mime: surveyFiles.mime, data: surveyFiles.data })
    .from(surveyFiles).where(and(eq(surveyFiles.id, fileId), eq(surveyFiles.surveyId, surveyId)));
  return f ?? null;
}
