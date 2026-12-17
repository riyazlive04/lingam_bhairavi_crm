/**
 * Agent run, twice a day at 08:00 and 17:00 IST (deploy/ops/crontab on the VPS).
 * Vercel sends `Authorization: Bearer ${CRON_SECRET}`. Anything else gets 401.
 */
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { runAgents } from "@/lib/agents";
import { cronAuthorized } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await getDb();
    const result = await runAgents(db, { trigger: "cron" });
    // Daily Tally sync (v3). Isolated so it can never change the agent result above.
    let tally: { status: string; summary: string } | null = null;
    try {
      const { loadTallyConfig } = await import("@/lib/tally/config");
      const tcfg = await loadTallyConfig(db);
      if (tcfg.enabled && tcfg.mode === "agent") {
        // v6: Tally on an office PC. The connector runs the daily sync at its next check-in
        const { requestAgentRun } = await import("@/lib/tally/agent");
        await requestAgentRun(db, "cron", null);
        tally = { status: "ok", summary: "Daily sync handed to the Tally PC" };
      } else if (tcfg.enabled) {
        const { runTallySync } = await import("@/lib/tally/sync");
        const t = await runTallySync(db, { trigger: "cron", budgetMs: 30_000 });
        tally = { status: t.status, summary: t.summary };
      }
    } catch (e) {
      console.error("[cron/agents] tally sync failed", e);
      tally = { status: "error", summary: "Tally sync failed" };
    }
    return NextResponse.json({ ok: result.totals.errors === 0, ...result, tally });
  } catch (err) {
    console.error("[cron/agents] failed", err);
    return NextResponse.json({ ok: false, error: "Agent run failed" }, { status: 500 });
  }
}
