import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, like, lt, lte, notInArray, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db";
import {
  alerts, customers, deliveries, expenses, leads, payments, projects, purchaseInvoices, quotations, salesInvoices, salesOrderLines, salesOrders, siteSurveys, siteVisits,
} from "@/db/schema";
import { OPEN_INVOICE_STATUSES, customerOutstanding, sumAgeing, vendorOutstanding } from "@/lib/billing";
import { addDays } from "@/lib/format";
import { EDITABLE_QUOTE_STATUSES } from "@/lib/quotations";
import { leadScope, quoteScope } from "@/lib/record-scope";
import type { Role } from "@/lib/constants";
import { OWNER_APPROVAL_AGENT } from "@/lib/owner-approvals";
import { conversionPct } from "@/lib/role-dashboard-views";
import { canSeeBuyingCost } from "@/lib/rbac";
import { getEstimateSettings } from "@/lib/estimate";
import { estimateFromTotals } from "@/lib/owner-review";

/**
 * Role dashboards (Accounts, Sales, Site engineer), alongside the Owner's report (lib/owner-report).
 * Activity uses each record's business date in the period; "now" figures are live. Timestamps are read in IST.
 * The engineer's dashboard never selects a price, rate or value. Maintainer: Sirah Digital.
 */

export type DashRange = { from: string; to: string };
type Who = { id: number; role: Role };

const n = (v: unknown) => Number(v ?? 0) || 0;
const tsFrom = (d: string) => new Date(`${d}T00:00:00+05:30`);
const tsTo = (d: string) => new Date(`${addDays(d, 1)}T00:00:00+05:30`);
const OPEN_LEADS = ["new", "contacted", "quoted", "negotiation"];


// ------------------------------------------------------------------ Accounts

export type AccountsDashboard = Awaited<ReturnType<typeof accountsDashboard>>;

export async function accountsDashboard(db: DB, r: DashRange, today: string, show: { expenses: boolean; orders: boolean }) {
  const live = notInArray(salesInvoices.status, ["draft", "cancelled"]);
  const weekEnd = addDays(today, 6);
  const lastDel = db.select({ orderId: deliveries.orderId, last: sql<string>`max(${deliveries.date})::text`.as("last_del") })
    .from(deliveries).groupBy(deliveries.orderId).as("ld");

  const [[inv], [bills], [moneyIn], [moneyOut], expRows, recv, pay, dueWeek, dni, cancelReqs] = await Promise.all([
    db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${salesInvoices.total}),0)`.mapWith(Number) })
      .from(salesInvoices).where(and(live, gte(salesInvoices.invoiceDate, r.from), lte(salesInvoices.invoiceDate, r.to))),
    db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${purchaseInvoices.total}),0)`.mapWith(Number) })
      .from(purchaseInvoices).where(and(eq(purchaseInvoices.status, "posted"), gte(purchaseInvoices.invoiceDate, r.from), lte(purchaseInvoices.invoiceDate, r.to))),
    db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${payments.amount}),0)`.mapWith(Number) })
      .from(payments).where(and(eq(payments.direction, "in"), gte(payments.date, r.from), lte(payments.date, r.to))),
    db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${payments.amount}),0)`.mapWith(Number) })
      .from(payments).where(and(eq(payments.direction, "out"), gte(payments.date, r.from), lte(payments.date, r.to))),
    show.expenses
      ? db.select({ c: sql<number>`count(*)`.mapWith(Number), v: sql<number>`coalesce(sum(${expenses.amount}),0)`.mapWith(Number) })
        .from(expenses).where(eq(expenses.status, "pending"))
      : Promise.resolve([]),
    customerOutstanding(db, today),
    vendorOutstanding(db, today),
    db.select({
      id: salesInvoices.id, number: salesInvoices.number, customer: customers.name, dueDate: salesInvoices.dueDate,
      balance: sql<number>`${salesInvoices.total} - ${salesInvoices.paidAmount}`.mapWith(Number),
    }).from(salesInvoices).innerJoin(customers, eq(customers.id, salesInvoices.customerId))
      .where(and(inArray(salesInvoices.status, [...OPEN_INVOICE_STATUSES]), gte(salesInvoices.dueDate, today), lte(salesInvoices.dueDate, weekEnd),
        sql`${salesInvoices.total} - ${salesInvoices.paidAmount} > 0.5`))
      .orderBy(asc(salesInvoices.dueDate), asc(salesInvoices.id)).limit(50),
    show.orders
      ? db.select({
        id: salesOrders.id, number: salesOrders.number, poNumber: salesOrders.customerPoNumber, customer: customers.name, lastDelivery: lastDel.last,
        uninvoicedValue: sql<number>`sum(greatest(${salesOrderLines.qty} - ${salesOrderLines.invoicedQty}, 0) * ${salesOrderLines.rate})`.mapWith(Number),
      }).from(salesOrders)
        .innerJoin(customers, eq(customers.id, salesOrders.customerId))
        .innerJoin(salesOrderLines, and(eq(salesOrderLines.orderId, salesOrders.id), sql`${salesOrderLines.deliveryStatus} <> 'cancelled'`))
        .leftJoin(lastDel, eq(lastDel.orderId, salesOrders.id))
        .where(inArray(salesOrders.status, ["open", "partial", "delivered"]))
        .groupBy(salesOrders.id, customers.name, lastDel.last)
        .having(sql`bool_and(${salesOrderLines.deliveredQty} - ${salesOrderLines.returnedQty} >= ${salesOrderLines.qty} - 0.0001)
          and bool_or(${salesOrderLines.invoicedQty} < ${salesOrderLines.qty} - 0.0001)`)
        .orderBy(sql`last_del asc nulls first`).limit(20)
      : Promise.resolve([]),
    db.select({ id: alerts.id, title: alerts.title, link: alerts.link, createdAt: alerts.createdAt })
      .from(alerts).where(and(eq(alerts.agent, OWNER_APPROVAL_AGENT), like(alerts.dedupeKey, "approve:invoice-cancel:%"), inArray(alerts.status, ["open", "snoozed"])))
      .orderBy(asc(alerts.createdAt)).limit(20),
  ]);

  const rt = sumAgeing(recv), pt = sumAgeing(pay);
  const exp = expRows[0];
  return {
    range: r,
    invoiced: { count: n(inv?.c), value: n(inv?.v) },
    bills: { count: n(bills?.c), value: n(bills?.v) },
    received: { count: n(moneyIn?.c), value: n(moneyIn?.v) },
    paidOut: { count: n(moneyOut?.c), value: n(moneyOut?.v) },
    expensesPending: { count: n(exp?.c), value: n(exp?.v) },
    receivable: rt,
    payable: pt,
    toCollect: recv.filter((p) => p.netDue > 0.5).sort((a, b) => b.overdue - a.overdue || b.netDue - a.netDue).slice(0, 8)
      .map((p) => ({ id: p.partyId, name: p.name, netDue: p.netDue, overdue: p.overdue, maxDaysOverdue: p.maxDaysOverdue })),
    toPay: pay.filter((p) => p.netDue > 0.5).sort((a, b) => b.overdue - a.overdue || b.netDue - a.netDue).slice(0, 8)
      .map((p) => ({ id: p.partyId, name: p.name, netDue: p.netDue, overdue: p.overdue, dueNext7: p.dueNext7 })),
    dueThisWeek: { list: dueWeek.slice(0, 10), count: dueWeek.length, value: dueWeek.reduce((s, d) => s + n(d.balance), 0) },
    notInvoiced: dni.map((o) => ({ ...o, uninvoicedValue: n(o.uninvoicedValue) })),
    cancelRequests: cancelReqs,
  };
}

// ------------------------------------------------------------------ Sales

export type SalesDashboard = Awaited<ReturnType<typeof salesDashboard>>;

/** The salesperson's own leads and quotations (record scope); the whole book for the admin, operations and coordinator. */
export async function salesDashboard(db: DB, user: Who, r: DashRange, today: string, show: { leads: boolean; quotes: boolean }, salesperson?: number | "none" | null) {
  const f = tsFrom(r.from), t = tsTo(r.to);
  // v9: one salesperson (team view): quotations by their salesperson, leads by their owner
  const sp = salesperson ?? null;
  const qSp = sp == null ? undefined : sp === "none" ? isNull(quotations.salespersonId) : eq(quotations.salespersonId, sp);
  const lSp = sp == null ? undefined : sp === "none" ? isNull(leads.ownerId) : eq(leads.ownerId, sp);
  const qs = and(quoteScope(user), qSp), ls = and(leadScope(user), lSp);
  const openQ = inArray(quotations.status, ["sent", "negotiation"]);
  const none = Promise.resolve([] as never[]);

  const [leadStatsRows, quoteStatsRows, leadDue, quoteDue, approvals, wonRows] = await Promise.all([
    show.leads
      ? db.select({
        created: sql<number>`count(*) filter (where ${leads.createdAt} >= ${f} and ${leads.createdAt} < ${t})`.mapWith(Number),
        open: sql<number>`count(*) filter (where ${leads.status} in ('new','contacted','quoted','negotiation'))`.mapWith(Number),
        dueToday: sql<number>`count(*) filter (where ${leads.status} in ('new','contacted','quoted','negotiation') and ${leads.nextFollowUpDate} = ${today}::date)`.mapWith(Number),
        overdue: sql<number>`count(*) filter (where ${leads.status} in ('new','contacted','quoted','negotiation') and ${leads.nextFollowUpDate} < ${today}::date)`.mapWith(Number),
        won: sql<number>`count(*) filter (where ${leads.status} = 'won' and ${leads.closedAt} >= ${f} and ${leads.closedAt} < ${t})`.mapWith(Number),
      }).from(leads).where(ls)
      : none,
    show.quotes
      ? db.select({
        sent: sql<number>`count(*) filter (where ${quotations.sentAt} >= ${f} and ${quotations.sentAt} < ${t})`.mapWith(Number),
        sentValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.sentAt} >= ${f} and ${quotations.sentAt} < ${t}),0)`.mapWith(Number),
        won: sql<number>`count(*) filter (where ${quotations.status} = 'won' and ${quotations.closedAt} >= ${f} and ${quotations.closedAt} < ${t})`.mapWith(Number),
        wonValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} = 'won' and ${quotations.closedAt} >= ${f} and ${quotations.closedAt} < ${t}),0)`.mapWith(Number),
        lost: sql<number>`count(*) filter (where ${quotations.status} = 'lost' and ${quotations.closedAt} >= ${f} and ${quotations.closedAt} < ${t})`.mapWith(Number),
        lostValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} = 'lost' and ${quotations.closedAt} >= ${f} and ${quotations.closedAt} < ${t}),0)`.mapWith(Number),
        pipeline: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} in ('sent','negotiation')),0)`.mapWith(Number),
        pipelineCount: sql<number>`count(*) filter (where ${quotations.status} in ('sent','negotiation'))`.mapWith(Number),
        awaitingApproval: sql<number>`count(*) filter (where ${quotations.approvalStatus} = 'pending')`.mapWith(Number),
        fuToday: sql<number>`count(*) filter (where ${quotations.status} in ('sent','negotiation') and ${quotations.nextFollowUpDate} = ${today}::date)`.mapWith(Number),
        fuOverdue: sql<number>`count(*) filter (where ${quotations.status} in ('sent','negotiation') and ${quotations.nextFollowUpDate} < ${today}::date)`.mapWith(Number),
      }).from(quotations).where(qs)
      : none,
    show.leads
      ? db.select({ id: leads.id, number: leads.number, name: leads.name, company: leads.company, date: leads.nextFollowUpDate })
        .from(leads).where(and(ls, inArray(leads.status, OPEN_LEADS), lte(leads.nextFollowUpDate, today)))
        .orderBy(asc(leads.nextFollowUpDate), asc(leads.id)).limit(10)
      : none,
    show.quotes
      ? db.select({ id: quotations.id, number: quotations.number, customer: customers.name, date: quotations.nextFollowUpDate, value: quotations.grandTotal })
        .from(quotations).innerJoin(customers, eq(customers.id, quotations.customerId))
        .where(and(qs, openQ, lte(quotations.nextFollowUpDate, today)))
        .orderBy(asc(quotations.nextFollowUpDate), asc(quotations.id)).limit(10)
      : none,
    show.quotes
      ? db.select({
        id: quotations.id, number: quotations.number, customer: customers.name, value: quotations.grandTotal, project: quotations.projectName,
        supply: quotations.subtotalSupply, erection: quotations.subtotalErection, cost: quotations.costTotal, discountPct: quotations.discountPct,
      })
        .from(quotations).innerJoin(customers, eq(customers.id, quotations.customerId))
        .where(and(qs, eq(quotations.approvalStatus, "pending"))).orderBy(asc(quotations.approvalRequestedAt)).limit(10)
      : none,
    show.quotes
      ? db.select({ id: quotations.id, number: quotations.number, customer: customers.name, value: quotations.grandTotal, project: quotations.projectName })
        .from(quotations).innerJoin(customers, eq(customers.id, quotations.customerId))
        .where(and(qs, eq(quotations.status, "won"), gte(quotations.closedAt, f), lt(quotations.closedAt, t))).orderBy(desc(quotations.grandTotal)).limit(10)
      : none,
  ]);
  const l = leadStatsRows[0], q = quoteStatsRows[0];
  const quotesWon = n(q?.won), quotesLost = n(q?.lost);
  const followUps = [
    ...leadDue.map((x) => ({ key: `l${x.id}`, kind: "lead" as const, href: `/leads/${x.id}`, main: `${x.number} · ${x.name}${x.company ? `, ${x.company}` : ""}`, date: x.date as string, value: undefined as number | undefined })),
    ...quoteDue.map((x) => ({ key: `q${x.id}`, kind: "quotation" as const, href: `/quotations/${x.id}`, main: `${x.number} · ${x.customer}`, date: x.date as string, value: n(x.value) })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 12);
  return {
    range: r,
    leads: { created: n(l?.created), open: n(l?.open), dueToday: n(l?.dueToday), overdue: n(l?.overdue), won: n(l?.won) },
    quotes: {
      sent: n(q?.sent), sentValue: n(q?.sentValue), won: quotesWon, wonValue: n(q?.wonValue), lost: quotesLost, lostValue: n(q?.lostValue),
      pipeline: n(q?.pipeline), pipelineCount: n(q?.pipelineCount), awaitingApproval: n(q?.awaitingApproval),
      fuToday: n(q?.fuToday), fuOverdue: n(q?.fuOverdue), conversion: conversionPct(quotesWon, quotesLost),
    },
    followUps,
    // owner meeting 17 Dec: the estimate beside each approval, for cost-visible roles only
    approvals: await (async () => {
      const est = approvals.length && canSeeBuyingCost(user.role) ? await getEstimateSettings(db) : null;
      return approvals.map(({ supply, erection, cost, discountPct, ...a }) => ({
        ...a, value: n(a.value),
        estimate: est ? estimateFromTotals({ supply: n(supply), erection: n(erection), cost: n(cost), discountPct: n(discountPct) }, est) : null,
      }));
    })(),
    wonList: wonRows.map((w) => ({ ...w, value: n(w.value) })),
  };
}

// ------------------------------------------------------------------ Site engineer (no prices)

export type EngineerDashboard = Awaited<ReturnType<typeof engineerDashboard>>;

/** engineerId = the engineer's own work; null = the whole team (the admin's view). Never selects a rate or value. */
export async function engineerDashboard(db: DB, engineerId: number | null, r: DashRange, today: string, show: { surveys: boolean; boq: boolean; projects: boolean }) {
  const mineVisit: SQL | undefined = engineerId ? eq(siteVisits.engineerId, engineerId) : undefined;
  const none = Promise.resolve([] as never[]);
  const f = tsFrom(r.from), t = tsTo(r.to);

  const openBoq = and(inArray(quotations.status, [...EDITABLE_QUOTE_STATUSES]), inArray(quotations.techBoqStatus, ["pending", "rejected"]));
  const [visitStatsRows, visitList, surveyStatsRows, readySurveys, boqRows, boqStatsRows, fitRows] = await Promise.all([
    show.surveys
      ? db.select({
        today: sql<number>`count(*) filter (where ${siteVisits.status} = 'scheduled' and ${siteVisits.visitDate} = ${today}::date)`.mapWith(Number),
        overdue: sql<number>`count(*) filter (where ${siteVisits.status} = 'scheduled' and ${siteVisits.visitDate} < ${today}::date)`.mapWith(Number),
        upcoming: sql<number>`count(*) filter (where ${siteVisits.status} = 'scheduled' and ${siteVisits.visitDate} > ${today}::date)`.mapWith(Number),
        done: sql<number>`count(*) filter (where ${siteVisits.status} = 'visited' and ${siteVisits.visitedAt} >= ${f} and ${siteVisits.visitedAt} < ${t})`.mapWith(Number),
      }).from(siteVisits).where(mineVisit)
      : none,
    show.surveys
      ? db.select({ id: siteVisits.id, siteName: siteVisits.siteName, address: siteVisits.address, date: siteVisits.visitDate, slot: siteVisits.timeSlot, contact: siteVisits.contactName, phone: siteVisits.phone })
        .from(siteVisits).where(and(mineVisit, eq(siteVisits.status, "scheduled"), lte(siteVisits.visitDate, addDays(today, 7))))
        .orderBy(asc(siteVisits.visitDate), asc(siteVisits.id)).limit(15)
      : none,
    show.surveys
      ? db.select({
        drafts: sql<number>`count(*) filter (where ${siteSurveys.status} = 'draft')`.mapWith(Number),
        withOwner: sql<number>`count(*) filter (where ${siteSurveys.status} = 'recommended')`.mapWith(Number),
        readyForBoq: sql<number>`count(*) filter (where ${siteSurveys.status} = 'approved' and ${siteSurveys.quotationId} is null)`.mapWith(Number),
        inPeriod: sql<number>`count(*) filter (where ${siteSurveys.createdAt} >= ${f} and ${siteSurveys.createdAt} < ${t})`.mapWith(Number),
      }).from(siteSurveys).where(engineerId ? eq(siteSurveys.createdBy, engineerId) : undefined)
      : none,
    show.surveys
      ? db.select({ id: siteSurveys.id, number: siteSurveys.number, projectName: siteSurveys.projectName, status: siteSurveys.status })
        .from(siteSurveys)
        .where(sql`(${siteSurveys.status} = 'approved' and ${siteSurveys.quotationId} is null)
          or (${siteSurveys.status} = 'draft' ${engineerId ? sql`and ${siteSurveys.createdBy} = ${engineerId}` : sql``})`)
        .orderBy(sql`case when ${siteSurveys.status} = 'approved' then 0 else 1 end`, asc(siteSurveys.id)).limit(10)
      : none,
    show.boq
      ? db.select({ id: quotations.id, number: quotations.number, customer: customers.name, project: quotations.projectName, status: quotations.techBoqStatus })
        .from(quotations).leftJoin(customers, eq(customers.id, quotations.customerId))
        .where(openBoq)
        .orderBy(sql`case when ${quotations.techBoqStatus} = 'rejected' then 0 else 1 end`, asc(quotations.id)).limit(15)
      : none,
    show.boq
      ? db.select({
        toBuild: sql<number>`count(*) filter (where ${quotations.techBoqStatus} = 'pending')`.mapWith(Number),
        toFix: sql<number>`count(*) filter (where ${quotations.techBoqStatus} = 'rejected')`.mapWith(Number),
      }).from(quotations).where(openBoq)
      : none,
    show.projects
      ? db.select({
        id: projects.id, code: projects.code, name: projects.name,
        lines: sql<number>`count(*) filter (where ${salesOrderLines.fittedQty} < ${salesOrderLines.qty} - 0.0001)`.mapWith(Number),
        ordered: sql<number>`coalesce(sum(${salesOrderLines.qty}),0)`.mapWith(Number),
        fitted: sql<number>`coalesce(sum(least(${salesOrderLines.fittedQty}, ${salesOrderLines.qty})),0)`.mapWith(Number),
      }).from(projects)
        .innerJoin(salesOrders, and(eq(salesOrders.projectId, projects.id), inArray(salesOrders.status, ["open", "partial", "delivered", "closed"])))
        .innerJoin(salesOrderLines, and(eq(salesOrderLines.orderId, salesOrders.id), sql`${salesOrderLines.deliveryStatus} <> 'cancelled'`))
        .where(and(inArray(projects.status, ["planning", "active", "on_hold"]), engineerId ? eq(projects.engineerId, engineerId) : undefined))
        .groupBy(projects.id)
        .having(sql`count(*) filter (where ${salesOrderLines.fittedQty} < ${salesOrderLines.qty} - 0.0001) > 0`)
        .orderBy(asc(projects.id)).limit(15)
      : none,
  ]);
  const v = visitStatsRows[0], s = surveyStatsRows[0];
  return {
    range: r,
    visits: { today: n(v?.today), overdue: n(v?.overdue), upcoming: n(v?.upcoming), done: n(v?.done), list: visitList },
    surveys: { drafts: n(s?.drafts), withOwner: n(s?.withOwner), readyForBoq: n(s?.readyForBoq), inPeriod: n(s?.inPeriod), list: readySurveys },
    boqs: { list: boqRows, toBuild: n(boqStatsRows[0]?.toBuild), toFix: n(boqStatsRows[0]?.toFix) },
    fitting: fitRows.map((p) => ({ id: p.id, code: p.code, name: p.name, lines: n(p.lines), pct: n(p.ordered) > 0 ? Math.round((n(p.fitted) / n(p.ordered)) * 100) : 0 })),
  };
}
