/**
 * LBE Tally Connector self-update (v1.2). The connector downloads the newest connector file here, with its own key
 * (Authorization: Bearer) filled in, plus this CRM's address, the sync direction and its Tally port (?port=).
 * No login: only the current connector key is accepted. Maintainer: Sirah Digital.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { keyMatches, loadAgentState } from "@/lib/tally/agent";
import { loadTallyConfig } from "@/lib/tally/config";
import { fillConnectorScript } from "@/lib/tally/connector";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** The connector template: from disk (self-hosted, public/ sits beside the server), else the static file this site serves. */
async function template(origin: string): Promise<string | null> {
  try {
    return await readFile(path.join(process.cwd(), "public", "tally-connector.ps1"), "utf8");
  } catch {
    try {
      const r = await fetch(new URL("/tally-connector.ps1", origin), { cache: "no-store" });
      return r.ok ? await r.text() : null;
    } catch {
      return null;
    }
  }
}

function crmOrigin(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return req.nextUrl.origin;
  const proto = req.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function GET(req: NextRequest) {
  const db = await getDb();
  const authorization = req.headers.get("authorization");
  const state = await loadAgentState(db);
  if (!keyMatches(state, authorization)) return NextResponse.json({ error: "This connector key is not valid" }, { status: 401 });
  const crmUrl = crmOrigin(req);
  const text = await template(crmUrl);
  if (!text) return NextResponse.json({ error: "The connector file is not available" }, { status: 503 });
  const key = /^Bearer\s+(\S+)$/.exec(authorization ?? "")![1];
  const port = Number(req.nextUrl.searchParams.get("port"));
  const readOnly = (await loadTallyConfig(db)).direction === "pull";
  const script = fillConnectorScript(text, { crmUrl, key, readOnly, tallyPort: Number.isFinite(port) ? port : null });
  return new NextResponse(script, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": "attachment; filename=LBE-Tally-Connector.ps1" },
  });
}
