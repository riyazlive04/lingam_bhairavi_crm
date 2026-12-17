/**
 * Tally PC watch (ops container cron, every 5 minutes; see deploy/ops/crontab). Raises the "Tally PC is offline" alert
 * for the admin and accounts when the LBE Tally Connector has not checked in during office hours, and clears it when
 * it is back. Needs `Authorization: Bearer ${CRON_SECRET}`. Anything else gets 401. Maintainer: Sirah Digital.
 */
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { runTallyWatch } from "@/lib/agents/tally-connector";
import { cronAuthorized } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const db = await getDb();
    const r = await runTallyWatch(db);
    return NextResponse.json({ ok: true, raised: r.raised, resolved: r.resolved, ...(r.skipped ? { skipped: true } : {}) });
  } catch (err) {
    console.error("[cron/tally-watch] failed", err);
    return NextResponse.json({ ok: false, error: "Tally watch failed" }, { status: 500 });
  }
}
