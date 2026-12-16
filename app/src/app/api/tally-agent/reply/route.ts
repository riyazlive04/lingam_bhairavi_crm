/**
 * LBE Tally Connector: Tally's answer to one relayed message (v6). No login: the connector's key is required.
 * While a sync is running the response carries the next message. Maintainer: Sirah Digital.
 */
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { handleReply } from "@/lib/tally/agent";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const db = await getDb();
  const r = await handleReply(db, { authorization: req.headers.get("authorization"), payload: await req.json().catch(() => null) });
  return NextResponse.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store" } });
}
