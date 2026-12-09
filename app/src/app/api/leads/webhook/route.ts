/**
 * Enquiry webhook: the website form (or a phone system) posts a lead here. See docs/LEADS_WEBHOOK.md.
 * Sender must send `Authorization: Bearer ${LEADS_WEBHOOK_SECRET}`. Anything else gets 401.
 */
import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { captureLead } from "@/app/(app)/leads/_lib/capture";
import { UserError, errMsg } from "@/app/(app)/projects/_lib/forms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(req: NextRequest) {
  const secret = process.env.LEADS_WEBHOOK_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function readBody(req: NextRequest): Promise<unknown> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    return Object.fromEntries(await req.formData());
  }
  return req.json();
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: unknown;
  try {
    body = await readBody(req);
  } catch {
    return NextResponse.json({ error: "Body must be JSON or a form" }, { status: 400 });
  }
  try {
    const db = await getDb();
    const lead = await captureLead(db, body, "webhook");
    revalidatePath("/leads");
    return NextResponse.json({ ok: true, ...lead }, { status: 201 });
  } catch (e) {
    if (e instanceof z.ZodError || e instanceof UserError) return NextResponse.json({ error: errMsg(e) }, { status: 400 });
    console.error("[leads/webhook] failed", e);
    return NextResponse.json({ error: "Could not save the enquiry" }, { status: 500 });
  }
}
