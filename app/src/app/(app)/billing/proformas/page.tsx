import Link from "@/components/link";
import { and, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, proformaInvoices, salesOrders, users } from "@/db/schema";
import { readSp, spConds, spParam } from "@/lib/salesperson";
import { salespersonFilterOptions } from "@/lib/salesperson-server";
import { SalespersonFilter } from "@/components/salesperson-select";
import { requireUser } from "@/lib/auth";
import { getActiveCompany } from "@/lib/active-company";
import { canOpen } from "@/lib/rbac";
import { fmtDate, money, round2 } from "@/lib/format";
import { PROFORMA_STATUSES, PROFORMA_STATUS_LABEL, type ProformaStatus } from "@/lib/proforma";
import { Flash } from "@/components/ui";
import { FilterPills, ListEmpty, ListFilters, ListPage, Metric, MetricStrip, ResponsiveTable, StatusPill, type Column } from "@/components/patterns";
import { BillingTabs } from "../_components/billing-tabs";

export const metadata = { title: "Proforma invoices" };

type SP = { q?: string; status?: string; sp?: string; ok?: string; err?: string };

export default async function ProformasPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("billing", "proformas");
  const sp = await searchParams;
  const db = await getDb();
  const q = (sp.q ?? "").trim().slice(0, 80);
  const status = (PROFORMA_STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as ProformaStatus) : undefined;
  const where: SQL[] = [eq(proformaInvoices.company, await getActiveCompany(user))];
  if (status) where.push(eq(proformaInvoices.status, status));
  const spF = readSp(user, sp.sp); // v9: salesperson filter
  where.push(...spConds(proformaInvoices.salespersonId, spF));
  if (q) {
    const like = `%${q}%`;
    where.push(or(ilike(proformaInvoices.number, like), ilike(customers.name, like), ilike(salesOrders.number, like), ilike(salesOrders.customerPoNumber, like))!);
  }
  const rows = await db.select({
    id: proformaInvoices.id, number: proformaInvoices.number, date: proformaInvoices.proformaDate, status: proformaInvoices.status,
    billMode: proformaInvoices.billMode, billPct: proformaInvoices.billPct, advanceAmount: proformaInvoices.advanceAmount, total: proformaInvoices.total,
    orderId: proformaInvoices.orderId, orderNumber: salesOrders.number, po: salesOrders.customerPoNumber, customerName: customers.name,
    salesperson: users.name,
  })
    .from(proformaInvoices)
    .innerJoin(customers, eq(customers.id, proformaInvoices.customerId))
    .innerJoin(salesOrders, eq(salesOrders.id, proformaInvoices.orderId))
    .leftJoin(users, eq(users.id, proformaInvoices.salespersonId))
    .where(and(...where))
    .orderBy(desc(proformaInvoices.proformaDate), desc(proformaInvoices.id))
    .limit(300);
  const spOptions = await salespersonFilterOptions(db);
  const issuedValue = round2(rows.filter((r) => r.status === "issued").reduce((s, r) => s + Number(r.total), 0));
  const href = (patch: Partial<SP>) => {
    const p = new URLSearchParams();
    const next = { q: q || undefined, status, sp: spParam(spF) || undefined, ...patch };
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `/billing/proformas?${s}` : "/billing/proformas";
  };
  const ordersLink = canOpen(user, "/orders");

  type Row = (typeof rows)[number];
  const cols: Column<Row>[] = [
    { key: "no", header: "Proforma", card: "title", nowrap: true,
      cell: (r) => <><Link href={`/billing/proformas/${r.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link><div className="text-caption font-normal text-ink-soft">{fmtDate(r.date)}</div></> },
    { key: "customer", header: "Customer", card: "subtitle", className: "max-w-60 truncate", cell: (r) => r.customerName },
    { key: "order", header: "Order", nowrap: true,
      cell: (r) => <>{ordersLink ? <Link href={`/orders/${r.orderId}`} className="relative z-[1] text-brand-700 hover:underline dark:text-brand-300">{r.orderNumber}</Link> : r.orderNumber}{r.po && <div className="text-caption text-ink-soft">PO {r.po}</div>}</> },
    { key: "for", header: "Ask for", priority: 3, cell: (r) => (r.billMode === "percent" ? `${r.billPct}% advance${r.advanceAmount != null ? `: ${money(r.advanceAmount)}` : ""}` : "Full value") },
    { key: "sp", header: "Salesperson", priority: 3, nowrap: true, className: "text-ink-soft", cell: (r) => r.salesperson ?? "-" },
    { key: "total", header: "Total", align: "right", card: "amount", nowrap: true, cell: (r) => money(r.total) },
    { key: "status", header: "Status", card: "badge", cell: (r) => <StatusPill status={r.status} label={PROFORMA_STATUS_LABEL[r.status as ProformaStatus] ?? r.status} /> },
  ];

  return (
    <ListPage
      title="Proforma invoices"
      subtitle="Raised after an order is accepted, usually to collect an advance. Not tax invoices: they do not count in receivables, GST or profit."
      tabs={<BillingTabs active="proformas" />}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      stats={
        <MetricStrip className="lg:grid-cols-2">
          <Metric label="Proformas shown" value={rows.length} />
          <Metric href={href({ status: "issued" })} label="Issued, waiting for payment or invoice" value={money(issuedValue)} />
        </MetricStrip>
      }
      filters={
        <>
          <div data-help="pi-status-filter"><FilterPills label="Filter by status" items={[
            { label: "All", href: href({ status: undefined }), active: !status },
            ...PROFORMA_STATUSES.map((s) => ({ label: PROFORMA_STATUS_LABEL[s], href: href({ status: s }), active: status === s })),
          ]} /></div>
          <div data-help="pi-search"><ListFilters q={q} placeholder="Search proforma no., customer, order, PO" clearHref="/billing/proformas" activeCount={(q ? 1 : 0) + (spF != null ? 1 : 0)} hidden={{ status }}>
            <SalespersonFilter options={spOptions} value={spParam(spF)} />
          </ListFilters></div>
        </>
      }
      isEmpty={rows.length === 0}
      empty={
        <ListEmpty filtered={!!(q || status || spF != null)} noun="proforma invoices" clearHref="/billing/proformas" title={q || status ? undefined : "No proforma invoices yet"}>
          Open an accepted order and click Proforma invoice to raise one.
        </ListEmpty>
      }
      resultSummary={`${rows.length} proforma${rows.length === 1 ? "" : "s"}`}
    >
      <div data-help="pi-list"><ResponsiveTable rows={rows} columns={cols} rowKey={(r) => r.id} caption="Proforma invoices" /></div>
    </ListPage>
  );
}
