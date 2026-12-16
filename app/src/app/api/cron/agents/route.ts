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
  const startedAt = Date.now();
  try {
    const db = await getDb();
    const result = await runAgents(db, { trigger: "cron" });
    // Daily Tally sync (v3; v6: the "full" one-way check, including deletions). Isolated so it can never change the
    // agent result above. The 30-minute runs come from /api/integrations/tally/pull.
    let tally: { status: string; summary: string } | null = null;
    try {
      const { loadTallyConfig } = await import("@/lib/tally/config");
      if ((await loadTallyConfig(db)).enabled) {
        const { runTallySync } = await import("@/lib/tally/sync");
        // the function stops at 60 s (maxDuration): give Tally what the agents left, up to 40 s, keeping 8 s to save
        // the run; whatever does not fit is picked up by the next 30-minute run
        const budgetMs = Math.min(40_000, 52_000 - (Date.now() - startedAt));
        const t = budgetMs >= 8_000
          ? await runTallySync(db, { trigger: "cron", budgetMs })
          : { status: "ok", summary: "Skipped: the agents used most of the time; the next 30-minute run catches up" };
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
