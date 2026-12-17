/**
 * Evening report email (ops container cron, every 15 minutes from 17:00 to 23:45 IST; see deploy/ops/crontab).
 * Sends today's Owner's report once a day after the time chosen on Settings, only when it is switched on there.
 * Needs `Authorization: Bearer ${CRON_SECRET}`. Anything else gets 401.
 */
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { cronAuthorized } from "@/lib/cron-auth";
import { runEveningReport } from "@/lib/evening-report-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // The training copy has no email (docker-compose app-train)
  if (process.env.TRAINING_MODE === "1") return NextResponse.json({ ok: true, sent: false, note: "Training copy, no email" });
  try {
    const db = await getDb();
    const result = await runEveningReport(db);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[cron/evening-report] failed", err);
    return NextResponse.json({ ok: false, error: "Evening report failed" }, { status: 500 });
  }
}
