/**
 * 30-minute Tally sync (v6 one-way, Tally → CRM). Maintainer: Sirah Digital.
 *
 * Called by a Windows scheduled task on the office Tally PC (see docs/integrations/tally-office-pc-setup.md) every
 * 30 minutes from 9 AM to 8 PM, with `Authorization: Bearer ${TALLY_SYNC_SECRET}`. Anything else gets 401, and so does
 * every request while TALLY_SYNC_SECRET is not set. The login middleware lets this path through; the secret is the gate.
 *
 * Outside office hours (09:00 to 20:00 IST, with 5 minutes of grace for a PC clock that is a little off) it answers
 * { skipped } without touching Tally, unless ?force=1. It reads only what changed in Tally since the last run
 * ("changes" scope); the daily 8 AM cron does the full check. Error details are logged, never returned.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { loadTallyConfig } from "@/lib/tally/config";
import { runTallySync } from "@/lib/tally/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest) {
  const secret = process.env.TALLY_SYNC_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

const OPEN_MIN = 9 * 60, CLOSE_MIN = 20 * 60, GRACE_MIN = 5;

/** True between 08:55 and 20:05 India time (IST has no daylight saving: UTC + 5:30). */
function inOfficeHours(now: Date): boolean {
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return minutes >= OPEN_MIN - GRACE_MIN && minutes <= CLOSE_MIN + GRACE_MIN;
}

async function handle(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const force = req.nextUrl.searchParams.get("force") === "1";
    if (!force && !inOfficeHours(new Date())) return NextResponse.json({ ok: true, skipped: "outside office hours" });
    const db = await getDb();
    if (!(await loadTallyConfig(db)).enabled) return NextResponse.json({ ok: true, skipped: "Tally sync is turned off in the CRM settings" });
    const r = await runTallySync(db, { trigger: "schedule", budgetMs: 45_000 });
    return NextResponse.json({ ok: r.status !== "error", status: r.status, summary: r.summary, runId: r.runId });
  } catch (err) {
    console.error("[tally/pull] failed", err);
    return NextResponse.json({ ok: false, error: "Tally sync failed" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
