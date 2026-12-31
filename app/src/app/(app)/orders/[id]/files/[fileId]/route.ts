import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { salesOrders } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { canRead } from "@/lib/rbac";
import { orderScope } from "@/lib/record-scope";
import { fileResponse } from "@/lib/attachments";
import { readOrderFile } from "../../../_lib/files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

/** GET /orders/:id/files/:fileId → the customer's PO copy. Images inline, PDFs as a download. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  // 404, not 403: do not reveal that the file exists
  if (!canRead(user, "orders")) return notFound();
  const { id, fileId } = await params;
  const oid = Number(id), fid = Number(fileId);
  if (!Number.isInteger(oid) || oid <= 0 || !Number.isInteger(fid) || fid <= 0) return notFound();
  const db = await getDb();
  const [o] = await db.select({ id: salesOrders.id }).from(salesOrders).where(and(eq(salesOrders.id, oid), orderScope(user)));
  if (!o) return notFound();
  const f = await readOrderFile(db, oid, fid);
  return f ? fileResponse(f) : notFound();
}
