import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { canRead } from "@/lib/rbac";
import { isImage } from "@/lib/survey-files";
import { readSurveyFile } from "../../../_lib/files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

/** GET /site-surveys/:id/files/:fileId → the stored drawing or photo. Images inline, PDFs as a download. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  // 404, not 403: do not reveal that the file exists
  if (!canRead(user.role, "surveys")) return notFound();
  const { id, fileId } = await params;
  const sid = Number(id), fid = Number(fileId);
  if (!Number.isInteger(sid) || sid <= 0 || !Number.isInteger(fid) || fid <= 0) return notFound();
  const f = await readSurveyFile(await getDb(), sid, fid);
  if (!f) return notFound();
  const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mime,
      "Content-Length": String(f.data.length),
      "Content-Disposition": `${isImage(f.mime) ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
