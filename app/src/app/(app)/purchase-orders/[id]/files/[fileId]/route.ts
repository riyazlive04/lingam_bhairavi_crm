import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { canRead } from "@/lib/rbac";
import { fileResponse } from "@/lib/attachments";
import { readPoFile } from "../../../_lib/files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

/** GET /purchase-orders/:id/files/:fileId → the stored vendor document. Images inline, PDFs as a download. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  // 404, not 403: do not reveal that the file exists
  if (!canRead(user.role, "purchaseOrders")) return notFound();
  const { id, fileId } = await params;
  const pid = Number(id), fid = Number(fileId);
  if (!Number.isInteger(pid) || pid <= 0 || !Number.isInteger(fid) || fid <= 0) return notFound();
  const f = await readPoFile(await getDb(), pid, fid);
  return f ? fileResponse(f) : notFound();
}
