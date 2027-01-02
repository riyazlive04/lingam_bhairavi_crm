/**
 * Home dashboard: a role-aware summary of the day. Hero (home only), metric strips grouped by what the
 * person does with them (today's focus, sales, money, operations), the attention list, a sales vs quotes
 * chart and the short lists. Every block only shows when the role can read that module.
 */
import type { CompanyKey } from "@/lib/companies";
import { getActiveCompany } from "@/lib/active-company";
import Link from "@/components/link";
import { and, desc, eq, gte, inArray, ne, notInArray, sql } from "drizzle-orm";
import { customerOutstanding, sumAgeing } from "@/lib/billing";
import {
  AlertTriangle, BarChart3, Bell, CalendarDays, ClipboardCheck, ClipboardList, FilePlus2, HardHat, Clock, FileText, FireExtinguisher, FolderKanban, Info, LayoutDashboard, LineChart, ListTodo, CheckCircle2, Scale,
  MapPinned, OctagonAlert, PhoneCall, Plus, Receipt, ShoppingCart, Tags, TrendingUp, Truck, Wallet, Warehouse, Wrench, type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { getDb, type DB } from "@/db";
import { agentRuns, alerts, amcContracts, amcVisits, customers, extinguisherAssets, projects, purchaseInvoices, quotations, salesInvoices, siteSurveys, siteVisits, vendors } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canAssignVisits, canOpen, canRead, canReadArea, canReadTechBoq, canSeeBuyingCost, canSeeSellingValues, canWriteArea, hrefIfReadable } from "@/lib/rbac";
import { ROLES, type Role } from "@/lib/constants";
import { addDays, addMonths, daysBetween, fmtDate, money0, moneyShort, pct, qty, todayIST } from "@/lib/format";
import { lastMonths, istDayStart, monthStart, describeDue } from "@/lib/agents/rules";
import { pendingDeliveryCounts, pendingDeliveryLines, refillsDueByCustomer, topAlerts } from "@/lib/agents/queries";
import { readyToInvoiceOrderIds } from "@/lib/invoice-readiness-server";
import { projectCosts } from "@/lib/agents/hygiene";
import { monthlyPnl } from "@/lib/reports";
import { orderScope, quoteScope } from "@/lib/record-scope"; // v5 follow-up and control; v10 the engineer's own orders
import { DASHBOARD_PATH, dashboardAvailable, dashboardButtonLabel, viewsFor } from "@/lib/role-dashboard-views";
import { DashboardUnavailable } from "@/components/dashboard-unavailable";
import { myPriorities } from "@/lib/my-priorities";
import { bucketOf, canGiveTasks } from "@/lib/team-task-rules";
import { taskAssignees } from "@/lib/team-tasks";
import { GiveTaskForm } from "../tasks/_components/give-task-form";
import { completeTaskAction } from "../tasks/actions";
import { SubmitButton } from "@/components/submit-button";
import { EDITABLE_QUOTE_STATUSES } from "@/lib/quotations";
import { ControlStrip } from "./_components/control-strip";
import { KeepFresh } from "@/components/keep-fresh";
import { pendingQtyOf } from "@/lib/orders";
import { CardLink, EmptyState, Flash, buttonClass, cx } from "@/components/ui";
import { BarChart, Metric, MetricStrip, ResponsiveTable, SectionCard, StatusPill, type Column } from "@/components/patterns";

export const dynamic = "force-dynamic";

const n = (v: unknown) => Number(v ?? 0) || 0;
/** "Apr 26" (short) or "April 2026" for a "2026-04" month key. */
const chartMonth = (m: string, short = true) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: short ? "short" : "long", year: short ? "2-digit" : "numeric", timeZone: "UTC" });

async function quoteKpis(db: DB, today: string, company: CompanyKey) {
  const yearAgo = addDays(today, -365);
  const [r] = await db
    .select({
      pipeline: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.status} in ('sent','negotiation')),0)`.mapWith(Number),
      pipelineCount: sql<number>`count(*) filter (where ${quotations.status} in ('sent','negotiation'))`.mapWith(Number),
      thisMonth: sql<number>`count(*) filter (where ${quotations.quoteDate} >= ${monthStart(today)}::date)`.mapWith(Number),
      thisMonthValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.quoteDate} >= ${monthStart(today)}::date),0)`.mapWith(Number),
      // same stretch of days last month, for the trend chip
      prevMonthValue: sql<number>`coalesce(sum(${quotations.grandTotal}) filter (where ${quotations.quoteDate} >= ${monthStart(addMonths(today, -1))}::date and ${quotations.quoteDate} <= ${addMonths(today, -1)}::date),0)`.mapWith(Number),
      won: sql<number>`count(*) filter (where ${quotations.status} = 'won' and ${quotations.quoteDate} >= ${yearAgo}::date)`.mapWith(Number),
      decided: sql<number>`count(*) filter (where ${quotations.status} in ('won','lost','expired') and ${quotations.quoteDate} >= ${yearAgo}::date)`.mapWith(Number),
      fuOverdue: sql<number>`count(*) filter (where ${quotations.status} in ('draft','sent','negotiation') and ${quotations.nextFollowUpDate} < ${today}::date)`.mapWith(Number),
      fuToday: sql<number>`count(*) filter (where ${quotations.status} in ('draft','sent','negotiation') and ${quotations.nextFollowUpDate} = ${today}::date)`.mapWith(Number),
    })
    .from(quotations).where(eq(quotations.company, company));
  return r;
}

// Net of unadjusted credit notes and unapplied advances, the same figure as the receivables page.
async function receivableKpis(db: DB, today: string, company: CompanyKey) {
  const t = sumAgeing(await customerOutstanding(db, today, { company }));
  return { netDue: t.netDue, overdue: t.overdue, credits: t.creditNotes + t.advances };
}

async function payableKpis(db: DB, today: string, company: CompanyKey) {
  const [r] = await db
    .select({
      due: sql<number>`coalesce(sum(${purchaseInvoices.total} - ${purchaseInvoices.paidAmount}),0)`.mapWith(Number),
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(purchaseInvoices)
    .innerJoin(vendors, eq(vendors.id, purchaseInvoices.vendorId))
    .where(and(
      eq(purchaseInvoices.status, "posted"), eq(purchaseInvoices.company, company),
      sql`${purchaseInvoices.total} - ${purchaseInvoices.paidAmount} > 0.5`,
      sql`coalesce(${purchaseInvoices.dueDate}, ${purchaseInvoices.invoiceDate} + ${vendors.paymentTermsDays}) <= ${addDays(today, 7)}::date`,
    ));
  return r;
}

/** v6 site visits: today / overdue / later scheduled visits (the engineer's own, or the whole team's for Sales and Operations). */
async function visitKpis(db: DB, user: { id: number; role: Role }, today: string) {
  const [r] = await db.select({
    today: sql<number>`count(*) filter (where ${siteVisits.visitDate} = ${today})`.mapWith(Number),
    overdue: sql<number>`count(*) filter (where ${siteVisits.visitDate} < ${today})`.mapWith(Number),
    upcoming: sql<number>`count(*) filter (where ${siteVisits.visitDate} > ${today})`.mapWith(Number),
  }).from(siteVisits).where(and(eq(siteVisits.status, "scheduled"), user.role === "engineer" ? eq(siteVisits.engineerId, user.id) : undefined));
  return { today: n(r?.today), overdue: n(r?.overdue), upcoming: n(r?.upcoming) };
}

async function refillKpis(db: DB, today: string) {
  const [r] = await db
    .select({
      units: sql<number>`coalesce(sum(${extinguisherAssets.qty}),0)`.mapWith(Number),
      customers: sql<number>`count(distinct ${extinguisherAssets.customerId})`.mapWith(Number),
      overdue: sql<number>`coalesce(sum(${extinguisherAssets.qty}) filter (where ${extinguisherAssets.nextDueDate} < ${today}::date),0)`.mapWith(Number),
    })
    .from(extinguisherAssets)
    .where(and(eq(extinguisherAssets.status, "active"), sql`${extinguisherAssets.nextDueDate} <= ${addDays(today, 10)}::date`));
  return r;
}

async function projectKpis(db: DB, company: CompanyKey) {
  const rows = await db.select({ id: projects.id, cv: projects.contractValue }).from(projects).where(and(eq(projects.status, "active"), eq(projects.company, company)));
  const costs = await projectCosts(db, rows.map((r) => r.id));
  const margins = rows.filter((r) => n(r.cv) > 0).map((r) => ((n(r.cv) - (costs.get(r.id)?.actual ?? 0)) / n(r.cv)) * 100);
  return { active: rows.length, avgMargin: margins.length ? margins.reduce((s, m) => s + m, 0) / margins.length : null };
}

/** This month's business P&L so far (rule 18). */
async function profitKpi(db: DB, today: string, company: CompanyKey) {
  const r = await monthlyPnl(db, { from: monthStart(today), to: today, company });
  return r.total;
}

async function approvalKpi(db: DB, company: CompanyKey) {
  const [r] = await db.select({ c: sql<number>`count(*)`.mapWith(Number) }).from(quotations).where(and(eq(quotations.approvalStatus, "pending"), eq(quotations.company, company)));
  return r?.c ?? 0;
}

/**
 * v6 next actions along survey -> BOQ -> quotation: surveys waiting for the owner, approved surveys waiting for a BOQ,
 * BOQs waiting for the engineer, and BOQs the engineer has saved, waiting for Sales to price and send (open boq_ready alerts).
 */
async function surveyFlowKpis(db: DB, user: { id: number; role: Role }) {
  const open = inArray(quotations.status, [...EDITABLE_QUOTE_STATUSES]);
  const [[sv], [boq], [price]] = await Promise.all([
    db.select({
      toApprove: sql<number>`count(*) filter (where ${siteSurveys.status} = 'recommended')`.mapWith(Number),
      readyForBoq: sql<number>`count(*) filter (where ${siteSurveys.status} = 'approved' and ${siteSurveys.quotationId} is null)`.mapWith(Number),
    }).from(siteSurveys),
    db.select({ c: sql<number>`count(*)`.mapWith(Number) }).from(quotations).where(and(open, inArray(quotations.techBoqStatus, ["pending", "rejected"]))),
    db.select({ c: sql<number>`count(*)`.mapWith(Number) }).from(alerts)
      .where(and(eq(alerts.agent, "boq_ready"), eq(alerts.status, "open"), eq(alerts.assignedRole, user.role))),
  ]);
  return { toApprove: sv?.toApprove ?? 0, readyForBoq: sv?.readyForBoq ?? 0, boqToApprove: boq?.c ?? 0, toPrice: price?.c ?? 0 };
}

/** Preventive AMC visits still scheduled up to 7 days ahead (overdue ones included) on live contracts. */
async function amcKpi(db: DB, today: string, company: CompanyKey) {
  const [r] = await db
    .select({
      due: sql<number>`count(*)`.mapWith(Number),
      overdue: sql<number>`count(*) filter (where ${amcVisits.scheduledDate} < ${today}::date)`.mapWith(Number),
    })
    .from(amcVisits)
    .innerJoin(amcContracts, eq(amcContracts.id, amcVisits.contractId))
    .where(and(eq(amcVisits.status, "scheduled"), eq(amcContracts.status, "active"), eq(amcContracts.company, company), sql`${amcVisits.scheduledDate} <= ${addDays(today, 7)}::date`));
  return r ?? { due: 0, overdue: 0 };
}

async function openAlertCount(db: DB, agent: string) {
  const [r] = await db.select({ c: sql<number>`count(*)`.mapWith(Number) }).from(alerts).where(and(eq(alerts.agent, agent), eq(alerts.status, "open")));
  return r?.c ?? 0;
}

async function monthlySeries(db: DB, today: string, company: CompanyKey) {
  const months = lastMonths(today, 6);
  const from = `${months[0]}-01`;
  const [q, s] = await Promise.all([
    db.select({ m: sql<string>`to_char(${quotations.quoteDate}, 'YYYY-MM')`, v: sql<number>`coalesce(sum(${quotations.grandTotal}),0)`.mapWith(Number) })
      .from(quotations).where(and(eq(quotations.company, company), ne(quotations.status, "draft"), gte(quotations.quoteDate, from))).groupBy(sql`1`),
    db.select({ m: sql<string>`to_char(${salesInvoices.invoiceDate}, 'YYYY-MM')`, v: sql<number>`coalesce(sum(${salesInvoices.total}),0)`.mapWith(Number) })
      .from(salesInvoices).where(and(eq(salesInvoices.company, company), notInArray(salesInvoices.status, ["draft", "cancelled"]), gte(salesInvoices.invoiceDate, from))).groupBy(sql`1`),
  ]);
  const qm = new Map(q.map((r) => [r.m, r.v])), sm = new Map(s.map((r) => [r.m, r.v]));
  return months.map((m) => ({ month: m, quoted: qm.get(m) ?? 0, sales: sm.get(m) ?? 0 }));
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("dashboard");
  const sp = await searchParams;
  // v10 (client, 2 Jan 2027): only roles whose dashboard is switched on see it; the rest see "Dashboard not available"
  if (!dashboardAvailable(user.role, user.id)) {
    return (
      <div className="space-y-6">
        <Flash ok={sp.ok} err={sp.err} />
        <DashboardUnavailable name={user.name} role={user.role} />
      </div>
    );
  }
  const db = await getDb();
  const today = todayIST();
  const company = await getActiveCompany(user); // v7: figures for the company this session works in
  const role: Role = user.role;
  const money = canSeeSellingValues(role);
  const showMargin = canSeeBuyingCost(role); // v5: margin is owner/accounts only (operations and sales see selling values, never margin)
  const show = {
    // v8: each block also needs its area (Settings > Users > Access), so Home never shows or links to a switched-off area
    quotes: money && canReadArea(user, "quotations", "quotations"),
    followups: canRead(user, "followups"),
    deliveries: canRead(user, "orders"),
    receivables: canReadArea(user, "billing", "receivables"),
    payables: canRead(user, "purchases") && ["admin", "accounts", "purchase"].includes(role),
    // v6 (REQ-093): no refill tiles on the engineer's home (admin / owner and Sales keep them)
    refills: canRead(user, "refills") && role !== "engineer",
    visits: (role === "engineer" || canAssignVisits(role)) && canReadArea(user, "surveys", "visits"),
    projects: canRead(user, "projects"),
    stale: ["admin", "purchase", "sales"].includes(role),
    lowStock: ["admin", "purchase", "store"].includes(role),
    // invoiced figures are billing data: only roles that can read billing see the invoiced tile and the chart
    chart: money && canReadArea(user, "quotations", "quotations") && canReadArea(user, "billing", "invoices"),
    profit: money && canReadArea(user, "reports", "profit"),
    approval: role === "admin" && canReadArea(user, "quotations", "quotations"),
    // v10 (client, 26 Dec 2026): no AMC tile for the site engineer (the contracts area is also off for the role)
    amc: ["admin", "sales"].includes(role) && canReadArea(user, "amc", "contracts"),
    // v6 next actions: owner approves surveys, engineer builds and approves the BOQ, Sales and Operations price it
    surveyApprove: role === "admin" && canReadArea(user, "surveys", "surveys"),
    boqWork: (role === "admin" || role === "engineer") && canReadTechBoq(user),
    boqPrice: money && canWriteArea(user, "quotations", "quotations"),
    surveyWatch: role === "sales" || role === "operations",
    // v8: fully delivered orders still to bill (delivery challan before invoice)
    readyToInvoice: canRead(user, "orders") && canReadArea(user, "billing", "invoices"),
  };
  const none = Promise.resolve(null);
  // v10: the site engineer counts only the orders won from technical BOQs he created; others see every order
  const ordersOf = orderScope(user);

  const [qk, pd, rk, pk, rf, pj, stale, low, saved, attention, lines, refills, recent, series, profit, approvals, amc] = await Promise.all([
    show.quotes || show.followups ? quoteKpis(db, today, company) : none,
    show.deliveries ? pendingDeliveryCounts(db, today, company, ordersOf) : none,
    show.receivables ? receivableKpis(db, today, company) : none,
    show.payables ? payableKpis(db, today, company) : none,
    show.refills ? refillKpis(db, today) : none,
    show.projects ? projectKpis(db, company) : none,
    show.stale ? openAlertCount(db, "stale_price") : none,
    show.lowStock ? openAlertCount(db, "low_stock") : none,
    db.select({ m: sql<number>`coalesce(sum(${agentRuns.minutesSaved}),0)`.mapWith(Number) }).from(agentRuns).where(gte(agentRuns.startedAt, istDayStart(monthStart(today)))),
    topAlerts(db, user, 8),
    show.deliveries ? pendingDeliveryLines(db, 8, company, ordersOf) : Promise.resolve([]),
    show.refills ? refillsDueByCustomer(db, today, 10, 6) : Promise.resolve([]),
    canReadArea(user, "quotations", "quotations")
      ? db.select({ id: quotations.id, number: quotations.number, status: quotations.status, quoteDate: quotations.quoteDate, grandTotal: quotations.grandTotal, customer: customers.name })
        .from(quotations).innerJoin(customers, eq(customers.id, quotations.customerId)).where(and(quoteScope(user), eq(quotations.company, company))).orderBy(desc(quotations.createdAt), desc(quotations.id)).limit(6)
      : Promise.resolve([]),
    show.chart ? monthlySeries(db, today, company) : Promise.resolve([]),
    show.profit ? profitKpi(db, today, company) : none,
    show.approval ? approvalKpi(db, company) : none,
    show.amc ? amcKpi(db, today, company) : none,
  ]);
  const readyToBill = show.readyToInvoice ? (await readyToInvoiceOrderIds(db, { company })).length : null;
  const sf = canReadArea(user, "surveys", "surveys") || show.boqWork || show.boqPrice ? await surveyFlowKpis(db, user) : null;
  // 17 Dec: each person's own priorities come first on Home (tasks, follow-ups, visits, dues, approvals, their alerts)
  const [mine, taskPeople] = await Promise.all([
    myPriorities(db, user, today),
    canGiveTasks(role) ? taskAssignees(db, user.id) : Promise.resolve([]),
  ]);
  const vk = show.visits ? await visitKpis(db, user, today) : null;
  const hoursSaved = n(saved[0]?.m) / 60;
  const firstName = user.name.split(" ")[0];
  const hourIST = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  const greet = hourIST < 12 ? "Good morning" : hourIST < 17 ? "Good afternoon" : "Good evening";
  const longDate = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const critical = attention.filter((a) => a.severity === "critical").length;
  const quoteTrend = qk && qk.prevMonthValue > 0 ? ((qk.thisMonthValue - qk.prevMonthValue) / qk.prevMonthValue) * 100 : null;

  // Last full month of invoiced sales against the month before it (same data as the chart).
  const lastFull = series.length >= 2 ? series[series.length - 2] : null;
  const prevFull = series.length >= 3 ? series[series.length - 3] : null;
  const salesTrend = lastFull && prevFull && prevFull.sales > 0 ? ((lastFull.sales - prevFull.sales) / prevFull.sales) * 100 : null;
  const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", timeZone: "UTC" });

  // ------------------------------------------------------------------ metric groups
  /** Each tile gets a data-help id so the help tour can point at it. */
  const tile = (id: string, node: ReactNode) => <div key={id} data-help={`home-metric-${id}`}>{node}</div>;
  const focus: ReactNode[] = [];
  if (show.approval && approvals != null) focus.push(
    tile("approvals", <Metric icon={ClipboardCheck} label="Awaiting your approval" value={qty(approvals)}
      hint={approvals ? "Quotes waiting before they can be sent" : "No quotes waiting"} tone={approvals ? "warn" : "good"} href={hrefIfReadable(user, "/quotations?approval=pending")} />),
  );
  if (vk) focus.push(
    tile("site-visits", <Metric icon={MapPinned} label={role === "engineer" ? "Site visits today" : "Site visits today (team)"} value={qty(vk.today)}
      hint={vk.overdue ? `${vk.overdue} overdue, not marked visited` : vk.upcoming ? `${vk.upcoming} more coming up` : "None planned"}
      tone={vk.overdue ? "bad" : vk.today ? "warn" : "good"} href={hrefIfReadable(user, "/site-visits")} />),
  );
  if (sf && show.surveyApprove) focus.push(
    tile("surveys-approve", <Metric icon={ClipboardList} label="Site surveys to approve" value={qty(sf.toApprove)}
      hint={sf.toApprove ? "Sent by the site engineer for your approval" : "No surveys waiting"} tone={sf.toApprove ? "warn" : "good"} href={hrefIfReadable(user, "/site-surveys?status=recommended")} />),
  );
  if (sf && show.surveyWatch) focus.push(
    tile("surveys-owner", <Metric icon={ClipboardList} label="Surveys with the owner" value={qty(sf.toApprove)}
      hint={sf.readyForBoq ? `${sf.readyForBoq} approved, waiting for the engineer's BOQ` : "Waiting for owner approval"} href={hrefIfReadable(user, "/site-surveys?status=recommended")} />),
  );
  if (sf && show.boqWork) focus.push(
    tile("boq-create", <Metric icon={FilePlus2} label="Surveys ready for a BOQ" value={qty(sf.readyForBoq)}
      hint={sf.readyForBoq ? "Owner approved. Create the BOQ" : "Nothing to create"} tone={sf.readyForBoq ? "warn" : "good"} href={hrefIfReadable(user, "/tech-boq")} />),
    tile("boq-approve", <Metric icon={HardHat} label="BOQs to approve" value={qty(sf.boqToApprove)}
      hint={sf.boqToApprove ? "Specifications to confirm" : "No BOQs waiting"} tone={sf.boqToApprove ? "warn" : "good"} href={hrefIfReadable(user, "/tech-boq")} />),
  );
  if (sf && show.boqPrice) focus.push(
    tile("boq-price", <Metric icon={FileText} label="BOQs to price" value={qty(sf.toPrice)}
      hint={sf.toPrice ? "Saved by the site engineer. Price and send" : "None waiting"} tone={sf.toPrice ? "warn" : "good"} href={hrefIfReadable(user, "/alerts")} />),
  );
  if (show.followups && qk) focus.push(
    tile("followups", <Metric icon={PhoneCall} label="Follow-ups due" value={qty(qk.fuOverdue + qk.fuToday)}
      hint={`${qk.fuToday} today · ${qk.fuOverdue} overdue`} tone={qk.fuOverdue ? "bad" : qk.fuToday ? "warn" : "good"} href={hrefIfReadable(user, "/follow-ups")} />),
  );
  if (show.amc && amc) focus.push(
    tile("amc", <Metric icon={Wrench} label="AMC visits this week" value={qty(amc.due)}
      hint={amc.overdue ? `${amc.overdue} overdue` : "Next 7 days"} tone={amc.overdue ? "bad" : amc.due ? "warn" : "good"} href={hrefIfReadable(user, "/amc")} />),
  );
  if (show.deliveries && pd) focus.push(
    tile("deliveries", <Metric icon={Truck} label="PO lines to deliver" value={qty(pd.total)}
      hint={`${pd.overdue} overdue across ${pd.orders} orders`} tone={pd.overdue ? "bad" : pd.total ? "warn" : "good"} href={hrefIfReadable(user, "/orders")} />),
  );

  const sales: ReactNode[] = [];
  if (show.quotes && qk) {
    sales.push(
      tile("pipeline", <Metric icon={TrendingUp} label="Open pipeline" value={moneyShort(qk.pipeline)} hint={`${qk.pipelineCount} quotes sent or in negotiation`} href={hrefIfReadable(user, "/quotations?status=sent")} />),
      tile("quoted", <Metric icon={FileText} label="Quoted this month" value={moneyShort(qk.thisMonthValue)}
        trend={quoteTrend == null ? undefined : { value: quoteTrend, goodWhen: "up", label: "vs same days last month" }}
        hint={`${qty(qk.thisMonth)} quotes · win rate ${qk.decided ? pct((qk.won / qk.decided) * 100, 0) : "-"} (12 months)`} href={hrefIfReadable(user, "/quotations")} />),
    );
  }
  if (show.chart && lastFull) sales.push(
    tile("invoiced", <Metric icon={Receipt} label={`Invoiced in ${monthName(lastFull.month)}`} value={moneyShort(lastFull.sales)}
      trend={salesTrend == null ? undefined : { value: salesTrend, goodWhen: "up", label: prevFull ? `vs ${monthName(prevFull.month)}` : undefined }}
      hint={salesTrend == null ? "Last full month" : undefined} href={hrefIfReadable(user, "/billing/invoices?period=last_month")} />),
  );

  const moneyTiles: ReactNode[] = [];
  if (readyToBill != null) moneyTiles.push(
    tile("ready-to-invoice", <Metric icon={Receipt} label="Ready to invoice" value={qty(readyToBill)}
      hint={readyToBill ? "Orders fully delivered, not yet billed in full" : "Nothing delivered waiting for a bill"} tone={readyToBill ? "warn" : "good"} href={hrefIfReadable(user, "/orders?ready=1")} />),
  );
  if (show.profit && profit) moneyTiles.push(
    tile("profit", <Metric icon={LineChart} label="Profit this month" value={moneyShort(profit.netProfit)}
      hint={`${moneyShort(profit.sales)} sales · gross ${moneyShort(profit.grossProfit)}${profit.sales ? ` (${pct(profit.grossMarginPct, 0)})` : ""}`}
      tone={profit.netProfit < 0 ? "bad" : profit.sales ? "good" : "default"} href={hrefIfReadable(user, "/reports?tab=pnl")} />),
  );
  if (show.receivables && rk) moneyTiles.push(
    tile("receivables", <Metric icon={Wallet} label="Receivables" value={moneyShort(rk.netDue)}
      hint={`${moneyShort(rk.overdue)} overdue${rk.credits ? ` · after ${moneyShort(rk.credits)} credits and advances` : ""}`} tone={rk.overdue ? "bad" : "default"} href={hrefIfReadable(user, "/billing")} />),
  );
  if (show.payables && pk) moneyTiles.push(
    tile("payables", <Metric icon={ShoppingCart} label="Payables due in 7 days" value={moneyShort(pk.due)}
      hint={`${pk.count} vendor bills, overdue included`} tone={pk.count ? "warn" : "good"} href={hrefIfReadable(user, "/purchases")} />),
  );

  const ops: ReactNode[] = [];
  if (show.refills && rf) ops.push(
    tile("refills", <Metric icon={FireExtinguisher} label="Refills due in 10 days" value={qty(rf.units)}
      hint={`${rf.customers} customers · ${rf.overdue} overdue`} tone={rf.overdue ? "bad" : rf.units ? "warn" : "good"} href={hrefIfReadable(user, "/refills")} />),
  );
  if (show.projects && pj) ops.push(
    tile("projects", <Metric icon={FolderKanban} label="Active projects" value={qty(pj.active)}
      hint={showMargin ? `Average margin ${pj.avgMargin == null ? "-" : pct(pj.avgMargin, 0)}` : "Open the list for site details"}
      tone={showMargin && pj.avgMargin != null && pj.avgMargin < 10 ? "warn" : "default"} href={hrefIfReadable(user, "/projects")} />),
  );
  if (show.stale && stale != null) ops.push(
    tile("stale-prices", <Metric icon={Tags} label="Prices to confirm again" value={qty(stale)} hint="Item groups with old prices" tone={stale ? "warn" : "good"} href={hrefIfReadable(user, "/alerts?agent=stale_price")} />),
  );
  if (show.lowStock && low != null) ops.push(
    tile("low-stock", <Metric icon={Warehouse} label="Low stock items" value={qty(low)} hint="Below the reorder level" tone={low ? "warn" : "good"} href={hrefIfReadable(user, "/alerts?agent=low_stock")} />),
  );

  const groups = [
    { id: "focus", title: "Today's focus", tiles: focus },
    { id: "sales", title: "Sales", tiles: sales },
    { id: "money", title: "Money", tiles: moneyTiles },
    { id: "ops", title: "Operations", tiles: ops },
  ].filter((g) => g.tiles.length > 0);

  type Recent = (typeof recent)[number];
  const recentCols: Column<Recent>[] = [
    { key: "no", header: "Quotation", card: "title", nowrap: true,
      cell: (q) => <Link href={`/quotations/${q.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{q.number}</Link> },
    { key: "customer", header: "Customer", card: "subtitle", className: "max-w-48 truncate", cell: (q) => q.customer },
    { key: "date", header: "Date", nowrap: true, priority: 3, cell: (q) => fmtDate(q.quoteDate) },
    { key: "status", header: "Status", card: "badge", cell: (q) => <StatusPill status={q.status} /> },
    ...(money ? [{ key: "value", header: "Value", align: "right" as const, card: "amount" as const, nowrap: true, cell: (q: Recent) => money0(q.grandTotal) }] : []),
  ];

  const sevIcon: Record<string, { icon: LucideIcon; cls: string; label: string }> = {
    critical: { icon: OctagonAlert, cls: "bg-danger-soft text-danger", label: "Critical" },
    warning: { icon: AlertTriangle, cls: "bg-warning-soft text-warning", label: "Warning" },
    info: { icon: Info, cls: "bg-info-soft text-info", label: "Info" },
  };

  // work waiting in the focus tiles (follow-ups, approvals, visits, deliveries) also counts, not only alerts
  const waiting = (show.approval && approvals ? approvals : 0) + (show.followups && qk ? qk.fuOverdue + qk.fuToday : 0)
    + (show.amc && amc ? amc.overdue : 0) + (show.deliveries && pd ? pd.overdue : 0)
    + (sf ? (show.surveyApprove ? sf.toApprove : 0) + (show.boqWork ? sf.readyForBoq + sf.boqToApprove : 0) + (show.boqPrice ? sf.toPrice : 0) : 0);
  const urgent = mine.items.filter((m) => { const b = bucketOf(m.due, today); return b === "overdue" || b === "today"; }).length;
  const summary = mine.total > 0
    ? `${mine.total} thing${mine.total === 1 ? "" : "s"} on your list${urgent ? `, ${urgent} due today or overdue` : ""}. Start at the top.`
    : attention.length === 0
    ? waiting > 0
      ? `${waiting} item${waiting === 1 ? "" : "s"} waiting on your list today. Start with the tiles below.`
      : "Nothing urgent today, nice and calm."
    : critical > 0
      ? `${critical} critical item${critical === 1 ? "" : "s"} first, then the rest of your list below.`
      : `${attention.length} item${attention.length === 1 ? "" : "s"} could use your attention today.`;

  const nothingAtAll = mine.total === 0 && groups.length === 0 && !show.chart && attention.length === 0 && lines.length === 0 && refills.length === 0 && recent.length === 0;

  return (
    <div className="space-y-6">
      {/* Others' changes: refresh quietly when shown with old data, and every minute while open. */}
      <KeepFresh renderedAt={Date.now()} />
      {/* Hero: home only */}
      <section className="ui-fade-in relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 px-5 py-6 text-white shadow-md sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-accent-400/25 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-brand-400/25 blur-3xl" aria-hidden />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-overline uppercase text-white/80"><CalendarDays className="icon-sm" aria-hidden />{longDate}</p>
            <h1 className="mt-2 font-display text-[1.75rem] font-bold leading-9 tracking-tight sm:text-display">{greet}, {firstName}</h1>
            <p data-help="home-summary" className="mt-1.5 max-w-xl text-sm text-white/90">{ROLES[role]} workspace. {summary}</p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-caption text-white/90 ring-1 ring-inset ring-white/20">
              <Clock className="icon-xs" aria-hidden />
              Agents saved about {qty(Math.round(hoursSaved * 10) / 10)} h of checking this month
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canWriteArea(user, "quotations", "quotations") && (
              <Link href="/quotations/new" data-help="home-new-quote" className={buttonClass("secondary", "lg", "border-transparent text-brand-700 dark:text-brand-300")}>
                <Plus className="icon-sm" aria-hidden /> New quotation
              </Link>
            )}
            {role === "admin" && canReadArea(user, "reports", "owner") && (
              <Link href="/reports/owner" data-help="home-owner-report" className={buttonClass("ghost", "lg", "bg-white/15 text-white ring-1 ring-inset ring-white/25 hover:bg-white/25 hover:text-white")}>
                <BarChart3 className="icon-sm" aria-hidden /> Today&apos;s report
              </Link>
            )}
            {viewsFor(user).includes("accounts") && (role === "accounts" || role === "admin") && (
              <Link href={`${DASHBOARD_PATH}?view=accounts&period=today`} data-help="home-end-of-day" className={buttonClass("secondary", "lg", "border-transparent text-brand-700 dark:text-brand-300")}>
                <Scale className="icon-sm" aria-hidden /> End of day dues
              </Link>
            )}
            {viewsFor(user).length > 0 && (
              <Link href={DASHBOARD_PATH} data-help="home-role-dashboard" className={buttonClass("ghost", "lg", "bg-white/15 text-white ring-1 ring-inset ring-white/25 hover:bg-white/25 hover:text-white")}>
                <LayoutDashboard className="icon-sm" aria-hidden /> {dashboardButtonLabel(role)}
              </Link>
            )}
            <Link href="/alerts" data-help="home-view-alerts" className={buttonClass("ghost", "lg", "bg-white/15 text-white ring-1 ring-inset ring-white/25 hover:bg-white/25 hover:text-white")}>
              <Bell className="icon-sm" aria-hidden /> View alerts
            </Link>
          </div>
        </div>
      </section>

      <Flash ok={sp.ok} err={sp.err} />
      <div data-help="home-priorities"><SectionCard title="Your priorities" icon={ListTodo} count={mine.total} flush
        description="Overdue first, then today, then tasks and items with no date, then what is coming up"
        actions={<CardLink href="/tasks">{canGiveTasks(role) ? "Team tasks" : "My tasks"}</CardLink>}
        empty={mine.items.length === 0 && "Nothing waiting on you right now. Nice work."}>
        <ul className="divide-y divide-line">
          {mine.items.map((p) => {
            const b = bucketOf(p.due, today);
            return (
              <li key={p.key} className="flex min-h-14 items-start gap-3 px-4 py-3 sm:px-5">
                <span className={cx("mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-caption font-medium",
                  p.task ? "bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200" : "bg-muted text-ink-soft")}>{p.kind}</span>
                <span className="min-w-0 flex-1">
                  <Link href={p.href} className="block text-sm font-medium text-ink hover:underline">{p.title}</Link>
                  {p.sub && <span className="block truncate text-caption text-ink-soft">{p.sub}</span>}
                </span>
                <span className={cx("shrink-0 text-right text-caption", b === "overdue" ? "font-medium text-danger" : b === "today" ? "font-medium text-warning" : "text-ink-soft")}>
                  {p.due ? describeDue(p.due, today) : p.task ? "No due date" : ""}
                </span>
                {p.taskId && (
                  <form action={completeTaskAction.bind(null, p.taskId)} className="shrink-0">
                    <input type="hidden" name="back" value="/" />
                    <SubmitButton size="sm" variant="secondary" pendingText="Saving…" aria-label={`Mark done: ${p.title}`}><CheckCircle2 className="icon-sm" aria-hidden /> Done</SubmitButton>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        {mine.total > mine.items.length && <p className="border-t border-line px-4 py-2 text-caption text-ink-soft sm:px-5">{mine.total - mine.items.length} more below in the tiles and alerts.</p>}
      </SectionCard></div>

      {canGiveTasks(role) && (
        <div data-help="home-give-task"><SectionCard title="Give a task" icon={ListTodo} description="Pick the person, write the note and save. The due date is optional."
          actions={<CardLink href="/tasks">Open tasks and who has them</CardLink>}>
          <GiveTaskForm people={taskPeople} back="/" today={today} compact />
        </SectionCard></div>
      )}

      {/* Role-based summary */}
      {groups.map((g) => (
        <section key={g.id} aria-labelledby={`kpi-${g.id}`} data-help={`home-group-${g.id}`}>
          <h2 id={`kpi-${g.id}`} className="mb-2 text-overline uppercase text-ink-soft">{g.title}</h2>
          <MetricStrip className={cx(g.tiles.length === 3 && "lg:grid-cols-3", g.tiles.length === 2 && "lg:grid-cols-2")}>{g.tiles}</MetricStrip>
        </section>
      ))}
      <ControlStrip db={db} role={role} user={user} /> {/* v5 owner / operations control metrics */}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-4">
          <div data-help="home-attention"><SectionCard title="Needs your attention" icon={Bell} count={attention.length} flush
            actions={<CardLink href="/alerts">All alerts</CardLink>}
            empty={attention.length === 0 && "All clear. The agents found nothing for you today."}>
            <ul className="divide-y divide-line">
              {attention.map((a) => {
                const s = sevIcon[a.severity] ?? sevIcon.info;
                const Icon = s.icon;
                const late = a.dueDate != null && a.dueDate < today;
                return (
                  <li key={a.id}>
                    <Link href={a.link && canOpen(user, a.link) ? a.link : "/alerts"} className="flex min-h-14 items-start gap-3 px-4 py-3 hover:bg-muted sm:px-5">
                      <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-lg", s.cls)}><Icon className="icon-sm" aria-label={s.label} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-ink">{a.title}</span>
                        {a.dueDate && <span className={cx("text-caption", late ? "font-medium text-danger" : "text-ink-soft")}>Due {fmtDate(a.dueDate)}</span>}
                      </span>
                      {a.severity === "critical" && <StatusPill status="critical" label="Critical" className="shrink-0 max-sm:hidden" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </SectionCard></div>

          {show.chart && series.length > 0 && (
            <div data-help="home-chart"><SectionCard title="Sales vs quotes" description="Last 6 months, by month" icon={BarChart3} actions={show.profit ? <CardLink href="/reports">Reports</CardLink> : undefined}>
              <BarChart data={series} title="Invoiced sales and quoted value for the last six months" description="The table below has the same numbers."
                category={(d) => chartMonth(d.month)} categoryLong={(d) => chartMonth(d.month, false)} width={640} height={240} table
                emptyText="No quotes or invoices yet"
                series={[
                  { key: "sales", label: "Sales (invoiced)", shortLabel: "Sales", value: (d) => d.sales },
                  { key: "quoted", label: "Quoted (sent quotes)", shortLabel: "Quoted", value: (d) => d.quoted },
                ]} />
            </SectionCard></div>
          )}

          {recent.length > 0 && (
            <div data-help="home-recent-quotes"><SectionCard title="Recent quotations" icon={FileText} flush actions={<CardLink href="/quotations">All quotations</CardLink>}>
              <ResponsiveTable flush rows={recent} columns={recentCols} rowKey={(q) => q.id} caption="Recent quotations" />
            </SectionCard></div>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          {show.deliveries && (
            <div data-help="home-deliveries"><SectionCard title="Pending deliveries" icon={Truck} flush actions={<CardLink href="/orders">All orders</CardLink>}
              empty={lines.length === 0 && "Every customer PO line has been delivered."}>
              <ul className="divide-y divide-line">
                {lines.map((l) => {
                  const late = l.expected ? daysBetween(l.expected, today) : null;
                  return (
                    <li key={l.lineId}>
                      <Link href={`/orders/${l.orderId}`} className="flex min-h-14 items-start justify-between gap-3 px-4 py-3 hover:bg-muted sm:px-5">
                        <span className="min-w-0">
                          <span className="block truncate text-sm text-ink">{l.description}</span>
                          <span className="block truncate text-caption text-ink-soft">{l.poNumber ? `PO ${l.poNumber}` : l.orderNumber} · {l.customer}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-medium tabular-nums text-ink">{qty(pendingQtyOf(l))} {l.uom}</span>
                          <span className={cx("block text-caption", late != null && late > 0 ? "font-medium text-danger" : "text-ink-soft")}>
                            {l.expected ? describeDue(l.expected, today) : "No date set"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </SectionCard></div>
          )}

          {show.refills && (
            <div data-help="home-refills"><SectionCard title="Refills due in 10 days" icon={FireExtinguisher} flush actions={<CardLink href="/refills">Refill tracker</CardLink>}
              empty={refills.length === 0 && "No refills due in the next 10 days."}>
              <ul className="divide-y divide-line">
                {refills.map((r) => (
                  <li key={r.customerId}>
                    <Link href={`/refills?customer=${r.customerId}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-muted sm:px-5">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink">{r.customer}</span>
                        <span className="block text-caption text-ink-soft">{r.units} extinguisher{r.units === 1 ? "" : "s"}{r.phone ? ` · ${r.phone}` : ""}</span>
                      </span>
                      <span className={cx("shrink-0 text-caption", r.due < today ? "font-medium text-danger" : "text-ink-soft")}>{describeDue(r.due, today)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </SectionCard></div>
          )}
        </div>
      </div>

      {nothingAtAll && <EmptyState title="Nothing pending">Your daily summary shows here as work comes in.</EmptyState>}
    </div>
  );
}
