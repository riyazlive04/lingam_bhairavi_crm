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
 * - v10 customer order, for the site engineer only: through its quotation, see engineerOrderScope
 * Maintainer: Sirah Digital.
 */
import { and, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { auditLog, leads, quotations, salesOrders } from "@/db/schema";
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

/**
 * v10 (client, 26 Dec 2026: "PO lines to deliver ... should show only his hydrant orders, which BOQ he created").
 * The site engineer sees only the customer orders won from a technical BOQ he created. Chain: the order's quotation
 * (sales_orders.quotation_id) is that BOQ or one of its revisions (same company and base number, "-R<n>" stripped).
 * "Created" is the audit "create quotation" row with his user id: that row is written when he builds the BOQ from a
 * site survey (quotations.prepared_by holds the lead's salesperson there, not the engineer). Orders without a
 * quotation (a PO punched directly) are never his.
 */
export function engineerOrderScope(userId: number): SQL {
  return sql`exists (select 1 from ${quotations} oq
    join ${auditLog} a on a.entity_type = 'quotation' and a.action = 'create' and a.user_id = ${userId}
    join ${quotations} bq on bq.id = a.entity_id and bq.company = oq.company
    where oq.id = ${salesOrders.quotationId}
      and regexp_replace(oq.number, '-R[0-9]+$', '') = regexp_replace(bq.number, '-R[0-9]+$', ''))`;
}

/** Roles that see only their own customer orders (v10: the site engineer). */
export const isOwnOrdersOnly = (role: Role | undefined) => role === "engineer";

/** Extra WHERE for any query over sales_orders (undefined = no limit). Other roles keep every order rbac lets them read. */
export function orderScope(user: Who): SQL | undefined {
  return isOwnOrdersOnly(user.role) ? engineerOrderScope(user.id) : undefined;
}
