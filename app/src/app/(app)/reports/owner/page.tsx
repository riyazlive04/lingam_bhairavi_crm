import Link from "@/components/link";
import { companyName } from "@/lib/companies";
import { getActiveCompany } from "@/lib/active-company";
import { BarChart3, Briefcase, FileCheck2, Landmark, Users } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { canOpen, type Module } from "@/lib/rbac";
import { fmtDate, money0, moneyShort, todayIST } from "@/lib/format";
import { ownerReport } from "@/lib/owner-report";
import { Input } from "@/components/ui";
import { FilterPills, ListFilters, ListPage, PrintButton, Metric, MetricStrip, SectionCard, type FilterPillItem } from "@/components/patterns";
import { PERIODS, isDate, periodRange, type PeriodKey } from "../../billing/invoices/_lib/filters";
import { canFilterBySalesperson, resolveSp } from "@/lib/salesperson";
import { salespersonFilterOptions, salespersonNames } from "@/lib/salesperson-server";
import { salesBySalesperson } from "@/lib/salesperson-reports";
import { SalespersonFilter } from "@/components/salesperson-select";

export const metadata = { title: "Owner's report" };
export const dynamic = "force-dynamic";

type SP = { period?: string; from?: string; to?: string; scope?: string; sp?: string };

/** Owner's report: the CEO view of a day or period (default today = the end-of-day report), plus where the business stands now. */
export default async function OwnerReportPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("reports", "owner");
  const sp = await searchParams;
  const today = todayIST();
  const typed = isDate(sp.from) || isDate(sp.to);
  const period: PeriodKey | undefined = PERIODS.some((p) => p.key === sp.period) ? (sp.period as PeriodKey) : typed ? undefined : "today";
  let from = isDate(sp.from) ? sp.from! : today, to = isDate(sp.to) ? sp.to! : today;
  if (period) ({ from, to } = periodRange(period, today));
  if (from > to) [from, to] = [to, from];

  const db = await getDb();
  // v7 two companies: the active company, or both together for someone allowed both
  const active = await getActiveCompany(user);
  const both = sp.scope === "both" && (user.companies?.length ?? 0) > 1;
  const spF = resolveSp(user, sp.sp); // v9: one salesperson (Sales: always their own)
  const spOn = canFilterBySalesperson(user.role);
  const [r, people, spList, spNames] = await Promise.all([
    ownerReport(db, { from, to }, today, both ? undefined : active, spF),
    salesBySalesperson(db, { from, to, company: both ? undefined : active, salesperson: spF }),
    spOn ? salespersonFilterOptions(db) : Promise.resolve([]),
    salespersonNames(db, [typeof spF === "number" ? spF : null]),
  ]);
  const spLabel = spF == null ? "" : spF === "none" ? " Salesperson not set." : ` ${spNames.get(spF) ?? "One salesperson"} only.`;
  const label = from === to ? (from === today ? `Today, ${fmtDate(from)}` : fmtDate(from)) : `${fmtDate(from)} to ${fmtDate(to)}`;
  // v8: module and area of the link (canOpen), so a card never leads to a page this person cannot open
  const link = (_m: Module, href: string) => (canOpen(user, href) ? href : undefined);
  const net = r.received.value - r.paidOut.value - r.expenses.value;

  const scopeQ = (both ? "&scope=both" : "") + (spF != null && spOn ? `&sp=${spF}` : "");
  const pills: FilterPillItem[] = PERIODS.map((p) => ({ label: p.label, href: `/reports/owner?period=${p.key}${scopeQ}`, active: period === p.key }));
  const range = period ? `period=${period}` : `from=${from}&to=${to}`;
  const scopePills: FilterPillItem[] = [
    { label: companyName(active), href: `/reports/owner?${range}${spF != null && spOn ? `&sp=${spF}` : ""}`, active: !both },
    { label: "Both companies", href: `/reports/owner?${range}&scope=both${spF != null && spOn ? `&sp=${spF}` : ""}`, active: both },
  ];

  return (
    <ListPage
      eyebrow="Reports"
      title="Owner's report"
      subtitle={`What happened ${from === to ? "on the day" : "in the period"} and where the business stands now. ${both ? "Both companies" : companyName(active)}, ${label}.${spLabel}`}
      back={{ href: "/reports", label: "Reports" }}
      secondaryActions={<span data-help="owner-print"><PrintButton variant="secondary" /></span>}
      filters={
        <>
          <div data-help="owner-period"><FilterPills label="Pick a period" items={pills} /></div>
          {(user.companies?.length ?? 0) > 1 && <div data-help="owner-company"><FilterPills label="Company" items={scopePills} /></div>}
          <ListFilters searchName={false} clearHref="/reports/owner" activeCount={(typed && !sp.period ? 1 : 0) + (spF != null && spOn ? 1 : 0)}>
            <Input type="date" name="from" defaultValue={from} max={today} aria-label="From" title="From" data-help="owner-from" />
            <Input type="date" name="to" defaultValue={to} max={today} aria-label="To" title="To" data-help="owner-to" />
            {spOn && <SalespersonFilter options={spList} value={spF ?? ""} />}
            {both && <input type="hidden" name="scope" value="both" />}
          </ListFilters>
        </>
      }
    >
      <div className="space-y-4">
        <SectionCard title="Money" icon={Landmark} description={`Invoiced, collected and spent, ${label.toLowerCase().startsWith("today") ? "today" : label}`} dataHelp="owner-money">
          <MetricStrip>
            <Metric label="Invoiced" value={money0(r.invoiced.value)} hint={`${r.invoiced.count} invoice${r.invoiced.count === 1 ? "" : "s"}`} href={link("billing", `/billing/invoices?from=${from}&to=${to}`)} />
            <Metric label="Collected" value={money0(r.received.value)} tone={r.received.value ? "good" : "default"} hint={`${r.received.count} receipt${r.received.count === 1 ? "" : "s"}`} href={link("billing", `/billing/payments?direction=in&from=${from}&to=${to}`)} />
            <Metric label="Paid to vendors" value={money0(r.paidOut.value)} hint={`${r.paidOut.count} payment${r.paidOut.count === 1 ? "" : "s"} · bills booked ${moneyShort(r.bills.value)}`} href={link("billing", `/billing/payments?direction=out&from=${from}&to=${to}`)} />
            <Metric label="Expenses" value={money0(r.expenses.value)} hint={r.expenses.pending ? `${r.expenses.pending} waiting for approval` : `${r.expenses.count} entr${r.expenses.count === 1 ? "y" : "ies"}`}
              tone={r.expenses.pending ? "warn" : "default"} href={link("expenses", "/expenses")} />
          </MetricStrip>
          <p className="mt-3 text-sm text-ink-soft">Cash in less cash out: <span className={net < 0 ? "font-medium text-danger" : "font-medium text-ink"}>{money0(net)}</span></p>
        </SectionCard>

        <SectionCard title="Sales" icon={BarChart3} dataHelp="owner-sales">
          <MetricStrip>
            <Metric label="Quotes sent" value={r.quotes.sent} hint={moneyShort(r.quotes.sentValue)} href={link("quotations", "/quotations")} />
            <Metric label="Won" value={r.quotes.won} hint={moneyShort(r.quotes.wonValue)} tone={r.quotes.won ? "good" : "default"} href={link("quotations", "/quotations?status=won")} />
            <Metric label="Lost" value={r.quotes.lost} hint={moneyShort(r.quotes.lostValue)} tone={r.quotes.lost ? "warn" : "default"} href={link("reports", `/reports?tab=losses`)} />
            <Metric label="Orders booked" value={r.orders.count} hint={moneyShort(r.orders.value)} href={link("orders", "/orders")} />
          </MetricStrip>
          {(r.quotes.wonList.length > 0 || r.orders.list.length > 0) && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {r.quotes.wonList.length > 0 && <MiniList title="Quotes won" rows={r.quotes.wonList.map((q) => ({ key: q.id, href: link("quotations", `/quotations/${q.id}`), main: `${q.number} · ${q.customer ?? "-"}`, sub: q.project, value: q.value }))} />}
              {r.orders.list.length > 0 && <MiniList title="Orders booked" rows={r.orders.list.map((o) => ({ key: o.id, href: link("orders", `/orders/${o.id}`), main: `${o.number} · ${o.customer ?? "-"}`, sub: o.po ? `PO ${o.po}` : null, value: o.value }))} />}
            </div>
          )}
        </SectionCard>

        {people.length > 0 && (
          <SectionCard title="By salesperson" icon={Users} description="Quotes sent, won and lost, orders and sales in the period, and what is still to collect" dataHelp="owner-salespeople" flush>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm">
                <thead className="bg-muted text-left text-caption text-ink-soft">
                  <tr><th className="px-3 py-2 font-medium">Salesperson</th><th className="px-3 py-2 text-right font-medium">Sent</th><th className="px-3 py-2 text-right font-medium">Won</th>
                    <th className="px-3 py-2 text-right font-medium">Lost</th><th className="px-3 py-2 text-right font-medium">Conversion</th><th className="px-3 py-2 text-right font-medium">Orders</th>
                    <th className="px-3 py-2 text-right font-medium">Sales before GST</th><th className="px-3 py-2 text-right font-medium">To collect</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {people.map((p) => (
                    <tr key={p.salespersonId ?? "none"}>
                      <td className="px-3 py-2 font-medium text-ink">{p.name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.quotesSent}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.won}<span className="block text-caption text-ink-soft">{moneyShort(p.wonValue)}</span></td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.lost}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.conversionPct == null ? "-" : `${p.conversionPct.toFixed(0)}%`}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.orders}<span className="block text-caption text-ink-soft">{moneyShort(p.orderValue)}</span></td>
                      <td className="px-3 py-2 text-right tabular-nums">{money0(p.invoiced)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{money0(p.outstanding)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}

        <SectionCard title="Leads and site work" icon={Users} dataHelp="owner-leads">
          <MetricStrip>
            <Metric label="New leads" value={r.leads.created} hint={r.leads.lost ? `${r.leads.lost} closed as lost` : `${r.leads.open} open in all`} href={link("leads", "/leads")} />
            <Metric label="Site visits done" value={r.visits.done} hint={`${r.visits.planned} planned in the period`} href={link("surveys", "/site-visits")} />
            <Metric label="Site surveys" value={r.surveys} href={link("surveys", "/site-surveys")} />
            <Metric label="Deliveries" value={r.deliveries} hint="Challans dated in the period" href={link("orders", "/orders")} />
          </MetricStrip>
          {r.leads.list.length > 0 && (
            <div className="mt-4"><MiniList title="New leads" rows={r.leads.list.map((l) => ({ key: l.id, href: link("leads", `/leads/${l.id}`), main: `${l.number} · ${l.name}${l.company ? `, ${l.company}` : ""}`, sub: l.source }))} /></div>
          )}
        </SectionCard>

        <SectionCard title="Where the business stands now" icon={Briefcase} description="Live figures, not limited to the period" dataHelp="owner-position">
          <MetricStrip>
            <Metric label="To collect" value={moneyShort(r.position.receivable)} hint={`Overdue ${moneyShort(r.position.receivableOverdue)} · over 90 days ${moneyShort(r.position.receivableOver90)}`}
              tone={r.position.receivableOverdue ? "bad" : "good"} href={link("billing", "/billing/receivables")} />
            <Metric label="To pay" value={moneyShort(r.position.payable)} hint={`Overdue ${moneyShort(r.position.payableOverdue)}`} tone={r.position.payableOverdue ? "warn" : "default"} href={link("billing", "/billing/payables")} />
            <Metric label="Open quotes" value={moneyShort(r.position.pipeline)} hint={`${r.position.pipelineCount} sent or in negotiation`} href={link("quotations", "/quotations")} />
            <Metric label="Needs you" value={r.quotes.awaitingApproval + r.visits.missed + r.leads.followOverdue}
              hint={`${r.quotes.awaitingApproval} quote approvals · ${r.leads.followOverdue} late follow-ups · ${r.visits.missed} missed visits`}
              tone={r.quotes.awaitingApproval + r.visits.missed + r.leads.followOverdue ? "warn" : "good"}
              href={r.quotes.awaitingApproval || !r.leads.followOverdue ? link("quotations", "/quotations?approval=pending") : link("leads", "/leads?due=overdue")} />
          </MetricStrip>
          {r.position.topDebtors.length > 0 && (
            <div className="mt-4"><MiniList title="Largest amounts to collect" rows={r.position.topDebtors.map((d) => ({ key: d.id, href: link("billing", `/billing/receivables/${d.id}`), main: d.name, sub: d.overdue ? `Overdue ${money0(d.overdue)}` : "Not overdue", value: d.netDue }))} /></div>
          )}
        </SectionCard>

        <p className="flex items-center gap-1.5 text-caption text-ink-faint"><FileCheck2 className="icon-sm" aria-hidden /> Quotes count on the day they were sent, won or lost; orders, invoices, payments and expenses on their own dates.{spF != null && " With a salesperson picked, vendor bills, payments to vendors, expenses, site visits, surveys and deliveries still show the whole company."}</p>
      </div>
    </ListPage>
  );
}

function MiniList({ title, rows }: { title: string; rows: { key: number; href?: string; main: string; sub?: string | null; value?: number }[] }) {
  return (
    <div className="rounded-xl border border-line">
      <h3 className="border-b border-line px-3 py-2 text-sm font-semibold text-ink">{title}</h3>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <div className="min-w-0">
              {r.href ? <Link href={r.href} className="block truncate font-medium text-brand-700 hover:underline dark:text-brand-300">{r.main}</Link> : <span className="block truncate font-medium">{r.main}</span>}
              {r.sub && <span className="block truncate text-caption text-ink-soft">{r.sub}</span>}
            </div>
            {r.value !== undefined && <span className="shrink-0 tabular-nums">{money0(r.value)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
