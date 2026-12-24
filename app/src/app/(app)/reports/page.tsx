import Link from "@/components/link";
import { getActiveCompany } from "@/lib/active-company";
import type { ReactNode } from "react";
import { BarChart3, Download, Table2 } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { canRead, canReadArea, canSeeBuyingCost, hrefIfReadable } from "@/lib/rbac";
import { searchString } from "@/lib/url";
import { EXPENSE_CATEGORIES, PROJECT_STATUSES, SYSTEMS } from "@/lib/constants";
import { fmtDate, money0, moneyShort, pct, qty, todayIST } from "@/lib/format";
import {
  customerProfitability, financialYearOptions, itemMargins, monthLabel, monthlyPnl, orderProfitability, projectProfitability,
  type CustomerProfit, type ItemMargin, type OrderPnl, type PnlReport, type ProjectProfit,
} from "@/lib/reports";
import { quotedVsActual, type QuotedVsActualRow } from "@/lib/estimate-data";
import { lossReport, type LossRow, type LossSummary } from "@/lib/loss-report";
import { leadTypeReport, type EmployeeLeadStat, type LeadTypeReport, type LeadTypeRow } from "@/lib/lead-type-report";
import { leadSourceLabel, leadStatusLabel, leadTypeLabel } from "@/lib/leads";
import { LOST_CATEGORY_LABEL } from "@/lib/lost-reasons";
import { EmptyState, Flash, Input, LinkButton, Select, buttonClass, cx } from "@/components/ui";
import {
  BarChart, Callout, ListEmpty, ListFilters, ListPage, Metric, MetricStrip, ProgressBar, ResponsiveTable, SectionCard, StatusPill, Tabs, statusLabel,
  type Column,
} from "@/components/patterns";
import { REPORT_TABS, SALESPERSON_TABS, expenseRange, parseReportParams, periodLabel, type ReportParams, type ReportSP, type ReportTab } from "./_lib/params";
import { expensesByTarget, type ExpenseByTargetRow } from "@/lib/expense-targets-server";
import { COST_TARGET_KINDS, COST_TARGET_LABEL, targetHref } from "@/lib/expense-targets";
import { AutoSubmitForm } from "@/components/auto-submit-form";
import { SalespersonFilter } from "@/components/salesperson-select";
import { canFilterBySalesperson } from "@/lib/salesperson";
import { salespersonFilterOptions } from "@/lib/salesperson-server";
import { salesBySalesperson, type SalespersonSummaryRow } from "@/lib/salesperson-reports";
import { NOT_GROUPED, salesByItemGroup, type GroupSalesRow, type ItemSalesRow, type SalesByGroup } from "@/lib/sales-by-group";
import { asc } from "drizzle-orm";
import { customers } from "@/db/schema";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports and profit" };

const TITLE = "Reports and profit";

/** Colour for a margin percentage: loss, thin (under 10%) or healthy. */
const marginTone = (m: number, hasRevenue = true) =>
  !hasRevenue ? "text-ink-faint" : m < 0 ? "font-semibold text-danger" : m < 10 ? "text-warning" : "text-success";

const linkCls = "rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300";

/** What each report tab hands to ListPage. */
type TabView = {
  stats?: ReactNode; notices?: ReactNode; filters?: ReactNode; isEmpty?: boolean; empty?: ReactNode; summary?: ReactNode; content: ReactNode;
};

export default async function ReportsPage({ searchParams }: { searchParams: Promise<ReportSP & { ok?: string; err?: string }> }) {
  const user = await requireUser("reports", "profit");
  const sp = await searchParams;
  const today = todayIST();
  const p = parseReportParams(sp, today);
  if (!canFilterBySalesperson(user.role)) p.salesperson = user.id; // v9: Sales sees only their own

  if (!canSeeBuyingCost(user.role)) {
    return (
      <ListPage title={TITLE} density={false} notices={<Flash ok={sp.ok} err={sp.err} />} isEmpty
        empty={<EmptyState title="These reports show buying prices">Ask the admin if you need access.</EmptyState>} />
    );
  }

  const db = await getDb();
  const company = await getActiveCompany(user); // v7: reports are per company
  const exportHref = `/reports/export?${searchString({ tab: p.tab, fy: p.fy, q: p.q, kind: p.kind, sort: p.sort, status: p.status, system: p.system, flagged: p.flagged, from: p.from, to: p.to, target: p.target, category: p.category, sp: p.salesperson != null ? String(p.salesperson) : undefined, customer: p.customerId })}`;
  // v9: salesperson filter on the tabs that can be split by salesperson
  const spSel = SALESPERSON_TABS.includes(p.tab) && canFilterBySalesperson(user.role)
    ? <SalespersonFilter options={await salespersonFilterOptions(db)} value={p.salesperson ?? ""} />
    : null;
  const spv = p.salesperson ?? null;

  /** Summary cards link out only where this user can read the target. */
  const to: LinkTo = (href) => hrefIfReadable(user, href);
  let view: TabView;
  if (p.tab === "pnl") view = pnlView(await monthlyPnl(db, { ...p.range!, company, salesperson: spv }), p, today, to, spSel);
  else if (p.tab === "orders") view = ordersView(await orderProfitability(db, { from: p.range?.from, to: p.range?.to, q: p.q, kind: p.kind, sort: p.sort, company, salesperson: spv }), p, today, canRead(user, "orders"), to, spSel);
  else if (p.tab === "groups") {
    const [data, custList] = await Promise.all([
      salesByItemGroup(db, { ...expenseRange(p), company, salesperson: spv, customerId: p.customerId }),
      db.select({ id: customers.id, name: customers.name }).from(customers).orderBy(asc(customers.name)),
    ]);
    view = groupsView(data, p, today, spSel, custList);
  } else if (p.tab === "salespeople") view = salespeopleView(await salesBySalesperson(db, { ...(p.range ?? {}), company, salesperson: spv }), p, today, to, spSel);
  else if (p.tab === "projects") view = projectsView(await projectProfitability(db, { status: p.status, company }), p, to);
  else if (p.tab === "customers") view = customersView(await customerProfitability(db, { q: p.q, company }), p, canRead(user, "customers"));
  else if (p.tab === "quoted") view = quotedView(await quotedVsActual(db, { q: p.q, company }), p, canRead(user, "quotations"), to);
  else if (p.tab === "expenses") view = expensesView(await expensesByTarget(db, { ...expenseRange(p), company, kind: p.target, category: p.category, salesperson: spv }), p, today, to, spSel);
  else if (p.tab === "leads") view = leadsView(await leadTypeReport(db, p.range, { person: typeof spv === "number" ? spv : undefined }), p, today, canRead(user, "leads"), to, spSel);
  else if (p.tab === "losses") view = lossesView(await lossReport(db, p.range, { salesperson: spv }), p, today, canRead(user, "quotations"), canRead(user, "leads"), to, spSel);
  else view = itemsView(await itemMargins(db, { q: p.q, system: p.system, today, onlyFlagged: p.flagged }), p);

  return (
    <ListPage
      title={TITLE}
      subtitle="See what you made on every sale: what you bought it for, what you sold it at, month by month, order by order and project by project."
      primaryAction={canReadArea(user, "reports", "owner") && <LinkButton href="/reports/owner" data-help="reports-owner"><BarChart3 className="icon-sm" aria-hidden /> Owner&apos;s report</LinkButton>}
      secondaryActions={
        // A plain link: the export is a route handler that returns a file, so it must not be prefetched.
        <a href={exportHref} className={buttonClass("secondary")} data-help="reports-export"><Download className="icon-sm" aria-hidden /> Download Excel</a>
      }
      notices={<><Flash ok={sp.ok} err={sp.err} />{view.notices}</>}
      stats={view.stats && <div data-help="reports-stats">{view.stats}</div>}
      tabs={
        <Tabs label="Report sections" basePath="/reports" active={p.tab}
          items={(Object.keys(REPORT_TABS) as ReportTab[]).map((t) => ({ id: t, label: <span data-help={`reports-tab-${t}`}>{REPORT_TABS[t]}</span> }))} />
      }
      filters={view.filters && <div data-help="reports-filters">{view.filters}</div>}
      isEmpty={view.isEmpty}
      empty={view.empty}
      resultSummary={view.summary}
    >
      {view.content}
    </ListPage>
  );
}

// ------------------------------------------------------------------------------------------------ filters
function PeriodSelect({ p, today, all }: { p: ReportParams; today: string; all?: boolean }) {
  return (
    <Select name="fy" defaultValue={p.fy} aria-label="Period" data-help="reports-period">
      {all ? <option value="all">All time</option> : <option value="last12">Last 12 months</option>}
      {all && <option value="last12">Last 12 months</option>}
      {financialYearOptions(today, 5).map((fy) => <option key={fy} value={fy}>FY {fy}</option>)}
    </Select>
  );
}

/** Returns the href when the current user may open it, else undefined (card stays plain). */
type LinkTo = (href: string) => string | undefined;
/** Invoice list for a report period (all time when there is no range). */
const invoicesFor = (p: ReportParams) => (p.range ? `/billing/invoices?from=${p.range.from}&to=${p.range.to}` : "/billing/invoices");

const clearHref = (tab: ReportTab) => (tab === "pnl" ? "/reports" : `/reports?tab=${tab}`);

function Footnote({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-caption text-ink-soft">{children}</p>;
}

// ------------------------------------------------------------------------------------------------ a) monthly P&L
function pnlView(report: PnlReport, p: ReportParams, today: string, to: LinkTo, spSel?: ReactNode): TabView {
  const { months, total } = report;
  const current = months.find((m) => m.month === today.slice(0, 7));
  type M = (typeof months)[number];
  const cols: Column<M>[] = [
    { key: "month", header: "Month", card: "title", nowrap: true, cell: (m) => monthLabel(m.month) },
    { key: "sales", header: "Sales", align: "right", card: "amount", nowrap: true,
      cell: (m) => <>{money0(m.sales)}{m.creditNotes > 0 && <div className="text-caption font-normal text-ink-soft">after {money0(m.creditNotes)} credit notes</div>}</> },
    { key: "cogs", header: "Cost of goods", align: "right", nowrap: true, cell: (m) => money0(m.cogs) },
    { key: "gross", header: "Gross profit", align: "right", nowrap: true, cell: (m) => <span className={cx(m.grossProfit < 0 && "text-danger")}>{money0(m.grossProfit)}</span> },
    { key: "grossPct", header: "Gross %", align: "right", priority: 3, cell: (m) => <span className={marginTone(m.grossMarginPct, m.sales !== 0)}>{m.sales ? pct(m.grossMarginPct) : "-"}</span> },
    { key: "exp", header: "Expenses", align: "right", nowrap: true, cell: (m) => money0(m.expenses) },
    { key: "net", header: "Net profit", align: "right", nowrap: true,
      cell: (m) => <span className={cx("font-medium", m.netProfit < 0 ? "text-danger" : "text-ink")}>{money0(m.netProfit)}</span> },
    { key: "netPct", header: "Net %", align: "right", cell: (m) => <span className={marginTone(m.netMarginPct, m.sales !== 0)}>{m.sales ? pct(m.netMarginPct) : "-"}</span> },
  ];
  return {
    stats: (
      <MetricStrip>
        <Metric href={to(invoicesFor(p))} label={`Sales, ${periodLabel(p.fy).toLowerCase()}`} value={moneyShort(total.sales)} hint="Invoiced less credit notes, before GST" />
        <Metric href={`/reports?tab=orders&fy=${p.fy}&sort=profit_desc`} label="Gross profit" value={moneyShort(total.grossProfit)} hint={`${pct(total.grossMarginPct)} of sales`} tone={total.grossProfit < 0 ? "bad" : "good"} />
        <Metric href={to("/expenses?status=approved")} label="Net profit" value={moneyShort(total.netProfit)} hint={`After ${moneyShort(total.expenses)} expenses · ${pct(total.netMarginPct)}`} tone={total.netProfit < 0 ? "bad" : "good"} />
        {current ? (
          <Metric href={to("/billing/invoices?period=month")} label="This month so far" value={moneyShort(current.netProfit)} hint={`Net profit on ${moneyShort(current.sales)} sales`} tone={current.netProfit < 0 ? "bad" : "default"} />
        ) : (
          <Metric href={`/reports?tab=items`} label="Cost of goods" value={moneyShort(total.cogs)} hint="Delivered and issued to sites" />
        )}
      </MetricStrip>
    ),
    notices: report.deliveryLinesWithoutCost > 0 && (
      <Callout tone="warning" title={`${report.deliveryLinesWithoutCost} delivered line${report.deliveryLinesWithoutCost === 1 ? " was" : "s were"} recorded without a cost`}>
        Cost of goods is a little low and profit a little high. Usually these are older deliveries made before costs were tracked.
      </Callout>
    ),
    filters: (
      <ListFilters searchName={false} hidden={{ tab: "pnl" }} clearHref={clearHref("pnl")} activeCount={(p.fy !== "last12" ? 1 : 0) + (p.salesperson != null ? 1 : 0)}>
        <PeriodSelect p={p} today={today} />
        {spSel}
      </ListFilters>
    ),
    summary: periodLabel(p.fy),
    content: (
      <div className="space-y-4">
        <div data-help="reports-chart"><SectionCard title="Month by month" description={periodLabel(p.fy)} icon={BarChart3}>
          <BarChart data={months} title="Monthly sales, cost of goods, expenses and net profit" description="The table below has the same numbers."
            category={(m) => monthLabel(m.month, true)} categoryLong={(m) => monthLabel(m.month)}
            emptyText="No sales, deliveries or expenses in this period"
            series={[
              { key: "sales", label: "Sales", value: (m) => m.sales },
              { key: "cogs", label: "Cost of goods", value: (m) => m.cogs },
              { key: "expenses", label: "Expenses", value: (m) => m.expenses },
            ]}
            line={{ key: "net", label: "Net profit", value: (m) => m.netProfit }}
            tooltipExtra={(m) => [["Gross profit", money0(m.grossProfit)]]} />
        </SectionCard></div>
        <div data-help="reports-pnl-table"><SectionCard title="The numbers behind the chart" icon={Table2} flush>
          <ResponsiveTable flush rows={months} columns={cols} rowKey={(m) => m.month} caption="Monthly profit and loss"
            footerRows={[{
              label: "Total",
              cells: {
                sales: money0(total.sales), cogs: money0(total.cogs), gross: money0(total.grossProfit), grossPct: pct(total.grossMarginPct),
                exp: money0(total.expenses), net: { value: money0(total.netProfit), className: cx(total.netProfit < 0 && "text-danger") }, netPct: pct(total.netMarginPct),
              },
            }]} />
        </SectionCard></div>
        <Footnote>
          How this is worked out: sales are invoices less credit notes (before GST) by invoice date. Cost of goods is what delivered supply orders cost us,
          plus materials issued to project sites, less site returns and customer returns put back in stock. Purchases only count once the goods are delivered or issued.
          Expenses are approved vouchers by voucher date.
          {p.salesperson != null && " For one salesperson: their invoices and credit notes, the cost of their orders and projects, and only the vouchers charged to their orders and projects (office expenses are not split)."}
        </Footnote>
      </div>
    ),
  };
}

// ------------------------------------------------------------------------------------------------ b) orders
function ordersView(rows: OrderPnl[], p: ReportParams, today: string, canOrders: boolean, to: LinkTo, spSel?: ReactNode): TabView {
  const t = rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, cost: a.cost + r.cost, profit: a.profit + r.grossProfit }), { revenue: 0, cost: 0, profit: 0 });
  const losing = rows.filter((r) => r.revenue > 0 && r.grossProfit < 0).length;
  const active = [p.q, p.kind, p.fy !== "all" ? p.fy : undefined, p.sort !== "margin_asc" ? p.sort : undefined, p.salesperson != null ? "sp" : undefined].filter(Boolean).length;
  const cols: Column<OrderPnl>[] = [
    { key: "order", header: "Order", card: "title",
      cell: (r) => (
        <>
          {canOrders ? <Link href={`/orders/${r.orderId}`} className={linkCls}>{r.number}</Link> : <span className="font-medium">{r.number}</span>}
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-caption font-normal text-ink-soft">
            {fmtDate(r.orderDate)}{r.customerPoNumber ? ` · PO ${r.customerPoNumber}` : ""}
            {r.supplyOnly ? <StatusPill semantic="info" label="Supply" noDot /> : <StatusPill semantic="progress" label={`Project ${r.projectCode ?? ""}`} noDot />}
            {r.linesWithoutCost > 0 && <StatusPill semantic="warning" label={`${r.linesWithoutCost} without cost`} noDot />}
          </div>
        </>
      ) },
    { key: "customer", header: "Customer", card: "subtitle", className: "max-w-52 truncate", cell: (r) => r.customerName },
    { key: "sp", header: "Salesperson", priority: 3, nowrap: true, className: "text-ink-soft", cell: (r) => r.salesperson ?? "-" },
    { key: "revenue", header: "Revenue", align: "right", nowrap: true,
      cell: (r) => <>{money0(r.revenue)}{r.creditNotes > 0 && <div className="text-caption text-ink-soft">less {money0(r.creditNotes)} CN</div>}</> },
    { key: "cost", header: "Cost", align: "right", nowrap: true, priority: 3, cell: (r) => money0(r.cost) },
    { key: "profit", header: "Gross profit", align: "right", card: "amount", nowrap: true,
      cell: (r) => <span className={cx("font-medium", r.grossProfit < 0 ? "text-danger" : "text-ink")}>{money0(r.grossProfit)}</span> },
    { key: "margin", header: <span data-help="reports-orders-margin">Margin</span>, label: "Margin", align: "right", nowrap: true,
      cell: (r) => <span className={marginTone(r.marginPct, r.revenue !== 0)}>{r.revenue ? pct(r.marginPct) : "Not billed"}</span> },
    { key: "expenses", header: "Expenses", align: "right", nowrap: true, priority: 3,
      cell: (r) => r.supplyOnly ? <>{money0(r.expenses)}{r.pendingExpenses > 0 && <div className="text-caption font-normal text-warning">{money0(r.pendingExpenses)} pending</div>}</> : <span className="text-caption text-ink-faint">On project</span> },
    { key: "net", header: "After expenses", align: "right", nowrap: true, priority: 3,
      cell: (r) => <span className={cx(r.netProfit < 0 ? "text-danger" : "text-ink")}>{money0(r.netProfit)}</span> },
    { key: "delivered", header: "Delivered", cell: (r) => <ProgressBar value={r.deliveredPct} label="Delivered" /> },
  ];
  return {
    stats: (
      <MetricStrip>
        <Metric label="Orders" value={qty(rows.length)} hint={periodLabel(p.fy)} />
        <Metric href={to(invoicesFor(p))} label="Revenue" value={moneyShort(t.revenue)} hint="Invoiced less credit notes" />
        <Metric href={`/reports?tab=orders&fy=${p.fy}&sort=profit_desc`} label="Gross profit" value={moneyShort(t.profit)} hint={t.revenue ? `${pct((t.profit / t.revenue) * 100)} margin` : undefined} tone={t.profit < 0 ? "bad" : "good"} />
        <Metric label="Orders losing money" value={qty(losing)} tone={losing ? "bad" : "good"} hint="Billed, but cost more than revenue" />
      </MetricStrip>
    ),
    filters: (
      <ListFilters q={p.q} placeholder="Order, customer PO or customer" hidden={{ tab: "orders" }} clearHref={clearHref("orders")} activeCount={active}>
        <PeriodSelect p={p} today={today} all />
        <Select name="kind" defaultValue={p.kind ?? ""} aria-label="Order type">
          <option value="">All orders</option>
          <option value="supply">Supply only</option>
          <option value="project">Project orders</option>
        </Select>
        {spSel}
        <Select name="sort" defaultValue={p.sort} aria-label="Sort" data-help="reports-orders-sort">
          <option value="margin_asc">Lowest margin first</option>
          <option value="margin_desc">Highest margin first</option>
          <option value="profit_desc">Biggest profit first</option>
          <option value="revenue_desc">Biggest revenue first</option>
          <option value="date_desc">Newest first</option>
        </Select>
      </ListFilters>
    ),
    isEmpty: rows.length === 0,
    empty: <ListEmpty filtered={active > 0} noun="orders" clearHref={clearHref("orders")}>Order profit shows once a customer order is invoiced or delivered.</ListEmpty>,
    summary: `${rows.length} order${rows.length === 1 ? "" : "s"}`,
    content: (
      <>
        <div data-help="reports-orders-table"><ResponsiveTable tall rows={rows} columns={cols} rowKey={(r) => r.orderId} caption="Order profit" /></div>
        <Footnote>Revenue is invoiced value before GST less posted credit notes. Cost is each delivered line at the cost on the day it went out, less goods returned to stock.</Footnote>
      </>
    ),
  };
}

// ------------------------------------------------------------------------------------------------ expenses by cost target (v8)
function expensesView(rows: ExpenseByTargetRow[], p: ReportParams, today: string, to: LinkTo, spSel?: ReactNode): TabView {
  const t = rows.reduce((a, r) => ({ approved: a.approved + r.approved, pending: a.pending + r.pending, overhead: a.overhead + (r.kind === "overhead" ? r.approved : 0) }), { approved: 0, pending: 0, overhead: 0 });
  const range = expenseRange(p);
  const label = p.from || p.to ? `${p.from ? fmtDate(p.from) : "Start"} to ${p.to ? fmtDate(p.to) : "today"}` : periodLabel(p.fy);
  const active = [p.fy !== "all" ? p.fy : undefined, p.from, p.to, p.target, p.category, p.salesperson != null ? "sp" : undefined].filter(Boolean).length;
  const cols: Column<ExpenseByTargetRow>[] = [
    { key: "target", header: "Charged to", card: "title", className: "max-w-72 whitespace-normal",
      cell: (r) => {
        const href = r.kind !== "overhead" && r.targetId ? to(targetHref({ kind: r.kind, id: r.targetId }) ?? "") : undefined;
        return <>{href ? <Link href={href} className={linkCls}>{r.label}</Link> : <span className="font-medium">{r.label}</span>}<div className="text-caption font-normal text-ink-soft">{COST_TARGET_LABEL[r.kind]}</div></>;
      } },
    { key: "category", header: "Category", card: "subtitle", cell: (r) => EXPENSE_CATEGORIES[r.category as keyof typeof EXPENSE_CATEGORIES] ?? r.category },
    { key: "vouchers", header: "Vouchers", align: "right", priority: 3, cell: (r) => qty(r.vouchers) },
    { key: "approved", header: "Approved", align: "right", card: "amount", nowrap: true, cell: (r) => money0(r.approved) },
    { key: "pending", header: "Pending", align: "right", nowrap: true, cell: (r) => <span className={cx(r.pending ? "text-warning" : "text-ink-faint")}>{money0(r.pending)}</span> },
  ];
  return {
    stats: (
      <MetricStrip>
        <Metric href={to(`/expenses?status=approved&month=all`)} label="Approved expenses" value={moneyShort(t.approved)} hint={label} />
        <Metric href={to(`/expenses?status=pending&month=all`)} label="Waiting for approval" value={moneyShort(t.pending)} hint="Shown, not counted in any cost yet" tone={t.pending ? "warn" : "good"} />
        <Metric label="Charged to jobs" value={moneyShort(t.approved - t.overhead)} hint="Projects, orders, AMC and service calls" />
        <Metric label="Office / general overhead" value={moneyShort(t.overhead)} hint="Approved, not charged to a job" />
      </MetricStrip>
    ),
    filters: (
      <ListFilters searchName={false} hidden={{ tab: "expenses" }} clearHref={clearHref("expenses")} activeCount={active}>
        <PeriodSelect p={p} today={today} all />
        <Input type="date" name="from" defaultValue={p.from ?? ""} aria-label="From date" data-help="reports-expenses-from" />
        <Input type="date" name="to" defaultValue={p.to ?? ""} aria-label="To date" />
        <Select name="target" defaultValue={p.target ?? ""} aria-label="Charged to" data-help="reports-expenses-target">
          <option value="">Everything</option>
          {COST_TARGET_KINDS.map((k) => <option key={k} value={k}>{COST_TARGET_LABEL[k]}</option>)}
        </Select>
        <Select name="category" defaultValue={p.category ?? ""} aria-label="Category">
          <option value="">All categories</option>
          {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        {spSel}
      </ListFilters>
    ),
    isEmpty: rows.length === 0,
    empty: <ListEmpty filtered={active > 0} noun="expenses" clearHref={clearHref("expenses")}>Approved and pending expense vouchers show here by what they were charged to.</ListEmpty>,
    summary: `${rows.length} row${rows.length === 1 ? "" : "s"}${range.from || range.to ? ` · ${label}` : ""}`,
    content: (
      <>
        <div data-help="reports-expenses-table"><ResponsiveTable tall rows={rows} columns={cols} rowKey={(r) => `${r.kind}:${r.targetId ?? 0}:${r.category}`} caption="Expenses by cost target" /></div>
        <Footnote>By voucher date. Approved vouchers are counted in the cost of what they were charged to; pending ones are shown but not counted. Expenses for an order inside a project are on the project.</Footnote>
      </>
    ),
  };
}

// ------------------------------------------------------------------------------------------------ c) projects
function projectsView(rows: ProjectProfit[], p: ReportParams, to: LinkTo): TabView {
  const t = rows.reduce((a, r) => ({ cv: a.cv + r.contractValue, cost: a.cost + r.actualCost, inv: a.inv + r.invoiced, rec: a.rec + r.received }), { cv: 0, cost: 0, inv: 0, rec: 0 });
  const cols: Column<ProjectProfit>[] = [
    { key: "project", header: "Project", card: "title",
      cell: (r) => (
        <>
          <Link href={`/projects/${r.projectId}`} className={linkCls}>{r.name}</Link>
          <div className="text-caption font-normal text-ink-soft">{r.code} · {r.customerName}</div>
        </>
      ) },
    { key: "status", header: "Status", card: "badge", cell: (r) => <StatusPill status={r.status} /> },
    { key: "contract", header: "Contract", align: "right", nowrap: true, cell: (r) => money0(r.contractValue) },
    { key: "cost", header: "Actual cost", align: "right", nowrap: true, cell: (r) => money0(r.actualCost) },
    { key: "invoiced", header: "Invoiced", align: "right", nowrap: true, priority: 3,
      cell: (r) => <>{money0(r.invoiced)}{r.creditNotes > 0 && <div className="text-caption text-ink-soft">after {money0(r.creditNotes)} CN</div>}</> },
    { key: "received", header: "Received", align: "right", nowrap: true, priority: 3,
      cell: (r) => <>{money0(r.received)}{r.netDue > 0.5 && <div className="text-caption text-warning">{money0(r.netDue)} due</div>}</> },
    { key: "margin", header: "Margin", align: "right", card: "amount", nowrap: true,
      cell: (r) => <><span className={marginTone(r.marginPct, r.contractValue !== 0)}>{r.contractValue ? pct(r.marginPct) : "-"}</span><div className="text-caption font-normal text-ink-soft">{money0(r.margin)}</div></> },
    { key: "budget", header: <span data-help="reports-projects-budget">Budget used</span>, label: "Budget used", cell: (r) => r.budget ? <ProgressBar mode="budget" value={r.budgetUsedPct} label="Budget used" className="min-w-32" /> : <span className="text-caption text-ink-faint">No budget set</span> },
  ];
  return {
    stats: (
      <MetricStrip>
        <Metric href={to(`/projects${p.status ? `?status=${p.status}` : ""}`)} label="Contract value" value={moneyShort(t.cv)} hint={`${rows.length} project${rows.length === 1 ? "" : "s"}`} />
        <Metric href={to(`/projects${p.status ? `?status=${p.status}` : ""}`)} label="Actual cost" value={moneyShort(t.cost)} hint="Materials and approved expenses" />
        <Metric label="Margin on contract" value={moneyShort(t.cv - t.cost)} tone={t.cv - t.cost < 0 ? "bad" : "good"} hint={t.cv ? `${pct(((t.cv - t.cost) / t.cv) * 100)}` : undefined} />
        <Metric href={to("/billing/invoices")} label="Invoiced and received" value={moneyShort(t.inv)} hint={`${moneyShort(t.rec)} received`} />
      </MetricStrip>
    ),
    filters: (
      <ListFilters searchName={false} hidden={{ tab: "projects" }} clearHref={clearHref("projects")} activeCount={p.status ? 1 : 0}>
        <Select name="status" defaultValue={p.status ?? ""} aria-label="Status" data-help="reports-projects-status">
          <option value="">All statuses</option>
          {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </Select>
      </ListFilters>
    ),
    isEmpty: rows.length === 0,
    empty: <ListEmpty filtered={!!p.status} noun="projects" clearHref={clearHref("projects")}>Projects appear once an order is won and a project is opened for it.</ListEmpty>,
    summary: `${rows.length} project${rows.length === 1 ? "" : "s"}`,
    content: (
      <>
        <div data-help="reports-projects-table"><ResponsiveTable tall rows={rows} columns={cols} rowKey={(r) => r.projectId} caption="Project profit" /></div>
        <Footnote>Margin is contract value less actual cost. Actual cost is materials issued to site, less returns, plus approved expense vouchers. Received includes advances.</Footnote>
      </>
    ),
  };
}

// ------------------------------------------------------------------------------------------------ d) customers
function customersView(rows: CustomerProfit[], p: ReportParams, canCustomers: boolean): TabView {
  const cols: Column<CustomerProfit>[] = [
    { key: "customer", header: "Customer", card: "title",
      cell: (r) => (
        <>
          {canCustomers ? <Link href={`/customers/${r.customerId}`} className={linkCls}>{r.name}</Link> : <span className="font-medium">{r.name}</span>}
          {r.projectCount > 0 && <div className="text-caption font-normal text-ink-soft">{r.projectCount} project{r.projectCount === 1 ? "" : "s"}</div>}
        </>
      ) },
    { key: "revenue", header: "Revenue", align: "right", nowrap: true,
      cell: (r) => <>{money0(r.revenue)}{r.creditNotes > 0 && <div className="text-caption text-ink-soft">after {money0(r.creditNotes)} CN</div>}</> },
    { key: "cost", header: "Cost", align: "right", nowrap: true, priority: 3, cell: (r) => money0(r.cost) },
    { key: "profit", header: "Gross profit", align: "right", card: "amount", nowrap: true,
      cell: (r) => <span className={cx("font-medium", r.grossProfit < 0 ? "text-danger" : "text-ink")}>{money0(r.grossProfit)}</span> },
    { key: "margin", header: "Margin", align: "right", cell: (r) => <span className={marginTone(r.marginPct, r.revenue !== 0)}>{r.revenue ? pct(r.marginPct) : "-"}</span> },
    { key: "out", header: "Outstanding", align: "right", nowrap: true, cell: (r) => <span className={cx(r.outstanding > 0.5 && "text-warning")}>{money0(r.outstanding)}</span> },
  ];
  return {
    filters: <ListFilters q={p.q} placeholder="Customer name" hidden={{ tab: "customers" }} clearHref={clearHref("customers")} activeCount={p.q ? 1 : 0} />,
    isEmpty: rows.length === 0,
    empty: <ListEmpty filtered={!!p.q} noun="customers" title={p.q ? undefined : "No sales yet"} clearHref={clearHref("customers")}>Customer profit shows once invoices are raised.</ListEmpty>,
    summary: `${rows.length} customer${rows.length === 1 ? "" : "s"}`,
    content: (
      <>
        <div data-help="reports-customers-table"><ResponsiveTable tall rows={rows} columns={cols} rowKey={(r) => r.customerId} caption="Customer profit" /></div>
        <Footnote>Cost is what supply orders cost us when delivered (less goods returned to stock) plus the actual cost of the customer&apos;s projects. Outstanding includes GST and is after credit notes and unused advances.</Footnote>
      </>
    ),
  };
}

// ------------------------------------------------------------------------------------------------ e) items
function itemsView(rows: ItemMargin[], p: ReportParams): TabView {
  const flagged = rows.filter((r) => r.sellingBelowCost).length;
  const active = [p.q, p.system, p.flagged].filter(Boolean).length;
  const cols: Column<ItemMargin>[] = [
    { key: "item", header: "Item", card: "title",
      cell: (r) => (
        <>
          <Link href={`/items/${r.itemId}`} className={linkCls}>{r.name}</Link>
          <div className="text-caption font-normal text-ink-soft">{r.code} · {r.groupName}</div>
        </>
      ) },
    { key: "flag", header: <span className="sr-only">Flag</span>, label: "Flag", card: "badge",
      cell: (r) => r.sellingBelowCost ? <StatusPill semantic="danger" label="Below cost" /> : null },
    { key: "buy90", header: "Avg buy, 90 days", align: "right", nowrap: true, cell: (r) => money0(r.avgPurchase90) },
    { key: "buyAll", header: "Avg buy, all time", align: "right", nowrap: true, priority: 3, cell: (r) => money0(r.avgPurchaseAll) },
    { key: "latest", header: "Latest cost", align: "right", nowrap: true, cell: (r) => money0(r.latestCost) },
    { key: "sell", header: "Avg sell", align: "right", nowrap: true, priority: 3, cell: (r) => money0(r.avgSale) },
    { key: "last", header: "Last sale", align: "right", nowrap: true,
      cell: (r) => <span className={cx(r.sellingBelowCost && "font-semibold text-danger")}>{money0(r.lastSaleRate)}</span> },
    { key: "qty", header: "Qty sold", align: "right", nowrap: true, priority: 3, cell: (r) => (r.qtySold ? `${qty(r.qtySold)} ${r.uom}` : "-") },
    { key: "margin", header: "Margin", align: "right", card: "amount", nowrap: true,
      cell: (r) => (
        <>
          <span className={r.marginPct == null ? "text-ink-faint" : marginTone(r.marginPct)}>{r.marginPct == null ? "-" : pct(r.marginPct)}</span>
          {r.marginAtLatestPct != null && <div className="text-caption font-normal text-ink-soft">{pct(r.marginAtLatestPct)} at latest cost</div>}
        </>
      ) },
    { key: "dates", header: "Last bought and sold", nowrap: true, priority: 3, className: "text-caption text-ink-soft",
      cell: (r) => <><div>Bought {fmtDate(r.lastPurchaseDate)}</div><div>Sold {fmtDate(r.lastSaleDate)}</div></> },
  ];
  return {
    notices: flagged > 0 && (
      <Callout tone="danger" title={`${flagged} item${flagged === 1 ? " was" : "s were"} last sold below today's buying cost`}>
        Update the selling rate before the next quote.
      </Callout>
    ),
    filters: (
      <ListFilters q={p.q} placeholder="Item name, code, group or make" hidden={{ tab: "items" }} clearHref={clearHref("items")} activeCount={active}>
        <Select name="system" defaultValue={p.system ?? ""} aria-label="System">
          <option value="">All systems</option>
          {Object.entries(SYSTEMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <label data-help="reports-items-flagged" className="inline-flex min-h-9.5 items-center gap-2 px-1 text-sm text-ink">
          <input type="checkbox" name="flagged" value="1" defaultChecked={p.flagged} className="icon-sm accent-brand-600" /> Only selling below cost
        </label>
      </ListFilters>
    ),
    isEmpty: rows.length === 0,
    empty: <ListEmpty filtered={active > 0} noun="items" clearHref={clearHref("items")}>Items appear here once they have been bought or sold at least once.</ListEmpty>,
    summary: `${rows.length} item${rows.length === 1 ? "" : "s"}`,
    content: (
      <>
        <div data-help="reports-items-table"><ResponsiveTable tall rows={rows} columns={cols} rowKey={(r) => r.itemId} caption="Item margins"
          rowClassName={(r) => r.sellingBelowCost && "bg-danger-soft"} /></div>
        <Footnote>Averages are weighted by quantity from the price history of posted purchase bills and issued invoices. Latest cost is the last purchase rate, or the list price when the item has never been bought.</Footnote>
      </>
    ),
  };
}

// ------------------------------------------------------------------------------------------------ f) quoted margin vs actual margin
function quotedView(rows: QuotedVsActualRow[], p: ReportParams, canQuotes: boolean, to: LinkTo): TabView {
  const booked = rows.filter((r) => r.gapPts != null);
  const behind = booked.filter((r) => (r.gapPts ?? 0) < 0).length;
  const est = booked.reduce((a, r) => ({ quoted: a.quoted + r.estimate.quoted, profit: a.profit + r.estimate.profit }), { quoted: 0, profit: 0 });
  const act = booked.reduce((a, r) => ({ value: a.value + (r.actual?.value ?? 0), profit: a.profit + (r.actual?.profit ?? 0) }), { value: 0, profit: 0 });
  const estPct = est.quoted ? (est.profit / est.quoted) * 100 : 0;
  const actPct = act.value ? (act.profit / act.value) * 100 : 0;
  const cols: Column<QuotedVsActualRow>[] = [
    { key: "job", header: "Won quotation", card: "title",
      cell: (r) => (
        <>
          {canQuotes ? <Link href={`/quotations/${r.quotationId}?tab=estimate`} className={linkCls}>{r.number}</Link> : <span className="font-medium">{r.number}</span>}
          <div className="max-w-72 truncate text-caption font-normal text-ink-soft">{r.customerName}{r.projectName ? ` · ${r.projectName}` : ""}</div>
        </>
      ) },
    { key: "via", header: "Actual from", priority: 3,
      cell: (r) => r.actual
        ? <><StatusPill status={r.actual.status} /><div className="mt-0.5 text-caption text-ink-soft">{r.actual.kind === "project" ? "Project" : "Sales order"}{r.actual.final ? "" : ", so far"}</div></>
        : <span className="text-caption text-ink-faint">No order or project yet</span> },
    { key: "quoted", header: "Quoted value", align: "right", nowrap: true, cell: (r) => money0(r.estimate.quoted) },
    { key: "est", header: "Estimated margin", align: "right", nowrap: true,
      cell: (r) => <><span className={marginTone(r.estimate.marginPct)}>{pct(r.estimate.marginPct)}</span><div className="text-caption font-normal text-ink-soft">{money0(r.estimate.profit)}</div></> },
    { key: "act", header: "Actual margin", align: "right", nowrap: true,
      cell: (r) => r.actual?.hasActual
        ? <><span className={marginTone(r.actual.marginPct)}>{pct(r.actual.marginPct)}</span><div className="text-caption font-normal text-ink-soft">{money0(r.actual.profit)}</div></>
        : <span className="text-caption text-ink-faint">Nothing booked yet</span> },
    { key: "gap", header: <span data-help="reports-quoted-gap">Gap</span>, label: "Gap", align: "right", card: "amount", nowrap: true,
      cell: (r) => r.gapPts == null ? <span className="text-ink-faint">-</span>
        : <span className={cx("font-semibold", r.gapPts < 0 ? "text-danger" : "text-success")}>{r.gapPts > 0 ? "+" : ""}{r.gapPts.toFixed(1)} pts</span> },
  ];
  return {
    stats: (
      <MetricStrip>
        <Metric href={to("/quotations?status=won")} label="Won jobs" value={qty(rows.length)} hint={`${booked.length} with costs or billing booked`} />
        <Metric label="Estimated margin" value={pct(estPct)} hint="What the quotations promised" />
        <Metric label="Actual margin" value={booked.length ? pct(actPct) : "-"} hint="What those jobs made so far" tone={booked.length && actPct < estPct ? "warn" : "default"} />
        <Metric label="Jobs below estimate" value={qty(behind)} tone={behind ? "bad" : "good"} hint="Actual margin under the quoted margin" />
      </MetricStrip>
    ),
    filters: <ListFilters q={p.q} placeholder="Quotation, customer or project" hidden={{ tab: "quoted" }} clearHref={clearHref("quoted")} activeCount={p.q ? 1 : 0} />,
    isEmpty: rows.length === 0,
    empty: <ListEmpty filtered={!!p.q} noun="won quotations" clearHref={clearHref("quoted")}>Won quotations appear here with their estimated and actual margin.</ListEmpty>,
    summary: `${rows.length} won quotation${rows.length === 1 ? "" : "s"}, worst gap first`,
    content: (
      <>
        <div data-help="reports-quoted-table"><ResponsiveTable tall rows={rows} columns={cols} rowKey={(r) => r.quotationId} caption="Quoted margin vs actual margin"
          rowClassName={(r) => (r.gapPts != null && r.gapPts <= -5 ? "bg-danger-soft" : undefined)} /></div>
        <Footnote>
          Estimated margin is from the quotation: materials at the quoted cost, labour and overheads from the pricing settings, against the quoted value before GST.
          Actual margin is from the project (contract value less materials issued and approved expenses) or, without a project, from the sales orders (billed less cost of goods delivered).
          Gap is actual minus estimated, in percentage points. Jobs still running show the result so far.
        </Footnote>
      </>
    ),
  };
}

// ------------------------------------------------------------------------------------------------ g) lost business (REQ-077)
function lossesView({ rows, summary }: { rows: LossRow[]; summary: LossSummary }, p: ReportParams, today: string, canQuotes: boolean, canLeads: boolean, to: LinkTo, spSel?: ReactNode): TabView {
  const top = [...summary.byCategory].sort((a, b) => b.value - a.value)[0];
  const legacy = rows.filter((r) => r.legacy).length;
  const cols: Column<LossRow>[] = [
    { key: "rec", header: "Quotation or lead", card: "title",
      cell: (r) => {
        const href = r.kind === "quotation" ? (canQuotes ? `/quotations/${r.id}?tab=details` : null) : (canLeads ? `/leads/${r.id}` : null);
        return (
          <>
            {href ? <Link href={href} className={linkCls}>{r.number}</Link> : <span className="font-medium">{r.number}</span>}
            <div className="max-w-72 truncate text-caption font-normal text-ink-soft">{r.kind === "lead" ? "Lead · " : ""}{r.name}</div>
          </>
        );
      } },
    { key: "date", header: "Lost on", nowrap: true, cell: (r) => fmtDate(r.date) },
    { key: "cat", header: "Reason", cell: (r) => <><span className="font-medium text-ink">{LOST_CATEGORY_LABEL[r.category]}</span>{r.reason && <div className="max-w-80 text-caption text-ink-soft">{r.reason}</div>}</> },
    { key: "by", header: "Salesperson", priority: 3, cell: (r) => r.salesperson ?? <span className="text-ink-faint">Not assigned</span> },
    { key: "value", header: "Value", align: "right", card: "amount", nowrap: true, cell: (r) => money0(r.value) },
  ];
  const catCols: Column<LossSummary["byCategory"][number]>[] = [
    { key: "label", header: "Reason", card: "title", cell: (c) => c.label },
    { key: "count", header: "Lost", align: "right", cell: (c) => qty(c.count) },
    { key: "value", header: "Value lost", align: "right", card: "amount", nowrap: true, cell: (c) => money0(c.value) },
    { key: "share", header: "Share of value", align: "right", priority: 3, cell: (c) => (summary.value ? pct((c.value / summary.value) * 100) : "-") },
  ];
  const monthCols: Column<LossSummary["byMonth"][number]>[] = [
    { key: "month", header: "Month", card: "title", nowrap: true, cell: (m) => monthLabel(m.month) },
    { key: "count", header: "Lost", align: "right", cell: (m) => qty(m.count) },
    { key: "value", header: "Value lost", align: "right", card: "amount", nowrap: true, cell: (m) => money0(m.value) },
  ];
  const personCols: Column<LossSummary["bySalesperson"][number]>[] = [
    { key: "name", header: "Salesperson", card: "title", cell: (s) => s.name },
    { key: "count", header: "Lost", align: "right", cell: (s) => qty(s.count) },
    { key: "value", header: "Value lost", align: "right", card: "amount", nowrap: true, cell: (s) => money0(s.value) },
  ];
  return {
    stats: (
      <MetricStrip>
        <Metric href={to("/quotations?status=lost") ?? to("/leads?status=lost")} label="Lost" value={qty(summary.count)} hint="Quotations and leads" />
        <Metric href={to("/quotations?status=lost") ?? to("/leads?status=lost")} label="Value lost" value={money0(summary.value)} hint="Quoted value, or the lead's estimate" tone={summary.value ? "warn" : "default"} />
        <Metric label="Biggest reason" value={top && top.value > 0 ? top.label : "-"} hint={top && top.value > 0 ? money0(top.value) : undefined} />
      </MetricStrip>
    ),
    filters: (
      <AutoSubmitForm className="flex flex-wrap items-end gap-2" action="/reports" searchName={false}>
        <input type="hidden" name="tab" value="losses" />
        <PeriodSelect p={p} today={today} all />
        {spSel}
      </AutoSubmitForm>
    ),
    isEmpty: rows.length === 0,
    empty: <ListEmpty filtered={p.fy !== "all"} noun="lost quotations or leads" clearHref={clearHref("losses")}>When a quotation or lead is marked lost, it appears here by reason.</ListEmpty>,
    summary: `${rows.length} lost, ${periodLabel(p.fy).toLowerCase()}`,
    content: (
      <div className="space-y-4" data-help="reports-losses">
        <div className="grid gap-4 xl:grid-cols-3">
          <SectionCard title="By reason"><ResponsiveTable rows={summary.byCategory} columns={catCols} rowKey={(c) => c.category} caption="Losses by reason" /></SectionCard>
          <SectionCard title="By month"><ResponsiveTable rows={summary.byMonth} columns={monthCols} rowKey={(m) => m.month} caption="Losses by month" /></SectionCard>
          <SectionCard title="By salesperson"><ResponsiveTable rows={summary.bySalesperson} columns={personCols} rowKey={(s) => s.name} caption="Losses by salesperson" /></SectionCard>
        </div>
        <ResponsiveTable tall rows={rows} columns={cols} rowKey={(r) => `${r.kind}-${r.id}`} caption="Lost quotations and leads" />
        <Footnote>
          A lead that already had a quotation is counted once, through the quotation.
          {legacy > 0 && ` ${legacy} older record${legacy === 1 ? " was" : "s were"} lost before reason categories existed and ${legacy === 1 ? "is" : "are"} counted as Other (the note is kept).`}
        </Footnote>
      </div>
    ),
  };
}

// ------------------------------------------------------------------------------------------------ h) by salesperson (v9)
// ------------------------------------------------------------------------------------------------ leads by employee
function leadsView({ rows, byEmployee, byLeadOf, totals }: LeadTypeReport, p: ReportParams, today: string, canLeads: boolean, to: LinkTo, spSel?: ReactNode): TabView {
  const typeCell = (t: string | null) => t
    ? <span className={cx("font-medium", t === "enquiry" ? "text-info" : "text-warning")}>{leadTypeLabel(t)}</span>
    : <span className="text-ink-faint">Not set</span>;
  const statCols = (who: string): Column<EmployeeLeadStat>[] => [
    { key: "name", header: who, card: "title", cell: (e) => <span className="font-medium text-ink">{e.name}</span> },
    { key: "intro", header: "Introductions", align: "right", cell: (e) => qty(e.introductions) },
    { key: "enq", header: "Enquiries", align: "right", cell: (e) => qty(e.enquiries) },
    { key: "none", header: "Not set", align: "right", priority: 3, cell: (e) => (e.notSet ? qty(e.notSet) : <span className="text-ink-faint">0</span>) },
    { key: "total", header: "Total leads", align: "right", card: "amount", cell: (e) => <span className="font-semibold">{qty(e.total)}</span> },
    { key: "won", header: "Won", align: "right", priority: 3, cell: (e) => qty(e.won) },
    { key: "lost", header: "Lost", align: "right", priority: 3, cell: (e) => qty(e.lost) },
    { key: "open", header: "Open", align: "right", priority: 3, cell: (e) => qty(e.open) },
  ];
  const cols: Column<LeadTypeRow>[] = [
    { key: "lead", header: "Lead", card: "title",
      cell: (r) => (
        <>
          {canLeads ? <Link href={`/leads/${r.id}`} className={linkCls}>{r.number}</Link> : <span className="font-medium">{r.number}</span>}
          <div className="max-w-72 truncate text-caption font-normal text-ink-soft">{r.name}{r.company ? ` · ${r.company}` : ""}</div>
        </>
      ) },
    { key: "date", header: "Added on", nowrap: true, cell: (r) => fmtDate(r.date) },
    { key: "type", header: "Type", cell: (r) => typeCell(r.leadType) },
    { key: "leadOf", header: "Lead of", cell: (r) => r.leadOf ?? <span className="text-ink-faint">Not set</span> },
    { key: "by", header: "Added by", priority: 3, cell: (r) => r.addedBy },
    { key: "source", header: "Source", priority: 3, cell: (r) => leadSourceLabel(r.source) },
    { key: "status", header: "Status", card: "badge", cell: (r) => leadStatusLabel(r.status) },
    { key: "owner", header: "Owner", priority: 3, cell: (r) => r.owner ?? <span className="text-ink-faint">Nobody</span> },
    { key: "value", header: "Est. value", align: "right", card: "amount", nowrap: true, cell: (r) => (r.estValue > 0 ? money0(r.estValue) : "-") },
  ];
  return {
    stats: (
      <MetricStrip>
        <Metric href={to("/leads")} label="Leads added" value={qty(totals.total)} hint={periodLabel(p.fy)} />
        <Metric href={to("/leads?type=introduction")} label="Introductions" value={qty(totals.introductions)} hint="We approached them first" />
        <Metric href={to("/leads?type=enquiry")} label="Enquiries" value={qty(totals.enquiries)} hint="They contacted us first" />
        {totals.notSet > 0 && <Metric href={to("/leads?type=none")} label="Type not set" value={qty(totals.notSet)} hint="Added before this choice existed" tone="warn" />}
      </MetricStrip>
    ),
    filters: (
      <AutoSubmitForm className="flex flex-wrap items-end gap-2" action="/reports" searchName={false}>
        <input type="hidden" name="tab" value="leads" />
        <PeriodSelect p={p} today={today} all />
        {spSel}
      </AutoSubmitForm>
    ),
    isEmpty: rows.length === 0,
    empty: <ListEmpty filtered={p.fy !== "all" || p.salesperson != null} noun="leads" clearHref={clearHref("leads")}>Every lead saved appears here with who added it and whether it was an introduction or an enquiry.</ListEmpty>,
    summary: `${rows.length} lead${rows.length === 1 ? "" : "s"} added, ${periodLabel(p.fy).toLowerCase()}`,
    content: (
      <div className="space-y-4" data-help="reports-leads">
        <SectionCard title="By Lead of" description="Whose leads they are: introductions and enquiries per person, and how they are going now." flush>
          <ResponsiveTable flush rows={byLeadOf} columns={statCols("Lead of")} rowKey={(e) => e.name} caption="Leads by whose lead it is" />
        </SectionCard>
        <SectionCard title="By who added them" description="Who saved how many introductions and enquiries in the CRM." flush>
          <ResponsiveTable flush rows={byEmployee} columns={statCols("Added by")} rowKey={(e) => e.name} caption="Leads by who added them" />
        </SectionCard>
        <ResponsiveTable tall rows={rows} columns={cols} rowKey={(r) => r.id} caption="Leads added, newest first" />
      </div>
    ),
  };
}

function salespeopleView(rows: SalespersonSummaryRow[], p: ReportParams, today: string, to: LinkTo, spSel?: ReactNode): TabView {
  const t = rows.reduce((a, r) => ({
    won: a.won + r.won, lost: a.lost + r.lost, wonValue: a.wonValue + r.wonValue, orderValue: a.orderValue + r.orderValue, invoiced: a.invoiced + r.invoiced, outstanding: a.outstanding + r.outstanding,
  }), { won: 0, lost: 0, wonValue: 0, orderValue: 0, invoiced: 0, outstanding: 0 });
  const conv = t.won + t.lost > 0 ? (t.won / (t.won + t.lost)) * 100 : null;
  const active = [p.fy !== "all" ? p.fy : undefined, p.salesperson != null ? "sp" : undefined].filter(Boolean).length;
  const spQ = (r: SalespersonSummaryRow) => (r.salespersonId == null ? "none" : String(r.salespersonId));
  const cols: Column<SalespersonSummaryRow>[] = [
    { key: "name", header: "Salesperson", card: "title", cell: (r) => <span className={cx("font-medium", r.salespersonId == null && "text-ink-soft")}>{r.name}</span> },
    { key: "sent", header: "Quotes sent", align: "right", nowrap: true, cell: (r) => <>{qty(r.quotesSent)}<div className="text-caption text-ink-soft">{money0(r.quotesSentValue)}</div></> },
    { key: "won", header: "Won", align: "right", nowrap: true, cell: (r) => <>{qty(r.won)}<div className="text-caption text-ink-soft">{money0(r.wonValue)}</div></> },
    { key: "lost", header: "Lost", align: "right", nowrap: true, priority: 3, cell: (r) => <>{qty(r.lost)}<div className="text-caption text-ink-soft">{money0(r.lostValue)}</div></> },
    { key: "conv", header: <span data-help="reports-salespeople-conversion">Conversion</span>, label: "Conversion", align: "right", nowrap: true,
      cell: (r) => (r.conversionPct == null ? <span className="text-ink-faint">-</span> : pct(r.conversionPct)) },
    { key: "pipe", header: "Open quotes", align: "right", nowrap: true, priority: 3, cell: (r) => money0(r.openPipeline) },
    { key: "orders", header: "Orders", align: "right", nowrap: true,
      cell: (r) => <>{to(`/orders?sp=${spQ(r)}`) ? <Link href={`/orders?sp=${spQ(r)}`} className="relative z-[1] text-brand-700 hover:underline dark:text-brand-300">{qty(r.orders)}</Link> : qty(r.orders)}<div className="text-caption text-ink-soft">{money0(r.orderValue)}</div></> },
    { key: "invoiced", header: "Sales before GST", align: "right", card: "amount", nowrap: true, cell: (r) => money0(r.invoiced) },
    { key: "out", header: "Still to collect", align: "right", nowrap: true,
      cell: (r) => { const href = to(`/billing/receivables?sp=${spQ(r)}`); return href && r.outstanding > 0 ? <Link href={href} className="relative z-[1] text-brand-700 hover:underline dark:text-brand-300">{money0(r.outstanding)}</Link> : money0(r.outstanding); } },
  ];
  return {
    stats: (
      <MetricStrip>
        <Metric label="Won" value={moneyShort(t.wonValue)} hint={`${qty(t.won)} quotation${t.won === 1 ? "" : "s"}, ${periodLabel(p.fy).toLowerCase()}`} />
        <Metric label="Conversion" value={conv == null ? "-" : pct(conv)} hint="Won out of won and lost" />
        <Metric href={to("/orders")} label="Orders" value={moneyShort(t.orderValue)} hint="Order value before GST" />
        <Metric href={to(invoicesFor(p))} label="Sales before GST" value={moneyShort(t.invoiced)} hint={`${moneyShort(t.outstanding)} still to collect`} />
      </MetricStrip>
    ),
    filters: (
      <ListFilters searchName={false} hidden={{ tab: "salespeople" }} clearHref={clearHref("salespeople")} activeCount={active}>
        <PeriodSelect p={p} today={today} all />
        {spSel}
      </ListFilters>
    ),
    isEmpty: rows.length === 0,
    empty: <ListEmpty filtered={active > 0} noun="salespeople" clearHref={clearHref("salespeople")}>Pick a salesperson on quotations, orders and invoices to see their figures here.</ListEmpty>,
    summary: `${rows.length} row${rows.length === 1 ? "" : "s"} · ${periodLabel(p.fy)}`,
    content: (
      <>
        <div data-help="reports-salespeople-table"><ResponsiveTable tall rows={rows} columns={cols} rowKey={spQ} caption="Sales by salesperson" /></div>
        <Footnote>
          Each quotation, order and invoice counts for the salesperson picked on it. Quotes count by the date they were sent, won and lost by the date they closed,
          orders by order date and sales by invoice date. Still to collect is every open invoice, whatever its date. &quot;Not set&quot; is everything with no salesperson,
          such as bills brought in from Tally.
        </Footnote>
      </>
    ),
  };
}

// ------------------------------------------------------------------------------------------------ i) sales by item group
function groupsView(data: SalesByGroup, p: ReportParams, today: string, spSel: ReactNode, custList: { id: number; name: string }[]): TabView {
  const { groups, total } = data;
  const range = expenseRange(p);
  const label = p.from || p.to ? `${p.from ? fmtDate(p.from) : "Start"} to ${p.to ? fmtDate(p.to) : "today"}` : periodLabel(p.fy);
  const active = [p.fy !== "all" ? p.fy : undefined, p.from, p.to, p.customerId, p.salesperson != null ? "sp" : undefined].filter(Boolean).length;
  const open = p.group ? groups.find((g) => g.group === p.group) : undefined;
  const groupHref = (g: string) => `/reports?${searchString({ tab: "groups", fy: p.fy, from: p.from, to: p.to, customer: p.customerId, sp: p.salesperson != null ? String(p.salesperson) : undefined, group: p.group === g ? undefined : g })}`;
  const costCell = (r: { cost: number | null }) => (r.cost == null ? <span className="text-ink-faint">-</span> : money0(r.cost));
  const marginCell = (r: { marginPct: number | null }) => (r.marginPct == null ? <span className="text-ink-faint">-</span> : <span className={marginTone(r.marginPct)}>{pct(r.marginPct)}</span>);
  const cols: Column<GroupSalesRow>[] = [
    { key: "group", header: "Item group", card: "title",
      cell: (g) => <><Link href={groupHref(g.group)} className={linkCls} aria-expanded={open?.group === g.group}>{g.group}</Link><div className="text-caption font-normal text-ink-soft">{qty(g.items.length)} item{g.items.length === 1 ? "" : "s"}{open?.group === g.group ? " · shown below" : ""}</div></> },
    { key: "qty", header: "Quantity", align: "right", nowrap: true, cell: (g) => qty(g.qty) },
    { key: "inv", header: "Invoices", align: "right", priority: 3, cell: (g) => qty(g.invoices) },
    { key: "value", header: "Sales before GST", align: "right", card: "amount", nowrap: true, cell: (g) => money0(g.value) },
    { key: "cost", header: "Cost", align: "right", nowrap: true, cell: costCell },
    { key: "margin", header: "Margin", align: "right", nowrap: true, cell: marginCell },
    { key: "share", header: "Share", align: "right", priority: 3, cell: (g) => (total.value ? pct((g.value / total.value) * 100) : "-") },
  ];
  const itemCols: Column<ItemSalesRow>[] = [
    { key: "item", header: "Item", card: "title", className: "max-w-80 whitespace-normal",
      cell: (i) => <><span className="font-medium text-ink">{i.name}</span><div className="text-caption font-normal text-ink-soft">{[i.code, i.size, i.make].filter(Boolean).join(" · ") || "Typed line, no item"}</div></> },
    { key: "qty", header: "Quantity", align: "right", nowrap: true, cell: (i) => <>{qty(i.qty)} <span className="text-caption text-ink-soft">{i.unit ?? ""}</span></> },
    { key: "inv", header: "Invoices", align: "right", priority: 3, cell: (i) => qty(i.invoices) },
    { key: "value", header: "Sales before GST", align: "right", card: "amount", nowrap: true, cell: (i) => money0(i.value) },
    { key: "cost", header: "Cost", align: "right", nowrap: true, cell: costCell },
    { key: "margin", header: "Margin", align: "right", nowrap: true, cell: marginCell },
  ];
  const top = groups.find((g) => g.group !== NOT_GROUPED);
  return {
    stats: (
      <MetricStrip>
        <Metric label="Sales before GST" value={moneyShort(total.value)} hint={label} />
        <Metric label="Item groups" value={qty(groups.filter((g) => g.group !== NOT_GROUPED).length)} hint={top ? `Biggest: ${top.group}` : undefined} />
        <Metric label="Margin on costed sales" value={total.marginPct == null ? "-" : pct(total.marginPct)} hint={total.cost == null ? "No delivery cost on these lines" : `${moneyShort(total.costedValue)} of sales has a known cost`} />
        <Metric label="Invoices" value={qty(total.invoices)} hint={`${qty(total.qty)} units in all`} />
      </MetricStrip>
    ),
    filters: (
      <ListFilters searchName={false} hidden={{ tab: "groups" }} clearHref={clearHref("groups")} activeCount={active}>
        <PeriodSelect p={p} today={today} all />
        <Input type="date" name="from" defaultValue={p.from ?? ""} aria-label="From date" data-help="reports-groups-from" />
        <Input type="date" name="to" defaultValue={p.to ?? ""} aria-label="To date" />
        <Select name="customer" defaultValue={p.customerId ? String(p.customerId) : ""} aria-label="Customer" data-help="reports-groups-customer">
          <option value="">All customers</option>
          {custList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        {spSel}
      </ListFilters>
    ),
    isEmpty: groups.length === 0,
    empty: <ListEmpty filtered={active > 0} noun="sales" clearHref={clearHref("groups")}>Invoiced items show here by their item group.</ListEmpty>,
    summary: `${groups.length} group${groups.length === 1 ? "" : "s"}${range.from || range.to ? ` · ${label}` : ` · ${periodLabel(p.fy)}`}`,
    content: (
      <div className="space-y-4">
        <div data-help="reports-groups-table"><ResponsiveTable tall rows={groups} columns={cols} rowKey={(g) => g.group} caption="Sales by item group"
          footerRows={[{ label: "Total", cells: { qty: qty(total.qty), inv: qty(total.invoices), value: money0(total.value), cost: total.cost == null ? "-" : money0(total.cost), margin: total.marginPct == null ? "-" : pct(total.marginPct) } }]} /></div>
        {p.group && (
          <div data-help="reports-groups-items"><SectionCard title={open ? `Items in ${open.group}` : "Group not found"} count={open?.items.length} icon={Table2} flush={!!open?.items.length}
            actions={<LinkButton href={groupHref(p.group)} variant="ghost" size="sm">Close</LinkButton>}
            empty={!open && "No sales in this group for these filters."}>
            {open && <ResponsiveTable flush rows={open.items} columns={itemCols} rowKey={(i) => i.key} caption={`Items in ${open.group}`} />}
          </SectionCard></div>
        )}
        <Footnote>
          From issued invoices, bills of supply and cash bills dated in the period, before GST. Credit notes are not taken off. Bills brought in from Tally count only
          for lines with an item. Lines with no item, or items with no group, are under {NOT_GROUPED}. Cost is known only for lines billed against a delivered order
          line (its delivery cost); margin is worked out on those lines. Click a group to see its items.
        </Footnote>
      </div>
    ),
  };
}
