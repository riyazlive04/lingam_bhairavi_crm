import "server-only";
import type { CompanyKey } from "@/lib/companies";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { and, desc, eq, gte, inArray, lt, lte, notInArray, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  customers, deliveries, expenses, leads, payments, purchaseInvoices, quotations, salesInvoices, salesOrders, siteSurveys, siteVisits, vendors,
} from "@/db/schema";
import { customerOutstanding, sumAgeing, vendorOutstanding } from "@/lib/billing";
import { addDays } from "@/lib/format";

/**
 * Owner's report (Jagan's CEO view and end-of-day report): what happened in a period, and where the business stands now.
 * Activity uses the business date of each record (quote sent, order date, invoice date, payment date); timestamps are read in IST.
 */

export type OwnerRange = { from: string; to: string };

const n = (v: unknown) => Number(v ?? 0) || 0;
/** IST day bounds for timestamp columns: [from 00:00 IST, day after `to` 00:00 IST). */
const tsFrom = (d: string) => new Date(`${d}T00:00:00+05:30`);
const tsTo = (d: string) => new Date(`${addDays(d, 1)}T00:00:00+05:30`);

export type OwnerReport = Awaited<ReturnType<typeof ownerReport>>;

/** v7: `company` limits every document figure to that company (leads, visits and surveys are shared enquiries). */
export async function ownerReport(db: DB, r: OwnerRange, today: string, company?: CompanyKey, salesperson?: number | "none" | null) {
  const f = tsFrom(r.from), t = tsTo(r.to);
  const live = notInArray(salesInvoices.status, ["draft", "cancelled"]);
  const co = (col: AnyPgColumn) => (company ? eq(col, company) : undefined);
  // v9: one salesperson's quotes, orders, invoices, money collected on their invoices, receivables and leads they own.
  // Vendor bills, payments out, expenses, site visits, surveys and deliveries stay for the whole company.
  const sp = salesperson ?? null;
  const by = (col: AnyPgColumn) => (sp == null ? undefined : sp === "none" ? sql`${col} is null` : eq(col, sp));
  const paidBy = sp == null ? undefined : sql`coalesce(
    (select si.salesperson_id from sales_invoices si where si.id = ${payments.salesInvoiceId}),
    (select so.salesperson_id from sales_orders so where so.id = ${payments.orderId})) ${sp === "none" ? sql`is null` : sql`= ${sp}`}`;

  const [
    leadRows, [leadStats], [visitStats], [surveyStats], [quoteStats], wonRows, orderRows, [invStats], [moneyIn], [moneyOut],
    [expStats], [billStats], [delStats], [pipeline], recv, pay,
  ] = await Promise.all([
    db.select({ id: leads.id, number: leads.number, name: leads.name, company: leads.company, source: leads.source, status: leads.status })
      .from(leads).where(and(gte(leads.createdAt, f), lt(leads.createdAt, t), by(leads.ownerId))).orderBy(desc(leads.id)).limit(15),
    db.select({
      created: sql<number>`count(*) filter (where ${leads.createdAt} >= ${f} and ${leads.createdAt} < ${t})`.mapWith(Number),
      lost: sql<number>`count(*) filter (where ${leads.status} = 'lost' and ${leads.closedAt} >= ${f} and ${leads.closedAt} < ${t})`.mapWith(Number),
      open: sql<number>`count(*) filter (where ${leads.status} in ('new','contacted','quoted','negotiation'))`.mapWith(Number),
      followOverdue: sql<number>`count(*) filter (where ${leads.status} in ('new','contacted','quoted','negotiation') and ${leads.nextFollowUpDate} < ${today}::date)`.mapWith(Number),
    }).from(leads).where(by(leads.ownerId)),
    db.select({
      done: sql<number>`count(*) filter (where ${siteVisits.status} = 'visited' and ${siteVisits.visitedAt} >= ${f} and ${siteVisits.visitedAt} < ${t})`.mapWith(Number),
      planned: sql<number>`count(*) filter (where ${siteVisits.visitDate} between ${r.from}::date and ${r.to}::date and ${siteVisits.status} <> 'cancelled')`.mapWith(Number),
      missed: sql<number>`count(*) filter (where ${siteVisits.status} = 'scheduled' and ${siteVisits.visitDate} < ${today}::date)`.mapWith(Number),
    }).from(siteVisits),
    db.select({ c: sql<number>`count(*)`.mapWith(Number) }).from(siteSurveys).where(and(gte(siteSurveys.createdAt, f), lt(siteSurveys.createdAt, t))),
    db.select({
      sent: sql<number>`count(*) filter (where ${quotations.sentAt} >= ${f} and ${quotations.sentAt} < ${t})`.mapWith(Number),
      sentValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.sentAt} >= ${f} and ${quotations.sentAt} < ${t}),0)`.mapWith(Number),
      won: sql<number>`count(*) filter (where ${quotations.status} = 'won' and ${quotations.closedAt} >= ${f} and ${quotations.closedAt} < ${t})`.mapWith(Number),
      wonValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} = 'won' and ${quotations.closedAt} >= ${f} and ${quotations.closedAt} < ${t}),0)`.mapWith(Number),
      lost: sql<number>`count(*) filter (where ${quotations.status} = 'lost' and ${quotations.closedAt} >= ${f} and ${quotations.closedAt} < ${t})`.mapWith(Number),
      lostValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} = 'lost' and ${quotations.closedAt} >= ${f} and ${quotations.closedAt} < ${t}),0)`.mapWith(Number),
      awaitingApproval: sql<number>`count(*) filter (where ${quotations.approvalStatus} = 'pending')`.mapWith(Number),
    }).from(quotations).where(and(co(quotations.company), by(quotations.salespersonId))),
    db.select({ id: quotations.id, number: quotations.number, customer: customers.name, project: quotations.projectName, value: quotations.grandTotal })
      .from(quotations).leftJoin(customers, eq(customers.id, quotations.customerId))
      .where(and(co(quotations.company), by(quotations.salespersonId), eq(quotations.status, "won"), gte(quotations.closedAt, f), lt(quotations.closedAt, t))).orderBy(desc(quotations.grandTotal)).limit(10),
    db.select({ id: salesOrders.id, number: salesOrders.number, customer: customers.name, value: salesOrders.total, po: salesOrders.customerPoNumber })
      .from(salesOrders).leftJoin(customers, eq(customers.id, salesOrders.customerId))
      .where(and(co(salesOrders.company), by(salesOrders.salespersonId), gte(salesOrders.orderDate, r.from), lte(salesOrders.orderDate, r.to), sql`${salesOrders.status} <> 'cancelled'`))
      .orderBy(desc(salesOrders.total)),
    db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${salesInvoices.total}),0)`.mapWith(Number) })
      .from(salesInvoices).where(and(live, co(salesInvoices.company), by(salesInvoices.salespersonId), gte(salesInvoices.invoiceDate, r.from), lte(salesInvoices.invoiceDate, r.to))),
    db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${payments.amount}),0)`.mapWith(Number) })
      .from(payments).where(and(co(payments.company), eq(payments.direction, "in"), paidBy, gte(payments.date, r.from), lte(payments.date, r.to))),
    db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${payments.amount}),0)`.mapWith(Number) })
      .from(payments).where(and(co(payments.company), eq(payments.direction, "out"), gte(payments.date, r.from), lte(payments.date, r.to))),
    db.select({
      c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${expenses.amount}),0)`.mapWith(Number),
      pending: sql<number>`count(*) filter (where ${expenses.status} = 'pending')`.mapWith(Number),
    }).from(expenses).where(and(co(expenses.company), sql`${expenses.status} <> 'rejected'`, gte(expenses.date, r.from), lte(expenses.date, r.to))),
    db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${purchaseInvoices.total}),0)`.mapWith(Number) })
      .from(purchaseInvoices).innerJoin(vendors, eq(vendors.id, purchaseInvoices.vendorId))
      .where(and(co(purchaseInvoices.company), eq(purchaseInvoices.status, "posted"), gte(purchaseInvoices.invoiceDate, r.from), lte(purchaseInvoices.invoiceDate, r.to))),
    db.select({ c: sql<number>`count(*)`.mapWith(Number) }).from(deliveries).where(and(co(deliveries.company), gte(deliveries.date, r.from), lte(deliveries.date, r.to))),
    db.select({
      v: sql<number>`coalesce(sum(${quotations.grandTotal}),0)`.mapWith(Number), c: sql<number>`count(*)`.mapWith(Number),
    }).from(quotations).where(and(co(quotations.company), by(quotations.salespersonId), inArray(quotations.status, ["sent", "negotiation"]))),
    customerOutstanding(db, today, { company, salesperson: sp ?? undefined }),
    vendorOutstanding(db, today, { company }),
  ]);

  const rt = sumAgeing(recv), pt = sumAgeing(pay);
  return {
    range: r,
    leads: { created: n(leadStats?.created), lost: n(leadStats?.lost), open: n(leadStats?.open), followOverdue: n(leadStats?.followOverdue), list: leadRows },
    visits: { done: n(visitStats?.done), planned: n(visitStats?.planned), missed: n(visitStats?.missed) },
    surveys: n(surveyStats?.c),
    quotes: {
      sent: n(quoteStats?.sent), sentValue: n(quoteStats?.sentValue), won: n(quoteStats?.won), wonValue: n(quoteStats?.wonValue),
      lost: n(quoteStats?.lost), lostValue: n(quoteStats?.lostValue), awaitingApproval: n(quoteStats?.awaitingApproval), wonList: wonRows.map((w) => ({ ...w, value: n(w.value) })),
    },
    orders: { count: orderRows.length, value: orderRows.reduce((s, o) => s + n(o.value), 0), list: orderRows.slice(0, 10).map((o) => ({ ...o, value: n(o.value) })) },
    invoiced: { count: n(invStats?.c), value: n(invStats?.v) },
    received: { count: n(moneyIn?.c), value: n(moneyIn?.v) },
    paidOut: { count: n(moneyOut?.c), value: n(moneyOut?.v) },
    expenses: { count: n(expStats?.c), value: n(expStats?.v), pending: n(expStats?.pending) },
    bills: { count: n(billStats?.c), value: n(billStats?.v) },
    deliveries: n(delStats?.c),
    position: {
      pipeline: n(pipeline?.v), pipelineCount: n(pipeline?.c),
      receivable: rt.netDue, receivableOverdue: rt.overdue, receivableOver90: rt.d90p,
      payable: pt.netDue, payableOverdue: pt.overdue,
      topDebtors: recv.slice().sort((a, b) => b.netDue - a.netDue).slice(0, 5).map((p) => ({ id: p.partyId, name: p.name, netDue: p.netDue, overdue: p.overdue })),
    },
  };
}
