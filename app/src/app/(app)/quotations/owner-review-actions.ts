"use server";
/**
 * Checks behind the owner's "Approve anyway?" popup (owner meeting 17 Dec 2026). They only return the warnings for the
 * decision about to be made; the approve actions check again and save the confirmed warnings. Owner only: for anyone
 * else they return no warnings (and the actions refuse non-owners separately). Maintainer: Sirah Digital.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { quotationNegotiations, quotations } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { ownerReviewFor } from "@/lib/price-controls-server";
import { assertQuoteInScope } from "@/lib/record-scope-server";

const idSchema = z.coerce.number().int().positive();
const none = { warnings: [] as string[] };

async function ownerQuote(form: FormData) {
  const user = await requireWrite("quotations", "quotations");
  if (user.role !== "admin") return null;
  const id = idSchema.safeParse(form.get("id"));
  if (!id.success) return null;
  const db = await getDb();
  const [q] = await db.select().from(quotations).where(eq(quotations.id, id.data));
  if (!q) return null;
  await assertQuoteInScope(q);
  return { db, q };
}

/** Warnings for approving the quotation as it stands. */
export async function checkQuoteApproval(form: FormData): Promise<{ warnings: string[] }> {
  try {
    const r = await ownerQuote(form);
    if (!r) return none;
    return { warnings: (await ownerReviewFor(r.db, r.q)).warnings };
  } catch {
    return none;
  }
}

/** Warnings for the owner approving a discount request (negotiationId) or giving a discount (discountPct). */
export async function checkDiscountApproval(form: FormData): Promise<{ warnings: string[] }> {
  try {
    const r = await ownerQuote(form);
    if (!r) return none;
    let pct = Number(form.get("discountPct"));
    const negId = idSchema.safeParse(form.get("negotiationId"));
    if (negId.success) {
      const [n] = await r.db.select().from(quotationNegotiations).where(eq(quotationNegotiations.id, negId.data));
      if (!n || n.quotationId !== r.q.id) return none;
      pct = n.discountPct;
    }
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) return none;
    return { warnings: (await ownerReviewFor(r.db, r.q, pct)).warnings };
  } catch {
    return none;
  }
}
