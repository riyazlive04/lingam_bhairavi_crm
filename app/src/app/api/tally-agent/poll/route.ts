/**
 * LBE Tally Connector check-in (v6). No login: the connector's own key (Authorization: Bearer) is required.
 * GET from connectors before 1.2; POST from 1.2 on, with a status report and answers to commands in the body.
 * See src/lib/tally/agent.ts. Maintainer: Sirah Digital.
 */
import { after, NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handlePoll, pruneJobs, releaseRunLock, RELAY_BUDGET_MS } from "@/lib/tally/agent";
import { loadTallyConfig } from "@/lib/tally/config";
import { runTallySync } from "@/lib/tally/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function poll(req: NextRequest, payload: unknown) {
  const db = await getDb();
  const r = await handlePoll(db, {
    authorization: req.headers.get("authorization"),
    host: req.headers.get("x-connector-host"),
    version: req.headers.get("x-connector-version"),
    payload,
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
  // the PC is back: clear the offline alert now rather than at the next watch
  if (r.cameBack) after(async () => {
    try {
      const { runTallyWatch } = await import("@/lib/agents/tally-connector");
      await runTallyWatch(db);
    } catch (e) {
      console.error("[tally-agent] could not clear the offline alert", e);
    }
  });
  return NextResponse.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(req: NextRequest) {
  return poll(req, null);
}

export async function POST(req: NextRequest) {
  return poll(req, await req.json().catch(() => null));
}
