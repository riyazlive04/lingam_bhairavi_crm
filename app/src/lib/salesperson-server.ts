/** v9 salesperson: database helpers (lists for the select, defaults, form check, one-off backfill). See ./salesperson. */
import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { proformaInvoices, quotations, salesInvoices, salesOrders, users } from "@/db/schema";
import { SALESPERSON_ROLES, salespersonFromForm } from "./salesperson";

export type SalespersonOption = { id: number; name: string };

/**
 * Active Sales and Owner users for the Salesperson select. `keep` adds the one already on the document even when that
 * person is now inactive or in another role, so editing never drops it silently.
 */
export async function salespersonOptions(db: DB, keep?: number | null): Promise<SalespersonOption[]> {
  const rows = await db.select({ id: users.id, name: users.name }).from(users)
    .where(keep ? or(and(eq(users.active, true), inArray(users.role, SALESPERSON_ROLES)), eq(users.id, keep)) : and(eq(users.active, true), inArray(users.role, SALESPERSON_ROLES)))
    .orderBy(asc(users.name));
  return rows;
}

/** Everyone who is or was a salesperson on any document, for report filters (includes inactive people). */
export async function salespersonFilterOptions(db: DB): Promise<SalespersonOption[]> {
  return db.select({ id: users.id, name: users.name }).from(users)
    .where(or(inArray(users.role, SALESPERSON_ROLES),
      sql`${users.id} in (select salesperson_id from quotations where salesperson_id is not null
        union select salesperson_id from sales_orders where salesperson_id is not null
        union select salesperson_id from sales_invoices where salesperson_id is not null)`))
    .orderBy(asc(users.name));
}

/** A wrong salesperson on a form (message safe to show). */
export class SalespersonError extends Error {}

/**
 * The salesperson a form saves: the picked one when the form has the field (checked), else `fallback()` for a new
 * document or the document's `current` one when editing.
 */
export async function formSalesperson(db: DB, form: FormData, opts: { current?: number | null; fallback?: () => Promise<number | null> } = {}): Promise<number | null> {
  if (form.has("salespersonId")) return checkSalesperson(db, salespersonFromForm(form.get("salespersonId")), opts.current);
  if (opts.current !== undefined) return opts.current;
  return opts.fallback ? opts.fallback() : null;
}

/**
 * Checks a salesperson picked on a form: null stays null; otherwise the user must exist and be Sales or Owner
 * (or be the one already on the document, `current`). Throws a plain Error safe for ?err=.
 */
export async function checkSalesperson(db: DB, id: number | null, current?: number | null): Promise<number | null> {
  if (id == null) return null;
  if (current != null && id === current) return id;
  const [u] = await db.select({ role: users.role, active: users.active }).from(users).where(eq(users.id, id)).limit(1);
  if (!u || !u.active || !SALESPERSON_ROLES.includes(u.role as never)) throw new SalespersonError("Pick a salesperson from the list");
  return id;
}

/** Salesperson an order made from this quotation starts with: the quote's salesperson, else its preparer when Sales or Owner. */
export async function salespersonFromQuote(db: DB, quotationId: number | null | undefined): Promise<number | null> {
  if (!quotationId) return null;
  const [q] = await db.select({ sp: quotations.salespersonId, by: quotations.preparedBy, role: users.role })
    .from(quotations).leftJoin(users, eq(users.id, quotations.preparedBy)).where(eq(quotations.id, quotationId)).limit(1);
  if (!q) return null;
  if (q.sp != null) return q.sp;
  return q.by != null && (q.role === "sales" || q.role === "admin") ? q.by : null;
}

/** Salesperson a proforma or an invoice raised on this order starts with. */
export async function salespersonFromOrder(db: DB, orderId: number | null | undefined): Promise<number | null> {
  if (!orderId) return null;
  const [o] = await db.select({ sp: salesOrders.salespersonId, quotationId: salesOrders.quotationId }).from(salesOrders).where(eq(salesOrders.id, orderId)).limit(1);
  if (!o) return null;
  return o.sp ?? (await salespersonFromQuote(db, o.quotationId));
}

/** The customer's most recent salesperson (quotations, then orders), for refill quotes and AMC contracts. */
export async function lastSalespersonOfCustomer(db: DB, customerId: number): Promise<number | null> {
  const [q] = await db.select({ sp: quotations.salespersonId }).from(quotations)
    .where(and(eq(quotations.customerId, customerId), isNotNull(quotations.salespersonId))).orderBy(sql`${quotations.quoteDate} desc, ${quotations.id} desc`).limit(1);
  if (q?.sp) return q.sp;
  const [o] = await db.select({ sp: salesOrders.salespersonId }).from(salesOrders)
    .where(and(eq(salesOrders.customerId, customerId), isNotNull(salesOrders.salespersonId))).orderBy(sql`${salesOrders.orderDate} desc, ${salesOrders.id} desc`).limit(1);
  return o?.sp ?? null;
}

/**
 * One-off fill for documents made before 0026 (boot step behind settings `migrations.v9_salesperson_backfill_done`):
 * quotations get their preparer when that person is Sales or Owner; orders take their quotation's; proformas and
 * invoices take their order's. Only blanks are filled. Invoices pulled from Tally (no order) stay blank.
 */
export async function backfillSalesperson(db: DB): Promise<{ quotations: number; orders: number; invoices: number; proformas: number }> {
  const q = await db.update(quotations).set({ salespersonId: quotations.preparedBy })
    .where(and(isNull(quotations.salespersonId), isNotNull(quotations.preparedBy),
      sql`${quotations.preparedBy} in (select id from users where role in ('sales','admin'))`))
    .returning({ id: quotations.id });
  const o = await db.update(salesOrders).set({ salespersonId: sql`(select q.salesperson_id from quotations q where q.id = ${salesOrders.quotationId})` })
    .where(and(isNull(salesOrders.salespersonId), isNotNull(salesOrders.quotationId),
      sql`exists (select 1 from quotations q where q.id = ${salesOrders.quotationId} and q.salesperson_id is not null)`))
    .returning({ id: salesOrders.id });
  const i = await db.update(salesInvoices).set({ salespersonId: sql`(select o.salesperson_id from sales_orders o where o.id = ${salesInvoices.orderId})` })
    .where(and(isNull(salesInvoices.salespersonId), isNotNull(salesInvoices.orderId),
      sql`exists (select 1 from sales_orders o where o.id = ${salesInvoices.orderId} and o.salesperson_id is not null)`))
    .returning({ id: salesInvoices.id });
  const p = await db.update(proformaInvoices).set({ salespersonId: sql`(select o.salesperson_id from sales_orders o where o.id = ${proformaInvoices.orderId})` })
    .where(and(isNull(proformaInvoices.salespersonId),
      sql`exists (select 1 from sales_orders o where o.id = ${proformaInvoices.orderId} and o.salesperson_id is not null)`))
    .returning({ id: proformaInvoices.id });
  return { quotations: q.length, orders: o.length, invoices: i.length, proformas: p.length };
}

/** id to name, for showing salespeople on lists and details. */
export async function salespersonNames(db: DB, ids: (number | null | undefined)[]): Promise<Map<number, string>> {
  const want = [...new Set(ids.filter((x): x is number => x != null))];
  if (!want.length) return new Map();
  const rows = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, want));
  return new Map(rows.map((r) => [r.id, r.name]));
}
