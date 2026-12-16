"use server";
/** v6: the site engineer's sketch (and any drawing or photo) attached to the quotation / BOQ. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { quotations } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { AttachmentError } from "@/lib/attachments";
import { publicError } from "@/lib/errors";
import { canApproveTechBoq, canWrite } from "@/lib/rbac";
import { assertQuoteInScope } from "@/lib/record-scope-server";
import { addQuoteFile, deleteQuoteFile } from "./_lib/files";

const idSchema = z.coerce.number().int().positive();

async function allowed(quotationId: number) {
  const u = await getSession();
  if (!u) throw new AttachmentError("Please sign in again.");
  if (!canWrite(u.role, "quotations") && !canApproveTechBoq(u.role)) throw new AttachmentError("Only the site engineer, Sales, Operations or the owner can change the files.");
  const db = await getDb();
  const [q] = await db.select({ preparedBy: quotations.preparedBy }).from(quotations).where(eq(quotations.id, quotationId));
  if (!q) throw new AttachmentError("Quotation not found.");
  await assertQuoteInScope(q);
  return { u, db };
}
const refresh = (id: number) => { revalidatePath(`/tech-boq/${id}`); revalidatePath(`/quotations/${id}`); };

/** Called from the browser once per file (photos already resized), so each request stays under Vercel's 4.5 MB cap. */
export async function uploadQuoteFile(form: FormData): Promise<{ error?: string }> {
  try {
    const id = idSchema.parse(form.get("id"));
    const file = form.get("file");
    if (!(file instanceof File)) throw new AttachmentError("Choose a file to add.");
    const { u, db } = await allowed(id);
    await addQuoteFile(db, u.id, id, file.name, new Uint8Array(await file.arrayBuffer()));
    refresh(id);
    return {};
  } catch (e) {
    return { error: publicError(e, "The file could not be saved. Please try again.", [AttachmentError]) };
  }
}

export async function removeQuoteFile(form: FormData) {
  const id = idSchema.parse(form.get("id"));
  const fileId = idSchema.parse(form.get("fileId"));
  const back = String(form.get("back") ?? "") === "quote" ? `/quotations/${id}?tab=documents` : `/tech-boq/${id}`;
  let target: string;
  try {
    const { u, db } = await allowed(id);
    await deleteQuoteFile(db, u.id, id, fileId);
    refresh(id);
    target = `${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent("File removed")}`;
  } catch (e) {
    target = `${back}${back.includes("?") ? "&" : "?"}err=${encodeURIComponent(publicError(e, "Something went wrong. Please try again.", [AttachmentError]))}`;
  }
  redirect(target);
}
