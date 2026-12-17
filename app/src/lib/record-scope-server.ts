/** Server-side record scope checks for actions that do not have the user at hand (see ./record-scope). */
import "server-only";
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { quotations } from "@/db/schema";
import { getSession } from "./auth";
import { canSeeLead, canSeeQuote, type QuoteOwner } from "./record-scope";

export const NOT_YOUR_QUOTE = "This quotation belongs to another salesperson";
export const NOT_YOUR_LEAD = "This lead belongs to another salesperson";

/** Throws (plain Error, safe for ?err=) when the signed-in salesperson does not own the quotation. */
export async function assertQuoteInScope(q: QuoteOwner): Promise<void> {
  const u = await getSession();
  if (u && !canSeeQuote(u, q)) throw new Error(NOT_YOUR_QUOTE);
}

/** True when the signed-in user may see / change the lead. */
export async function leadInScope(l: { ownerId: number | null; createdBy: number | null }): Promise<boolean> {
  const u = await getSession();
  return !u || canSeeLead(u, l);
}

/** True when the signed-in user may see the quotation with this id (false when it does not exist). */
export async function quoteIdInScope(db: DB, id: number): Promise<boolean> {
  const [q] = await db.select({ preparedBy: quotations.preparedBy, salespersonId: quotations.salespersonId }).from(quotations).where(eq(quotations.id, id)).limit(1);
  if (!q) return false;
  const u = await getSession();
  return !u || canSeeQuote(u, q);
}
