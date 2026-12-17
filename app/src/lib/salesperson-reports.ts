/**
 * v9 salesperson on reports: who a document is credited to, as SQL, and the "By salesperson" summary.
 *
 * Credit rules (the salesperson field is optional, so "none" means "not set"):
 * - quotation, order, proforma, invoice, AMC contract: its own salesperson_id
 * - credit note: the salesperson of its invoice, else of its order
 * - project: the salesperson of its first order that has one, else of its quotation
 * Maintainer: Sirah Digital.
 */
import "server-only";
import { and, asc, eq, gte, inArray, lte, notInArray, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { DB } from "@/db";
import { quotations, salesInvoices, salesOrders, users } from "@/db/schema";
import type { CompanyKey } from "@/lib/companies";
import { addDays, round2 } from "@/lib/format";

export type SpValue = number | "none";

/** `expr` is credited to this salesperson ("none" = to nobody). */
export function spMatch(expr: SQL | AnyPgColumn, v: SpValue): SQL {
  return v === "none" ? sql`${expr} is null` : sql`${expr} = ${v}`;
}

/** Salesperson of the project with id `projectId` (its first order with one, else its quotation). */
export const projectSp = (projectId: SQL | AnyPgColumn) => sql`coalesce(
  (select so.salesperson_id from sales_orders so where so.project_id = ${projectId} and so.salesperson_id is not null order by so.id limit 1),
  (select q.salesperson_id from projects pr join quotations q on q.id = pr.quotation_id where pr.id = ${projectId}))`;

/** Salesperson of the order with id `orderId`. */
export const orderSp = (orderId: SQL | AnyPgColumn) => sql`(select so.salesperson_id from sales_orders so where so.id = ${orderId})`;

/** Salesperson of a credit note (sales_returns row): its invoice's, else its order's. */
export const creditNoteSp = (invoiceId: SQL | AnyPgColumn, orderId: SQL | AnyPgColumn) => sql`coalesce(
  (select si.salesperson_id from sales_invoices si where si.id = ${invoiceId}),
  (select so.salesperson_id from sales_orders so where so.id = ${orderId}))`;

export type SalespersonSummaryRow = {
  salespersonId: number | null;
  name: string;
  quotesSent: number;
  quotesSentValue: number;
  won: number;
  wonValue: number;
  lost: number;
  lostValue: number;
  /** won / (won + lost) in %, null when nothing closed */
  conversionPct: number | null;
  openPipeline: number;
  orders: number;
  orderValue: number;
  /** invoiced before GST (cancelled and draft excluded) */
  invoiced: number;
  /** invoice total still to collect (incl. GST), all time, on this salesperson's invoices */
  outstanding: number;
};

/**
 * Quote conversion, orders and sales per salesperson for a period (all time without one). Quotes count by sent date
 * (won and lost by closing date), orders by order date, invoices by invoice date. Rows with no activity are left out.
 */
export async function salesBySalesperson(db: DB, opts: { from?: string; to?: string; company?: CompanyKey; salesperson?: SpValue | null } = {}): Promise<SalespersonSummaryRow[]> {
  const f = opts.from ? new Date(`${opts.from}T00:00:00+05:30`) : null;
  const t = opts.to ? new Date(`${addDays(opts.to, 1)}T00:00:00+05:30`) : null;
  const inTs = (col: AnyPgColumn) => sql`(${col} is not null${f ? sql` and ${col} >= ${f}` : sql``}${t ? sql` and ${col} < ${t}` : sql``})`;
  const qCo = opts.company ? [eq(quotations.company, opts.company)] : [];
  const oCo = opts.company ? [eq(salesOrders.company, opts.company)] : [];
  const iCo = opts.company ? [eq(salesInvoices.company, opts.company)] : [];
  const only = (col: AnyPgColumn) => (opts.salesperson != null ? [spMatch(col, opts.salesperson)] : []);
  const [q, o, inv, out] = await Promise.all([
    db.select({
      sp: quotations.salespersonId,
      sent: sql<number>`count(*) filter (where ${inTs(quotations.sentAt)})`.mapWith(Number),
      sentValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${inTs(quotations.sentAt)}),0)`.mapWith(Number),
      won: sql<number>`count(*) filter (where ${quotations.status} = 'won' and ${inTs(quotations.closedAt)})`.mapWith(Number),
      wonValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} = 'won' and ${inTs(quotations.closedAt)}),0)`.mapWith(Number),
      lost: sql<number>`count(*) filter (where ${quotations.status} = 'lost' and ${inTs(quotations.closedAt)})`.mapWith(Number),
      lostValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} = 'lost' and ${inTs(quotations.closedAt)}),0)`.mapWith(Number),
      open: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} in ('sent','negotiation')),0)`.mapWith(Number),
    }).from(quotations).where(and(...qCo, ...only(quotations.salespersonId))).groupBy(quotations.salespersonId),
    db.select({
      sp: salesOrders.salespersonId,
      n: sql<number>`count(*)`.mapWith(Number),
      v: sql<number>`coalesce(sum(${salesOrders.total}),0)`.mapWith(Number),
    }).from(salesOrders).where(and(...oCo, ...only(salesOrders.salespersonId), sql`${salesOrders.status} <> 'cancelled'`,
      ...(opts.from ? [gte(salesOrders.orderDate, opts.from)] : []), ...(opts.to ? [lte(salesOrders.orderDate, opts.to)] : [])))
      .groupBy(salesOrders.salespersonId),
    db.select({ sp: salesInvoices.salespersonId, v: sql<number>`coalesce(sum(${salesInvoices.subtotal}),0)`.mapWith(Number) })
      .from(salesInvoices).where(and(...iCo, ...only(salesInvoices.salespersonId), notInArray(salesInvoices.status, ["draft", "cancelled"]),
        ...(opts.from ? [gte(salesInvoices.invoiceDate, opts.from)] : []), ...(opts.to ? [lte(salesInvoices.invoiceDate, opts.to)] : [])))
      .groupBy(salesInvoices.salespersonId),
    db.select({ sp: salesInvoices.salespersonId, v: sql<number>`coalesce(sum(${salesInvoices.total} - ${salesInvoices.paidAmount}),0)`.mapWith(Number) })
      .from(salesInvoices).where(and(...iCo, ...only(salesInvoices.salespersonId), inArray(salesInvoices.status, ["issued", "partially_paid"])))
      .groupBy(salesInvoices.salespersonId),
  ]);
  const ids = [...new Set([...q, ...o, ...inv, ...out].map((r) => r.sp).filter((x): x is number => x != null))];
  const names = new Map((ids.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)).orderBy(asc(users.name)) : []).map((u) => [u.id, u.name]));
  const key = (sp: number | null) => (sp == null ? "none" : String(sp));
  const acc = new Map<string, SalespersonSummaryRow>();
  const row = (sp: number | null) => {
    const k = key(sp);
    let r = acc.get(k);
    if (!r) {
      r = { salespersonId: sp, name: sp == null ? "Not set" : names.get(sp) ?? `User ${sp}`, quotesSent: 0, quotesSentValue: 0, won: 0, wonValue: 0, lost: 0, lostValue: 0,
        conversionPct: null, openPipeline: 0, orders: 0, orderValue: 0, invoiced: 0, outstanding: 0 };
      acc.set(k, r);
    }
    return r;
  };
  for (const r of q) Object.assign(row(r.sp), { quotesSent: r.sent, quotesSentValue: round2(r.sentValue), won: r.won, wonValue: round2(r.wonValue), lost: r.lost, lostValue: round2(r.lostValue), openPipeline: round2(r.open) });
  for (const r of o) Object.assign(row(r.sp), { orders: r.n, orderValue: round2(r.v) });
  for (const r of inv) row(r.sp).invoiced = round2(r.v);
  for (const r of out) row(r.sp).outstanding = round2(Math.max(0, r.v));
  const rows = [...acc.values()].map((r) => ({ ...r, conversionPct: r.won + r.lost > 0 ? round2((r.won / (r.won + r.lost)) * 100) : null }))
    .filter((r) => r.quotesSent || r.won || r.lost || r.orders || r.invoiced || r.outstanding || r.openPipeline);
  return rows.sort((a, b) => (a.salespersonId == null ? 1 : 0) - (b.salespersonId == null ? 1 : 0) || b.invoiced - a.invoiced || b.wonValue - a.wonValue || a.name.localeCompare(b.name));
}
