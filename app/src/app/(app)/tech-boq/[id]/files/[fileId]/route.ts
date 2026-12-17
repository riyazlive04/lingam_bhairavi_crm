import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { quotations } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { canReadTechBoq } from "@/lib/rbac";
import { canSeeQuote } from "@/lib/record-scope";
import { fileResponse } from "@/lib/attachments";
import { readQuoteFile } from "../../../../quotations/_lib/files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

/** GET /tech-boq/:id/files/:fileId → a sketch, drawing or photo on the quotation (engineer and quotation readers). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  if (!canReadTechBoq(user)) return notFound();
  const { id, fileId } = await params;
  const qid = Number(id), fid = Number(fileId);
  if (!Number.isInteger(qid) || qid <= 0 || !Number.isInteger(fid) || fid <= 0) return notFound();
  const db = await getDb();
  const [q] = await db.select({ preparedBy: quotations.preparedBy, salespersonId: quotations.salespersonId }).from(quotations).where(eq(quotations.id, qid));
  if (!q || !canSeeQuote(user, q)) return notFound();
  const f = await readQuoteFile(db, qid, fid);
  return f ? fileResponse(f) : notFound();
}
