/**
 * v5 record scope (Quotation Reference Pack, "Sales: assigned leads ... Enforce permissions on server").
 * A salesperson sees and changes only their own leads, quotations and follow-ups. Admin, operations,
 * coordinator, accounts and purchase keep the whole book (their module access is still checked by rbac).
 *
 * Ownership as stored today:
 * - quotation: quotations.prepared_by (set to the creator; revisions and duplicates go to whoever made them), and
 *   v9: quotations.salesperson_id (the salesperson picked on the quote). Either one makes it the salesperson's own;
 *   a quote with neither (an engineer's BOQ) is open to every salesperson
 * - lead: leads.owner_id, or leads.created_by while the lead has no owner
 * - follow-up: through its quotation
 * Maintainer: Sirah Digital.
 */
import { and, eq, isNull, or, type SQL } from "drizzle-orm";
import { leads, quotations } from "@/db/schema";
import type { Role } from "./constants";

type Who = { id: number; role: Role };

/** Roles limited to their own records. */
export const isOwnRecordsOnly = (role: Role | undefined) => role === "sales";

/** Extra WHERE for quotation lists (undefined = no limit). Follow-up lists join quotations and use the same scope. */
export function quoteScope(user: Who): SQL | undefined {
  return isOwnRecordsOnly(user.role)
    ? or(eq(quotations.preparedBy, user.id), eq(quotations.salespersonId, user.id), and(isNull(quotations.preparedBy), isNull(quotations.salespersonId))) // v6: unassigned (engineer's BOQ) visible to all Sales
    : undefined;
}

/** Extra WHERE for lead lists (undefined = no limit). */
export function leadScope(user: Who): SQL | undefined {
  return isOwnRecordsOnly(user.role) ? or(eq(leads.ownerId, user.id), and(isNull(leads.ownerId), eq(leads.createdBy, user.id))) : undefined;
}

/** The quotation fields that decide who owns it (select both whenever a quote is checked). */
export type QuoteOwner = { preparedBy: number | null; salespersonId: number | null };

export function canSeeQuote(user: Who, q: QuoteOwner): boolean {
  if (!isOwnRecordsOnly(user.role)) return true;
  if (q.preparedBy === user.id || q.salespersonId === user.id) return true;
  return q.preparedBy == null && q.salespersonId == null;
}

export function canSeeLead(user: Who, l: { ownerId: number | null; createdBy: number | null }): boolean {
  if (!isOwnRecordsOnly(user.role)) return true;
  return l.ownerId === user.id || (l.ownerId == null && l.createdBy === user.id);
}
