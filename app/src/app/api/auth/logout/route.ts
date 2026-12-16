import { NextResponse, type NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

export const runtime = "nodejs";

/** Signs out: clears the cookies and (v6) bumps the user's session version, so a copied token stops working too. */
export async function POST(req: NextRequest) {
  const token = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (token) {
    const db = await getDb();
    await db.update(users).set({ sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, token.id));
  }
  const res = NextResponse.redirect(new URL("/login", req.url), 303);
  res.cookies.delete(SESSION_COOKIE);
  res.cookies.delete("lbe_digest");
  return res;
}
