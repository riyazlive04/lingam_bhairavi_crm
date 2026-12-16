/**
 * GET /integrations/tally/runs/:id/backup: the backup kept with one Tally sync run, as a JSON file. Maintainer: Sirah Digital.
 * Only runs from before the one-way sync (16 Dec 2026), when the CRM sent bills to Tally, carry a backup. The page no
 * longer links here; the route stays so those old backups can still be downloaded by address.
 */
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { tallySyncRuns } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { canRead } from "@/lib/rbac";
import type { SyncCounts } from "@/lib/tally/sync";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  if (!canRead(user.role, "integrations")) return new Response("Forbidden", { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [run] = await db.select().from(tallySyncRuns).where(eq(tallySyncRuns.id, id));
  const snapshot = (run?.counts as Partial<SyncCounts> | undefined)?.snapshot;
  if (!run || !snapshot) return new Response("This run has no backup", { status: 404 });
  const body = JSON.stringify({
    run: { id: run.id, trigger: run.trigger, startedAt: run.startedAt, finishedAt: run.finishedAt, status: run.status, summary: run.summary },
    backup: snapshot,
  }, null, 2);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="tally-backup-run-${run.id}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
