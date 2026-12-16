/**
 * Daily agent run (Vercel Cron, 02:30 UTC = 08:00 IST; see vercel.json).
 * Vercel sends `Authorization: Bearer ${CRON_SECRET}`. Anything else gets 401.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { runAgents } from "@/lib/agents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
