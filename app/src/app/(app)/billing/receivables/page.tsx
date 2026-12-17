import { Download } from "lucide-react";
import { getActiveCompany } from "@/lib/active-company";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { moneyShort, todayIST } from "@/lib/format";
import { customerOutstanding, sumAgeing } from "@/lib/billing";
import { EmptyState, Flash, Input, buttonClass } from "@/components/ui";
import { ListEmpty, ListFilters, ListPage, Metric, MetricStrip } from "@/components/patterns";
import { outstandingQuery, parseOutstandingFilter, type OutstandingSearch } from "@/lib/outstanding-filter";
import { AgeingTable } from "../_components/ageing-table";
import { BillingTabs } from "../_components/billing-tabs";
import { canFilterBySalesperson } from "@/lib/salesperson";
import { salespersonFilterOptions } from "@/lib/salesperson-server";
import { SalespersonFilter } from "@/components/salesperson-select";

export const metadata = { title: "Receivables" };

export default async function ReceivablesPage({ searchParams }: { searchParams: Promise<OutstandingSearch & { ok?: string; err?: string }> }) {
  const user = await requireUser("billing", "receivables");
  const sp = await searchParams;
  const db = await getDb();
  const today = todayIST();
  const f = { ...parseOutstandingFilter(sp), company: await getActiveCompany(user) }; // v7: active company
  if (!canFilterBySalesperson(user.role)) f.salesperson = user.id; // v9: Sales sees only their own
  const [rows, spList] = await Promise.all([customerOutstanding(db, today, f), canFilterBySalesperson(user.role) ? salespersonFilterOptions(db) : Promise.resolve([])]);
  const t = sumAgeing(rows);
  return (
    <ListPage
      title="Customer outstanding"
      subtitle="Receivables by customer with ageing (days past due). Net due takes off credit notes and advances not yet used. Pick From and To to see only bills dated in that period."
      secondaryActions={<a href={`/billing/export/receivables${outstandingQuery(f)}`} className={buttonClass("secondary")} data-help="recv-export"><Download className="icon-sm" aria-hidden /> Download Excel</a>}
      tabs={<BillingTabs active="receivables" />}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      stats={
        <div data-help="recv-metrics"><MetricStrip>
          <Metric label="Net due" value={moneyShort(t.netDue)} hint={`Invoices ${moneyShort(t.outstanding)} · credits ${moneyShort(t.creditNotes)} · advances ${moneyShort(t.advances)}`} />
          <Metric href={"/billing/invoices?overdue=1"} label="Overdue" value={moneyShort(t.overdue)} tone={t.overdue ? "bad" : "good"} />
          <Metric label="Due in 7 days" value={moneyShort(t.dueNext7)} tone="warn" />
          <Metric label="Over 90 days" value={moneyShort(t.d90p)} tone={t.d90p ? "bad" : "default"} />
        </MetricStrip></div>
      }
      filters={
        <div data-help="recv-filters"><ListFilters q={f.q} placeholder="Search customer" clearHref="/billing/receivables" activeCount={f.active}>
          <Input type="date" name="from" defaultValue={f.from} max={today} aria-label="Bill date from" title="Bill date from" data-help="recv-date-from" />
          <Input type="date" name="to" defaultValue={f.to} max={today} aria-label="Bill date to" title="Bill date to" data-help="recv-date-to" />
          {canFilterBySalesperson(user.role) && <SalespersonFilter options={spList} value={f.salesperson ?? ""} />}
        </ListFilters></div>
      }
      isEmpty={rows.length === 0}
      empty={f.active
        ? <ListEmpty filtered noun="customers with a balance" clearHref="/billing/receivables">Nothing outstanding for these filters.</ListEmpty>
        : <EmptyState title="Nothing outstanding">All customer invoices are paid. New invoices show up here until they are settled.</EmptyState>}
      resultSummary={`${rows.length} customer${rows.length === 1 ? "" : "s"} with a balance${f.from || f.to ? `, bills dated ${f.from ?? "start"} to ${f.to ?? today}` : ""}`}
    >
      <div data-help="recv-table"><AgeingTable kind="customer" rows={rows} hrefFor={(id) => `/billing/receivables/${id}`} emptyTitle="Nothing outstanding" /></div>
    </ListPage>
  );
}
