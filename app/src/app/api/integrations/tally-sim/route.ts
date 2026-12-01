/**
 * Demo Tally server. Maintainer: Sirah Digital.
 *
 * Accepts the same XML a real Tally HTTP server accepts and answers in Tally's format (see lib/tally/simulator.ts).
 * Protected three ways:
 *   1. The edge middleware already requires a signed-in session for /api/integrations/*.
 *   2. It answers only while the Tally settings are in demo mode.
 *   3. It needs the header X-Tally-Sim-Token, a server-side token derived from AUTH_SECRET (never sent to browsers).
 * The sync engine in demo mode calls the same simulator in-process, so it needs no network settings.
 */
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { checkSimulatorToken, loadTallyConfig } from "@/lib/tally/config";
import { simulateTally, simulatorLog } from "@/lib/tally/simulator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 512 * 1024;

async function guard(req: NextRequest): Promise<NextResponse | null> {
  if (!checkSimulatorToken(req.headers.get("x-tally-sim-token"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getDb();
  const cfg = await loadTallyConfig(db);
  if (cfg.mode !== "demo") return NextResponse.json({ error: "The demo Tally is off because Tally sync is in live mode" }, { status: 403 });
  return null;
}

export async function POST(req: NextRequest) {
  const denied = await guard(req);
  if (denied) return denied;
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) return NextResponse.json({ error: "Request too large" }, { status: 413 });
  const xml = await req.text();
  if (xml.length > MAX_BODY) return NextResponse.json({ error: "Request too large" }, { status: 413 });
  const reply = await simulateTally(await getDb(), xml);
  return new NextResponse(reply, { status: 200, headers: { "Content-Type": "text/xml; charset=utf-8", "Cache-Control": "no-store" } });
}

/** Recent requests the demo Tally received (in memory only). */
export async function GET(req: NextRequest) {
  const denied = await guard(req);
  if (denied) return denied;
  return NextResponse.json({ log: simulatorLog() });
}
