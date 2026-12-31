import Link from "@/components/link";
import { getActiveCompany } from "@/lib/active-company";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Banknote, Download, FileText, Plus } from "lucide-react";
import { getDb } from "@/db";
import { customers, salesInvoices, salesOrders, users } from "@/db/schema";
import { canFilterBySalesperson } from "@/lib/salesperson";
import { salespersonFilterOptions } from "@/lib/salesperson-server";
import { SalespersonFilter } from "@/components/salesperson-select";
import { requireUser } from "@/lib/auth";
import { canWriteArea } from "@/lib/rbac";
import { daysBetween, fmtDate, money, round2, todayIST } from "@/lib/format";
import { OPEN_INVOICE_STATUSES, outstandingOf } from "@/lib/billing";
import { Flash, Input, LinkButton, Select, buttonClass } from "@/components/ui";
import {
  FilterPills, ListEmpty, ListFilters, ListPage, Metric, MetricStrip, ResponsiveTable, StatusPill, statusLabel, type Column, type FilterPillItem,
} from "@/components/patterns";
import { BillingTabs } from "../_components/billing-tabs";
import { outstandingQuery } from "@/lib/outstanding-filter";
import { INVOICE_STATUSES, PERIODS, invoiceQuery, invoiceWhere, parseInvoiceFilters, type InvoiceSearch } from "./_lib/filters";

export const metadata = { title: "Sales invoices" };

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<InvoiceSearch & { ok?: string; err?: string }> }) {
  const user = await requireUser("billing", "invoices");
  const sp = await searchParams;
  const db = await getDb();
  const today = todayIST();
  const f = parseInvoiceFilters(sp, today);
  if (!canFilterBySalesperson(user.role)) f.salesperson = user.id; // v9: Sales sees only their own
  const { q, status, customerId, overdue: overdueOnly, from, to } = f;

  const where = [...invoiceWhere(f, today), eq(salesInvoices.company, await getActiveCompany(user))]; // v7: active company
  const cond = and(...where);
  const rows = await db
    .select({
      id: salesInvoices.id, number: salesInvoices.number, docType: salesInvoices.docType, billFormat: salesInvoices.billFormat, walkInName: salesInvoices.walkInName, invoiceDate: salesInvoices.invoiceDate, dueDate: salesInvoices.dueDate,
      total: salesInvoices.total, paidAmount: salesInvoices.paidAmount, status: salesInvoices.status, reminderCount: salesInvoices.reminderCount,
      customerId: salesInvoices.customerId, customerName: customers.name, orderNumber: salesOrders.number, orderId: salesInvoices.orderId,
      salesperson: users.name,
    })
    .from(salesInvoices)
    .leftJoin(customers, eq(customers.id, salesInvoices.customerId))
    .leftJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId))
    .leftJoin(users, eq(users.id, salesInvoices.salespersonId))
    .where(cond)
    .orderBy(desc(salesInvoices.invoiceDate), desc(salesInvoices.id))
    .limit(300);
  // Totals over every matching invoice (not only the 300 shown). Cancelled invoices count as invoices but carry no value.
  const live = sql`${salesInvoices.status} <> 'cancelled'`;
  const [tot] = await db
    .select({
      n: sql<number>`count(*)::int`,
      invoiced: sql<number>`coalesce(sum(case when ${live} then ${salesInvoices.total} else 0 end), 0)::float8`,
      received: sql<number>`coalesce(sum(case when ${live} then ${salesInvoices.paidAmount} else 0 end), 0)::float8`,
    })
    .from(salesInvoices)
    .leftJoin(customers, eq(customers.id, salesInvoices.customerId))
    .leftJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId))
    .where(cond);
  const invoiced = round2(Number(tot?.invoiced ?? 0));
  const received = round2(Number(tot?.received ?? 0));
  const count = Number(tot?.n ?? 0);
  const [custList, spList] = await Promise.all([
    db.select({ id: customers.id, name: customers.name }).from(customers).orderBy(asc(customers.name)),
    canFilterBySalesperson(user.role) ? salespersonFilterOptions(db) : Promise.resolve([]),
  ]);
  const write = canWriteArea(user, "billing", "invoices");
  const filtered = !!(q || status || customerId || overdueOnly || from || to || f.gst || f.salesperson != null);

  const href = (patch: Record<string, string | undefined>) => {
    const s = invoiceQuery(f, patch);
    return s ? `/billing/invoices?${s}` : "/billing/invoices";
  };
  // the downloads carry the list's filters (period, dates, status, GST, customer, search), so they match what is shown
  const exportQuery = invoiceQuery(f);
  const exportHref = `/billing/export/invoices${exportQuery ? `?${exportQuery}` : ""}`;
  const printHref = `/billing/export/invoices/print${exportQuery ? `?${exportQuery}` : ""}`;
  const pills: FilterPillItem[] = [
    { label: "All", href: href({ status: undefined, overdue: undefined }), active: !status && !overdueOnly },
    ...INVOICE_STATUSES.map((st) => ({ label: statusLabel(st), href: href({ status: st, overdue: undefined }), active: status === st && !overdueOnly })),
    { label: "Overdue", href: href({ status: undefined, overdue: overdueOnly ? undefined : "1" }), active: overdueOnly, attention: !overdueOnly },
  ];
  const gstPills: FilterPillItem[] = [
    { label: "With and without GST", href: href({ gst: undefined }), active: !f.gst },
    { label: "With GST", href: href({ gst: "with" }), active: f.gst === "with" },
    { label: "Without GST", href: href({ gst: "without" }), active: f.gst === "without" },
  ];
  const noDates = { period: undefined, from: undefined, to: undefined };
  const periodPills: FilterPillItem[] = [
    { label: "Any date", href: href(noDates), active: !from && !to },
    ...PERIODS.map((p) => ({ label: p.label, href: href({ ...noDates, period: f.period === p.key ? undefined : p.key }), active: f.period === p.key })),
  ];
  const rangeLabel = from && to ? (from === to ? fmtDate(from) : `${fmtDate(from)} to ${fmtDate(to)}`) : from ? `from ${fmtDate(from)}` : to ? `up to ${fmtDate(to)}` : undefined;

  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    { key: "no", header: "Invoice", card: "title", nowrap: true,
      cell: (r) => (
        <>
          <Link href={`/billing/invoices/${r.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link>
          <div className="text-caption font-normal text-ink-soft">{fmtDate(r.invoiceDate)}{r.orderNumber ? ` · ${r.orderNumber}` : ""}{r.billFormat === "cash_bill" ? " · Cash bill" : r.docType === "bill_of_supply" ? " · Without GST" : ""}</div>
        </>
      ) },
    { key: "customer", header: "Customer", card: "subtitle", className: "max-w-60 truncate",
      cell: (r) => <><Link href={`/billing/receivables/${r.customerId}`} className="relative z-[1] hover:underline">{r.customerName ?? "-"}</Link>{r.walkInName && <div className="text-caption text-ink-soft">{r.walkInName}</div>}</> },
    { key: "total", header: "Total", align: "right", nowrap: true, cell: (r) => money(r.total) },
    { key: "out", header: <span data-help="inv-col-outstanding">Outstanding</span>, label: "Outstanding", align: "right", card: "amount", nowrap: true,
      cell: (r) => {
        const out = r.status === "cancelled" ? 0 : outstandingOf(r.total, r.paidAmount);
        return <span className="font-medium">{out > 0 ? money(out) : "-"}</span>;
      } },
    { key: "due", header: "Due", nowrap: true,
      cell: (r) => {
        const od = (OPEN_INVOICE_STATUSES as readonly string[]).includes(r.status) ? daysBetween(r.dueDate, today) : 0;
        return <>{fmtDate(r.dueDate)}{od > 0 && <div className="mt-0.5"><StatusPill status="overdue" label={`${od} days overdue`} /></div>}</>;
      } },
    { key: "status", header: "Status", card: "badge", cell: (r) => <StatusPill status={r.status} /> },
    { key: "sp", header: "Salesperson", priority: 3, nowrap: true, className: "text-ink-soft", cell: (r) => r.salesperson ?? "-" },
    { key: "rem", header: "Reminders", align: "right", priority: 3, cell: (r) => r.reminderCount || "-" },
  ];

  return (
    <ListPage
      title="Sales invoices"
      subtitle="Tax invoices, payments and reminders."
      primaryAction={write && <LinkButton href="/billing/invoices/new" data-help="inv-new"><Plus className="icon-sm" aria-hidden /> New invoice</LinkButton>}
      secondaryActions={<>
        {write && <LinkButton href="/billing/invoices/cash-bill" variant="secondary" data-help="inv-new-cash-bill"><Banknote className="icon-sm" aria-hidden /> New cash bill</LinkButton>}
        <a href={exportHref} className={buttonClass("secondary")} data-help="inv-export"><Download className="icon-sm" aria-hidden /> Download Excel</a>
      </>}
      tabs={<BillingTabs active="invoices" />}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      stats={
        <div data-help="inv-totals">
          <MetricStrip>
            <Metric label={rangeLabel ? `Invoiced, ${rangeLabel}` : "Invoiced"} value={money(invoiced)} />
            <Metric href={`/billing/payments?direction=in${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}${f.gst ? `&gst=${f.gst}` : ""}`} label="Received against these" value={money(received)} tone="good" />
            <Metric href={`/billing/receivables${outstandingQuery({ from, to })}`} label="Still outstanding" value={money(round2(invoiced - received))} tone={invoiced - received > 0 ? "warn" : "default"} />
            <Metric label="Invoices" value={count} hint={filtered ? "Matching these filters" : "All invoices"} />
          </MetricStrip>
        </div>
      }
      filters={
        <>
          <div data-help="inv-period"><FilterPills label="Filter by invoice date" items={periodPills} /></div>
          <div data-help="inv-gst-filter"><FilterPills label="Filter by GST" items={gstPills} /></div>
          <div data-help="inv-status-filter"><FilterPills label="Filter by status" items={pills} /></div>
          <div data-help="inv-search"><ListFilters q={q} placeholder="Search invoice no., customer, PO" clearHref={href({ q: undefined, customer: undefined, sp: undefined, ...noDates })}
            activeCount={[q, customerId, from || to, f.salesperson != null].filter(Boolean).length} hidden={{ status, overdue: overdueOnly ? "1" : undefined }}>
            <Select name="customer" defaultValue={customerId ? String(customerId) : ""} aria-label="Customer" data-help="inv-customer-filter">
              <option value="">All customers</option>
              {custList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            {canFilterBySalesperson(user.role) && <SalespersonFilter options={spList} value={f.salesperson ?? ""} />}
            <Input type="date" name="from" defaultValue={from} max={today} aria-label="Invoice date from" title="Invoice date from" data-help="inv-date-from" />
            {/* no max on To: a whole month (1 to 31) can be chosen before the month ends */}
            <Input type="date" name="to" defaultValue={to} aria-label="Invoice date to" title="Invoice date to" data-help="inv-date-to" />
          </ListFilters></div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-soft" data-help="inv-download-bar">
            <span>Download {count} invoice{count === 1 ? "" : "s"}{rangeLabel ? `, ${rangeLabel}` : ""}{filtered ? " (these filters)" : ""}:</span>
            <a href={exportHref} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-300"><Download className="icon-xs" aria-hidden /> Excel</a>
            <a href={printHref} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-300"><FileText className="icon-xs" aria-hidden /> PDF</a>
          </p>
        </>
      }
      isEmpty={rows.length === 0}
      empty={
        <ListEmpty filtered={filtered} noun="invoices" clearHref="/billing/invoices"
          action={write && <LinkButton href="/billing/invoices/new"><Plus className="icon-sm" aria-hidden /> Create an invoice</LinkButton>}>
          Raise invoices from delivered orders, or create a manual invoice.
        </ListEmpty>
      }
      resultSummary={rows.length >= 300 ? `Showing the latest 300 of ${count} invoices. The totals above cover all ${count}; the Excel has every row.` : `${rows.length} invoice${rows.length === 1 ? "" : "s"}${rangeLabel ? `, ${rangeLabel}` : ""}`}
    >
      <div data-help="inv-list"><ResponsiveTable rows={rows} columns={columns} rowKey={(r) => r.id} caption="Sales invoices" /></div>
    </ListPage>
  );
}
