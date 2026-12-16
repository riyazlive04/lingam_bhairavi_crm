/**
 * LBE Tally Connector check-in (v6). No login: the connector's own key (Authorization: Bearer) is required.
 * See src/lib/tally/agent.ts. Maintainer: Sirah Digital.
 */
import { after, NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handlePoll, pruneJobs, releaseRunLock, RELAY_BUDGET_MS } from "@/lib/tally/agent";
import { loadTallyConfig } from "@/lib/tally/config";
import { runTallySync } from "@/lib/tally/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const db = await getDb();
  const r = await handlePoll(db, {
    authorization: req.headers.get("authorization"),
    host: req.headers.get("x-connector-host"),
    version: req.headers.get("x-connector-version"),
    loadConfig: () => loadTallyConfig(db),
    // the run continues after this answer is sent, so the connector can come straight back for its messages
    startRun: (trigger, userId) => after(async () => {
      try {
        await runTallySync(db, { trigger, userId, budgetMs: RELAY_BUDGET_MS });
        await pruneJobs(db);
      } catch (e) {
        console.error("[tally-agent] run failed", e);
      } finally {
        await releaseRunLock(db);
      }
    }),
  });
  return NextResponse.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store" } });
}
