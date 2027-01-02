import { redirect } from "next/navigation";
import {
  BarChart3, ClipboardList, FolderKanban, HardHat, Landmark, MapPinned, PhoneCall, Receipt, TrendingUp, Wallet,
} from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { canOpen, canRead, canReadArea, canReadTechBoq, hrefIfReadable, type Module } from "@/lib/rbac";
import { AGEING_LABELS } from "@/lib/billing";
import { describeDue } from "@/lib/agents/rules";
import { fmtDate, money0, moneyShort, pct, todayIST } from "@/lib/format";
import { slotLabel } from "@/lib/site-visits";
import { accountsDashboard, engineerDashboard, salesDashboard, type DashRange } from "@/lib/role-dashboards";
import { DASHBOARD_PATH, DASHBOARD_VIEWS, dashboardAvailable, pickView, viewsFor, type DashboardView } from "@/lib/role-dashboard-views";
import { DashboardUnavailable } from "@/components/dashboard-unavailable";
import type { SessionUser } from "@/lib/session";
import { CardLink, Input } from "@/components/ui";
import { FilterPills, ListFilters, ListPage, PrintButton, Metric, MetricStrip, SectionCard, type FilterPillItem } from "@/components/patterns";
import { PERIODS, isDate, periodRange, type PeriodKey } from "../../billing/invoices/_lib/filters";
import { MiniList } from "./_components/mini-list";
import { canFilterBySalesperson, resolveSp } from "@/lib/salesperson";
import { salespersonFilterOptions } from "@/lib/salesperson-server";
import { SalespersonFilter } from "@/components/salesperson-select";

export const metadata = { title: "My dashboard" };
export const dynamic = "force-dynamic";

type SP = { view?: string; period?: string; from?: string; to?: string; sp?: string };

const s = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * Role dashboards: a focused, printable view of the day or period for Accounts, Sales and the site engineer,
 * laid out like the Owner's report. The view follows the role; the admin (and anyone with access to more than one)
 * switches with the pills. Every block checks the person's access.
 */
export default async function RoleDashboardPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("dashboard", "roleDashboards");
  const sp = await searchParams;
  // v10 (client, 2 Jan 2027): roles whose dashboards are not switched on see "Dashboard not available"
  if (!dashboardAvailable(user.role, user.id)) return <DashboardUnavailable name={user.name} role={user.role} />;
  const view = pickView(user, sp.view);
  if (!view) redirect("/");
  const views = viewsFor(user);
  const today = todayIST();
  const typed = isDate(sp.from) || isDate(sp.to);
  const period: PeriodKey | undefined = PERIODS.some((p) => p.key === sp.period) ? (sp.period as PeriodKey) : typed ? undefined : "today";
  let from = isDate(sp.from) ? sp.from! : today, to = isDate(sp.to) ? sp.to! : today;
  if (period) ({ from, to } = periodRange(period, today));
  if (from > to) [from, to] = [to, from];
  const range: DashRange = { from, to };
  const label = from === to ? (from === today ? `Today, ${fmtDate(from)}` : fmtDate(from)) : `${fmtDate(from)} to ${fmtDate(to)}`;
  const meta = DASHBOARD_VIEWS.find((v) => v.key === view)!;

  const viewParam = views.length > 1 ? view : undefined;
  // v9: the team's sales view can be narrowed to one salesperson (Sales always sees their own, by record scope)
  const spOn = view === "sales" && canFilterBySalesperson(user.role);
  const spF = spOn ? resolveSp(user, sp.sp) : null;
  const q = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ view: viewParam, sp: spF != null ? String(spF) : undefined, ...extra })) if (v) p.set(k, v);
    const str = p.toString();
    return str ? `${DASHBOARD_PATH}?${str}` : DASHBOARD_PATH;
  };
  const viewPills: FilterPillItem[] = views.map((v) => ({
    label: DASHBOARD_VIEWS.find((x) => x.key === v)!.label, active: v === view,
    href: `${DASHBOARD_PATH}?view=${v}${period ? `&period=${period}` : `&from=${from}&to=${to}`}`,
  }));
  const periodPills: FilterPillItem[] = PERIODS.map((p) => ({ label: p.label, href: q({ period: p.key }), active: period === p.key }));
  const isAdmin = user.role === "admin";

  const db = await getDb();
  const body = view === "accounts"
    ? <AccountsView user={user} data={await accountsDashboard(db, range, today, { expenses: canRead(user, "expenses"), orders: canRead(user, "orders") })} today={today} label={label} />
    : view === "sales"
      ? <SalesView user={user} data={await salesDashboard(db, user, range, today, { leads: canRead(user, "leads"), quotes: canReadArea(user, "quotations", "quotations") }, spF)} today={today} />
      : <EngineerView user={user} data={await engineerDashboard(db, user.role === "engineer" ? user.id : null, range, today,
          { surveys: canReadArea(user, "surveys", "visits") || canReadArea(user, "surveys", "surveys"), boq: canReadTechBoq(user), projects: canRead(user, "projects") })} today={today} />;

  const subtitle: Record<DashboardView, string> = {
    accounts: "Money in and out, what to collect and pay, and what is waiting on Accounts.",
    sales: user.role === "sales" ? "Your leads, follow-ups and quotations." : "Leads, follow-ups and quotations for the whole team.",
    engineer: user.role === "engineer" ? "Your site visits, surveys, technical BOQs and fitting. No prices are shown here." : "Site visits, surveys, technical BOQs and fitting for every engineer. No prices are shown here.",
  };

  return (
    <ListPage
      eyebrow="Dashboard"
      title={meta.title}
      subtitle={`${subtitle[view]} ${label}.`}
      back={{ href: "/", label: "Home" }}
      secondaryActions={<span data-help="role-dash-print"><PrintButton variant="secondary" /></span>}
      filters={
        <>
          {views.length > 1 && <div data-help="role-dash-view"><FilterPills label="Pick a dashboard" items={viewPills} /></div>}
          <div data-help="role-dash-period"><FilterPills label="Pick a period" items={periodPills} /></div>
          <ListFilters searchName={false} clearHref={q({ sp: undefined })} activeCount={(typed && !sp.period ? 1 : 0) + (spF != null ? 1 : 0)} hidden={{ view: viewParam }}>
            <Input type="date" name="from" defaultValue={from} max={today} aria-label="From" title="From" data-help="role-dash-from" />
            <Input type="date" name="to" defaultValue={to} max={today} aria-label="To" title="To" data-help="role-dash-to" />
            {spOn && <SalespersonFilter options={await salespersonFilterOptions(db)} value={spF ?? ""} />}
          </ListFilters>
          {isAdmin && canReadArea(user, "reports", "owner") && <p className="text-caption text-ink-soft">The Owner&apos;s report has the whole business on one page: <CardLink href="/reports/owner">Open the Owner&apos;s report</CardLink></p>}
        </>
      }
    >
      <div className="space-y-4">{body}</div>
    </ListPage>
  );
}

/** v8: a card links only when this person may open the page (module and area); m stays as a readable hint */
const linkIf = (user: SessionUser, m: Module, href: string) => (canRead(user, m) && canOpen(user, href) ? href : undefined);
const go = (user: SessionUser, href: string) => (canOpen(user, href) ? href : undefined);

// ------------------------------------------------------------------ Accounts

function AccountsView({ user, data: r, today, label }: { user: SessionUser; data: Awaited<ReturnType<typeof accountsDashboard>>; today: string; label: string }) {
  const showExp = canRead(user, "expenses"), showOrders = canRead(user, "orders");
  const when = label.toLowerCase().startsWith("today") ? "today" : "in the period";
  return (
    <>
      <SectionCard title="Money" icon={Landmark} description={`Raised, collected and paid ${when}`} dataHelp="role-dash-acc-money">
        <MetricStrip>
          <Metric label="Invoices raised" value={money0(r.invoiced.value)} hint={s(r.invoiced.count, "invoice")} href={hrefIfReadable(user, "/billing/invoices")} />
          <Metric label="Collected" value={money0(r.received.value)} tone={r.received.value ? "good" : "default"} hint={s(r.received.count, "receipt")} href={hrefIfReadable(user, "/billing/payments")} />
          <Metric label="Paid out" value={money0(r.paidOut.value)} hint={`${s(r.paidOut.count, "vendor payment")} · bills booked ${moneyShort(r.bills.value)} (${r.bills.count})`} href={hrefIfReadable(user, "/billing/payables")} />
          {showExp && <Metric label="Expenses to approve" value={r.expensesPending.count} hint={r.expensesPending.count ? `${money0(r.expensesPending.value)} waiting` : "Nothing waiting"}
            tone={r.expensesPending.count ? "warn" : "good"} href={hrefIfReadable(user, "/expenses?status=pending")} />}
        </MetricStrip>
      </SectionCard>

      <SectionCard title="To collect and to pay" icon={Wallet} description={`Live figures as of ${fmtDate(today)}, not limited to the period`} dataHelp="role-dash-acc-position"
        actions={<span className="flex gap-3 print:hidden" data-help="role-dash-acc-excel">{canOpen(user, "/billing/export/receivables") && <a href="/billing/export/receivables" className="rounded-md text-xs font-semibold text-brand-700 hover:underline dark:text-brand-300">Receivables Excel</a>}{canOpen(user, "/billing/export/payables") && <a href="/billing/export/payables" className="rounded-md text-xs font-semibold text-brand-700 hover:underline dark:text-brand-300">Payables Excel</a>}</span>}>
        <MetricStrip>
          <Metric label="Receivables" value={moneyShort(r.receivable.netDue)} hint={`Overdue ${moneyShort(r.receivable.overdue)} · due in 7 days ${moneyShort(r.receivable.dueNext7)}`}
            tone={r.receivable.overdue ? "bad" : "good"} href={hrefIfReadable(user, "/billing/receivables")} />
          <Metric label="Payables" value={moneyShort(r.payable.netDue)} hint={`Overdue ${moneyShort(r.payable.overdue)} · due in 7 days ${moneyShort(r.payable.dueNext7)}`}
            tone={r.payable.overdue ? "warn" : "default"} href={hrefIfReadable(user, "/billing/payables")} />
          <Metric href={linkIf(user, "billing", "/billing/receivables")} label="Invoices due this week" value={r.dueThisWeek.count} hint={r.dueThisWeek.count ? `${money0(r.dueThisWeek.value)} to come in` : "None falling due"} />
          <Metric label="Cancellation requests" value={r.cancelRequests.length} hint={r.cancelRequests.length ? "Waiting for the owner" : "None waiting"} tone={r.cancelRequests.length ? "warn" : "good"} href={hrefIfReadable(user, "/alerts")} />
        </MetricStrip>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <caption className="sr-only">Ageing of receivables and payables</caption>
            <thead><tr className="text-left text-caption text-ink-soft"><th className="py-1 pr-3 font-medium">Ageing (days overdue)</th>
              {AGEING_LABELS.map(([k, l]) => <th key={k} className="py-1 pr-3 text-right font-medium">{l}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              <tr><td className="py-1.5 pr-3">To collect</td>{AGEING_LABELS.map(([k]) => <td key={k} className="py-1.5 pr-3 text-right tabular-nums">{money0(r.receivable[k])}</td>)}</tr>
              <tr><td className="py-1.5 pr-3">To pay</td>{AGEING_LABELS.map(([k]) => <td key={k} className="py-1.5 pr-3 text-right tabular-nums">{money0(r.payable[k])}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <MiniList title="Customers to collect from" empty="No customer owes money right now."
            rows={r.toCollect.map((c) => ({ key: c.id, href: go(user, `/billing/receivables/${c.id}`), main: c.name, sub: c.overdue ? `Overdue ${money0(c.overdue)}, up to ${s(c.maxDaysOverdue, "day")}` : "Not overdue", value: c.netDue }))} />
          <MiniList title="Vendors to pay" empty="Nothing to pay right now."
            rows={r.toPay.map((v) => ({ key: v.id, href: go(user, `/billing/payables?q=${encodeURIComponent(v.name)}`), main: v.name, sub: v.overdue ? `Overdue ${money0(v.overdue)}` : v.dueNext7 ? `Due in 7 days ${money0(v.dueNext7)}` : "Not due yet", value: v.netDue }))} />
        </div>
      </SectionCard>

      <SectionCard title="Waiting on Accounts" icon={Receipt} dataHelp="role-dash-acc-waiting">
        <div className="grid gap-4 lg:grid-cols-2">
          <MiniList title="Invoices due this week" empty="No invoice falls due in the next 7 days."
            rows={r.dueThisWeek.list.map((i) => ({ key: i.id, href: go(user, `/billing/invoices/${i.id}`), main: `${i.number} · ${i.customer}`, sub: describeDue(i.dueDate, today), value: Number(i.balance) }))} />
          {showOrders && <MiniList title="Delivered, not invoiced" empty="Every delivered order has been invoiced."
            rows={r.notInvoiced.map((o) => ({ key: o.id, href: go(user, `/orders/${o.id}`), main: `${o.poNumber ? `PO ${o.poNumber}` : o.number} · ${o.customer}`, sub: o.lastDelivery ? `Last delivery ${fmtDate(o.lastDelivery)}` : "Delivered", value: o.uninvoicedValue }))} />}
          <MiniList title="Invoice cancellation requests" empty="No cancellation is waiting for the owner."
            rows={r.cancelRequests.map((a) => ({ key: a.id, href: go(user, a.link ?? "/alerts"), main: a.title, sub: `Asked ${fmtDate(a.createdAt)}` }))} />
        </div>
      </SectionCard>
    </>
  );
}

// ------------------------------------------------------------------ Sales

function SalesView({ user, data: r, today }: { user: SessionUser; data: Awaited<ReturnType<typeof salesDashboard>>; today: string }) {
  const showLeads = canRead(user, "leads"), showQuotes = canReadArea(user, "quotations", "quotations");
  const dueToday = r.leads.dueToday + r.quotes.fuToday, overdue = r.leads.overdue + r.quotes.fuOverdue;
  return (
    <>
      <SectionCard title="Today's follow-ups" icon={PhoneCall} dataHelp="role-dash-sales-followups">
        <MetricStrip>
          <Metric label="Due today" value={dueToday} hint={`${s(r.leads.dueToday, "lead")} · ${s(r.quotes.fuToday, "quotation")}`} tone={dueToday ? "warn" : "good"} href={linkIf(user, "followups", "/follow-ups")} />
          <Metric label="Overdue" value={overdue} hint={`${s(r.leads.overdue, "lead")} · ${s(r.quotes.fuOverdue, "quotation")}`} tone={overdue ? "bad" : "good"} href={linkIf(user, "followups", "/follow-ups")} />
          {showLeads && <Metric label="New leads" value={r.leads.created} hint={`${r.leads.open} open in all`} href={hrefIfReadable(user, "/leads")} />}
          {showQuotes && <Metric label="Waiting for approval" value={r.quotes.awaitingApproval} hint={r.quotes.awaitingApproval ? "Quotes with the owner" : "Nothing waiting"}
            tone={r.quotes.awaitingApproval ? "warn" : "good"} href={hrefIfReadable(user, "/quotations?approval=pending")} />}
        </MetricStrip>
        <div className="mt-4">
          <MiniList title="Calls to make" empty="No follow-up is due. Nice work."
            rows={r.followUps.map((f) => ({ key: f.key, href: go(user, f.href), main: f.main, sub: `${f.kind === "lead" ? "Lead" : "Quotation"} · ${describeDue(f.date, today)}`, value: f.value }))} />
        </div>
      </SectionCard>

      {showQuotes && (
        <SectionCard title="Quotations" icon={BarChart3} description="Sent, won and lost in the period" dataHelp="role-dash-sales-quotes">
          <MetricStrip>
            <Metric label="Quotes sent" value={r.quotes.sent} hint={moneyShort(r.quotes.sentValue)} href={hrefIfReadable(user, "/quotations")} />
            <Metric label="Won" value={r.quotes.won} hint={moneyShort(r.quotes.wonValue)} tone={r.quotes.won ? "good" : "default"} href={hrefIfReadable(user, "/quotations?status=won")} />
            <Metric label="Lost" value={r.quotes.lost} hint={moneyShort(r.quotes.lostValue)} tone={r.quotes.lost ? "warn" : "default"} href={hrefIfReadable(user, "/quotations?status=lost")} />
            <Metric href={"/quotations?status=won"} label="Conversion" value={pct(r.quotes.conversion, 0)} hint={r.quotes.conversion == null ? "No quotes decided in the period" : "Won out of won and lost"}
              tone={r.quotes.conversion == null ? "default" : r.quotes.conversion >= 30 ? "good" : "warn"} />
          </MetricStrip>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <MiniList title="Quotes won" empty="No quotes won in the period yet."
              rows={r.wonList.map((w) => ({ key: w.id, href: go(user, `/quotations/${w.id}`), main: `${w.number} · ${w.customer}`, sub: w.project, value: w.value }))} />
            <MiniList title="Waiting for the owner's approval" empty="No quote is waiting for approval."
              rows={r.approvals.map((a) => ({
                key: a.id, href: go(user, `/quotations/${a.id}`), main: `${a.number} · ${a.customer}`, value: a.value,
                sub: a.estimate ? `${a.project ? `${a.project} · ` : ""}Cost ${money0(a.estimate.totalCost)}, margin ${pct(a.estimate.marginPct)}` : a.project,
              }))} />
          </div>
        </SectionCard>
      )}

      {showQuotes && (
        <SectionCard title="Pipeline" icon={TrendingUp} description="Live figures, not limited to the period" dataHelp="role-dash-sales-pipeline">
          <MetricStrip>
            <Metric label="Open quotes" value={moneyShort(r.quotes.pipeline)} hint={`${s(r.quotes.pipelineCount, "quote")} sent or in negotiation`} href={hrefIfReadable(user, "/quotations?status=sent")} />
            {showLeads && <Metric label="Open leads" value={r.leads.open} hint={r.leads.won ? `${s(r.leads.won, "lead")} won in the period` : "New, contacted, quoted or negotiating"} href={hrefIfReadable(user, "/leads")} />}
          </MetricStrip>
        </SectionCard>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Site engineer (no prices)

function EngineerView({ user, data: r, today }: { user: SessionUser; data: Awaited<ReturnType<typeof engineerDashboard>>; today: string }) {
  const showVisits = canReadArea(user, "surveys", "visits"), showSurveys = canReadArea(user, "surveys", "surveys");
  const showBoq = canReadTechBoq(user), showProjects = canRead(user, "projects");
  return (
    <>
      {showVisits && (
        <SectionCard title="Site visits" icon={MapPinned} dataHelp="role-dash-eng-visits">
          <MetricStrip>
            <Metric label="Today" value={r.visits.today} tone={r.visits.today ? "warn" : "good"} hint={r.visits.today ? "Planned for today" : "None planned"} href={hrefIfReadable(user, "/site-visits")} />
            <Metric label="Overdue" value={r.visits.overdue} tone={r.visits.overdue ? "bad" : "good"} hint="Date passed, not marked visited" href={hrefIfReadable(user, "/site-visits")} />
            <Metric label="Coming up" value={r.visits.upcoming} hint="Scheduled after today" href={hrefIfReadable(user, "/site-visits")} />
            <Metric href={"/site-visits"} label="Visited" value={r.visits.done} hint="Marked visited in the period" tone={r.visits.done ? "good" : "default"} />
          </MetricStrip>
          <div className="mt-4">
            <MiniList title="Visits to make (next 7 days and overdue)" empty="No visits scheduled in the next 7 days."
              rows={r.visits.list.map((v) => ({
                key: v.id, href: go(user, "/site-visits"), main: v.siteName,
                sub: [v.address, v.contact, v.phone].filter(Boolean).join(" · ") || undefined,
                side: <span className={v.date < today ? "font-medium text-danger" : "text-ink-soft"}>{describeDue(v.date, today)}{v.slot !== "any" ? `, ${slotLabel(v.slot).toLowerCase()}` : ""}</span>,
              }))} />
          </div>
        </SectionCard>
      )}

      {(showSurveys || showBoq) && (
        <SectionCard title="Surveys and technical BOQs" icon={ClipboardList} dataHelp="role-dash-eng-boq">
          <MetricStrip>
            {showSurveys && <Metric label="Surveys to finish" value={r.surveys.drafts} hint="Drafts not yet sent to the owner" tone={r.surveys.drafts ? "warn" : "good"} href={hrefIfReadable(user, "/site-surveys?status=draft")} />}
            {showSurveys && <Metric label="With the owner" value={r.surveys.withOwner} hint="Sent for approval" href={hrefIfReadable(user, "/site-surveys?status=recommended")} />}
            {showSurveys && <Metric label="Ready for a BOQ" value={r.surveys.readyForBoq} hint="Owner approved, no BOQ yet" tone={r.surveys.readyForBoq ? "warn" : "good"} href={showBoq ? "/tech-boq" : undefined} />}
            {showBoq && <Metric label="BOQs to build or fix" value={r.boqs.toBuild + r.boqs.toFix} hint={`${r.boqs.toBuild} to confirm · ${r.boqs.toFix} sent back`} tone={r.boqs.toFix ? "bad" : r.boqs.toBuild ? "warn" : "good"} href={hrefIfReadable(user, "/tech-boq")} />}
          </MetricStrip>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {showSurveys && <MiniList title="Surveys waiting on you" empty="No survey is waiting."
              rows={r.surveys.list.map((sv) => ({ key: sv.id, href: go(user, `/site-surveys/${sv.id}`), main: `${sv.number} · ${sv.projectName}`, sub: sv.status === "approved" ? "Approved, create the BOQ" : "Draft, finish and send" }))} />}
            {showBoq && <MiniList title="Technical BOQs" empty="No technical BOQ is waiting."
              rows={r.boqs.list.map((b) => ({ key: b.id, href: go(user, `/tech-boq/${b.id}`), main: `${b.number} · ${b.customer ?? "-"}`, sub: b.project, side: <span className={b.status === "rejected" ? "font-medium text-danger" : "text-ink-soft"}>{b.status === "rejected" ? "Sent back, fix it" : "To confirm"}</span> }))} />}
          </div>
        </SectionCard>
      )}

      {showProjects && (
        <SectionCard title="Fitting pending" icon={FolderKanban} description="Projects with order lines not fully fitted" dataHelp="role-dash-eng-fitting">
          <MiniList title={user.role === "engineer" ? "Your projects" : "Projects"} empty="Every project line has been fitted."
            rows={r.fitting.map((p) => ({ key: p.id, href: go(user, `/projects/${p.id}`), main: `${p.code} · ${p.name}`, sub: `${s(p.lines, "line")} still to fit`, side: <span className="tabular-nums text-ink-soft">{p.pct}% fitted</span> }))} />
        </SectionCard>
      )}

      <p className="flex items-center gap-1.5 text-caption text-ink-faint"><HardHat className="icon-sm" aria-hidden /> Visits count on their planned date; visited ones on the day they were marked visited.</p>
    </>
  );
}
