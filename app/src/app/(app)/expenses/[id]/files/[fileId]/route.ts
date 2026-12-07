import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { fileResponse } from "@/lib/attachments";
import { readExpenseFile } from "../../../_lib/files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

/** GET /expenses/:id/files/:fileId → a bill photo. Approvers and the voucher's owner only; anyone else gets 404. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  const { id, fileId } = await params;
  const eid = Number(id), fid = Number(fileId);
  if (!Number.isInteger(eid) || eid <= 0 || !Number.isInteger(fid) || fid <= 0) return notFound();
  const f = await readExpenseFile(await getDb(), user, eid, fid);
  return f ? fileResponse(f) : notFound();
}
