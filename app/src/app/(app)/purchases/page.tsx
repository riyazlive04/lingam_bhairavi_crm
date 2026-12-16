import Link from "@/components/link";
import { and, asc, count, desc, eq, gte, ilike, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { Plus } from "lucide-react";
import { getDb } from "@/db";
import { projects, purchaseInvoices, vendors } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canRead, canSeeVendorRates, canWrite } from "@/lib/rbac";
import { fmtDate, money, moneyShort, todayIST } from "@/lib/format";
import { purchaseOutstanding } from "@/lib/purchasing";
import { tallyOwnsMessage } from "@/lib/tally/mode";
import { Badge, Flash, Input, LinkButton, Select, cx } from "@/components/ui";
import {
  Callout, FilterPills, ListEmpty, ListFilters, ListPage, Metric, MetricStrip, Pagination, ResponsiveTable, StatusPill,
  type Column, type FilterPillItem,
} from "@/components/patterns";
import { qs } from "@/lib/url";
import { FromTallyBadge } from "./_components/from-tally-badge";

export const metadata = { title: "Purchase invoices" };

const PAGE_SIZE = 50;
type SP = { q?: string; status?: string; vendor?: string; project?: string; from?: string; to?: string; page?: string; ok?: string; err?: string };

const STATUS_FILTERS = [
  ["draft", "Draft"], ["posted", "Posted"], ["unpaid", "Unpaid"], ["overdue", "Overdue"], ["paid", "Paid"], ["cancelled", "Cancelled"],
] as const;

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("purchases");
  const sp = await searchParams;
  const db = await getDb();
  // v6 one-way Tally sync: when Tally owns purchase bills (live mode) they are entered in Tally, not here
  const tallyLock = await tallyOwnsMessage(db, "purchases");
  const write = canWrite(user.role, "purchases");
  const canCreate = write && !tallyLock;
  // Bill amounts are what we pay vendors: Owner, Accounts and Purchase only. Store reads bills for what came in.
  const rates = canSeeVendorRates(user.role);
  const today = todayIST();

  const conds: (SQL | undefined)[] = [];
  const status = sp.status ?? "";
  if (status === "unpaid") conds.push(and(eq(purchaseInvoices.status, "posted"), sql`${purchaseInvoices.total} - ${purchaseInvoices.paidAmount} > 0.5`));
  else if (status === "overdue") conds.push(and(eq(purchaseInvoices.status, "posted"), sql`${purchaseInvoices.total} - ${purchaseInvoices.paidAmount} > 0.5`, lt(purchaseInvoices.dueDate, today)));
  else if (status === "paid") conds.push(and(eq(purchaseInvoices.status, "posted"), sql`${purchaseInvoices.total} - ${purchaseInvoices.paidAmount} <= 0.5`));
  else if (["draft", "posted", "cancelled"].includes(status)) conds.push(eq(purchaseInvoices.status, status));
  if (sp.vendor) conds.push(eq(purchaseInvoices.vendorId, Number(sp.vendor) || 0));
  if (sp.project === "stock") conds.push(sql`${purchaseInvoices.projectId} is null`);
  else if (sp.project) conds.push(eq(purchaseInvoices.projectId, Number(sp.project) || 0));
  if (sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from)) conds.push(gte(purchaseInvoices.invoiceDate, sp.from));
  if (sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to)) conds.push(lte(purchaseInvoices.invoiceDate, sp.to));
  if (sp.q) conds.push(or(ilike(purchaseInvoices.invoiceNo, `%${sp.q.trim()}%`), ilike(vendors.name, `%${sp.q.trim()}%`)));
  const where = and(...conds);

  const page = Math.max(1, Number(sp.page) || 1);
  const [vendorList, projectList, [{ n }], rows, [summary]] = await Promise.all([
    db.select({ id: vendors.id, name: vendors.name }).from(vendors).orderBy(asc(vendors.name)),
    db.select({ id: projects.id, code: projects.code, name: projects.name }).from(projects).orderBy(desc(projects.id)),
    db.select({ n: count() }).from(purchaseInvoices).leftJoin(vendors, eq(vendors.id, purchaseInvoices.vendorId)).where(where),
    db.select({ inv: purchaseInvoices, vendorName: vendors.name, projectCode: projects.code, projectName: projects.name })
      .from(purchaseInvoices)
      .leftJoin(vendors, eq(vendors.id, purchaseInvoices.vendorId))
      .leftJoin(projects, eq(projects.id, purchaseInvoices.projectId))
      .where(where).orderBy(desc(purchaseInvoices.invoiceDate), desc(purchaseInvoices.id))
      .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({
      outstanding: sql<number>`coalesce(sum(case when ${purchaseInvoices.status} = 'posted' then ${purchaseInvoices.total} - ${purchaseInvoices.paidAmount} else 0 end),0)`.mapWith(Number),
      overdue: sql<number>`coalesce(sum(case when ${purchaseInvoices.status} = 'posted' and ${purchaseInvoices.dueDate} < ${today} then ${purchaseInvoices.total} - ${purchaseInvoices.paidAmount} else 0 end),0)`.mapWith(Number),
      drafts: sql<number>`count(*) filter (where ${purchaseInvoices.status} = 'draft')`.mapWith(Number),
      monthCount: sql<number>`count(*) filter (where ${purchaseInvoices.status} = 'posted' and ${purchaseInvoices.invoiceDate} >= ${today.slice(0, 7) + "-01"})`.mapWith(Number),
      month: sql<number>`coalesce(sum(case when ${purchaseInvoices.status} = 'posted' and ${purchaseInvoices.invoiceDate} >= ${today.slice(0, 7) + "-01"} then ${purchaseInvoices.total} else 0 end),0)`.mapWith(Number),
    }).from(purchaseInvoices),
  ]);
  const total = Number(n);
  const base = { q: sp.q, status, vendor: sp.vendor, project: sp.project, from: sp.from, to: sp.to };
  const href = (patch: Partial<typeof base & { page: number }>) => "/purchases" + qs({ ...base, ...patch });
  const activeFilters = [sp.q?.trim(), sp.vendor, sp.project, sp.from, sp.to].filter(Boolean).length;
  const vendorRead = canRead(user.role, "vendors");

  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    { key: "no", header: "Invoice", card: "title", nowrap: true,
      cell: ({ inv }) => (
        <>
          <Link href={`/purchases/${inv.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{inv.invoiceNo}</Link>
          <FromTallyBadge source={inv.source} className="ml-1.5" />
        </>
      ) },
    { key: "vendor", header: "Vendor", card: "subtitle", className: "max-w-56 truncate",
      cell: ({ inv, vendorName }) => vendorName ? (vendorRead ? <Link href={`/vendors/${inv.vendorId}`} className="relative z-[1] hover:underline">{vendorName}</Link> : vendorName) : "-" },
    { key: "date", header: "Date", nowrap: true, cell: ({ inv }) => fmtDate(inv.invoiceDate) },
    { key: "due", header: "Due", nowrap: true,
      cell: ({ inv }) => {
        const out = inv.status === "posted" ? purchaseOutstanding(inv) : 0;
        const od = out > 0.5 && inv.dueDate != null && inv.dueDate < today;
        return <span className={cx(od && "font-medium text-danger")}>{fmtDate(inv.dueDate)}{od && <span className="block text-caption">Overdue</span>}</span>;
      } },
    { key: "cc", header: "Cost centre", priority: 3,
      cell: ({ projectCode, projectName }) => projectCode ? <span title={projectName ?? undefined}><Badge tone="violet">{projectCode}</Badge></span> : <span className="text-ink-faint">Stock</span> },
    { key: "status", header: "Status", card: "badge",
      cell: ({ inv }) => {
        const out = inv.status === "posted" ? purchaseOutstanding(inv) : 0;
        const st = inv.status === "posted" ? (out <= 0.5 ? "paid" : inv.paidAmount > 0 ? "partially_paid" : "posted") : inv.status;
        return <StatusPill status={st} />;
      } },
  ];
  if (rates) columns.push(
    { key: "total", header: "Total", align: "right", nowrap: true, priority: 3, cell: ({ inv }) => money(inv.total) },
    { key: "paid", header: "Paid", align: "right", nowrap: true, priority: 3, cell: ({ inv }) => inv.status === "posted" ? money(inv.paidAmount) : "-" },
    { key: "out", header: "Outstanding", align: "right", card: "amount", nowrap: true,
      cell: ({ inv }) => {
        if (inv.status !== "posted") return "-";
        const out = purchaseOutstanding(inv);
        return out > 0.5 ? <span className="font-medium">{money(out)}</span> : <span className="text-ink-faint">-</span>;
      } },
  );
  const pills: FilterPillItem[] = [
    { label: "All", href: href({ status: undefined, page: undefined }), active: !status },
    ...STATUS_FILTERS.map(([k, label]) => ({
      label, href: href({ status: k, page: undefined }), active: status === k,
      attention: (k === "overdue" && summary.overdue > 0.5) || (k === "draft" && summary.drafts > 0),
    })),
  ];
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <ListPage
      title="Purchase invoices"
      subtitle="Supplier bills. Posting an invoice updates latest item prices, the vendor master and stock automatically."
      primaryAction={canCreate && <LinkButton href="/purchases/new" data-help="pi-new"><Plus className="icon-sm" aria-hidden /> New invoice</LinkButton>}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          {tallyLock && write && <Callout tone="info" title="Bills come from Tally">Enter supplier bills in Tally. The CRM brings them in every 30 minutes and keeps prices and payables up to date.</Callout>}
        </>
      }
      stats={
        <MetricStrip>
          {rates && <div data-help="pi-metric-outstanding"><Metric label="Outstanding payable" value={moneyShort(summary.outstanding)} href={href({ status: "unpaid", page: undefined })} /></div>}
          {rates && <div data-help="pi-metric-overdue"><Metric label="Overdue" value={moneyShort(summary.overdue)} tone={summary.overdue > 0.5 ? "bad" : "default"} href={href({ status: "overdue", page: undefined })} /></div>}
          {rates
            ? <Metric label="Purchases this month" value={moneyShort(summary.month)} />
            : <Metric label="Bills posted this month" value={summary.monthCount} hint="Goods received into stock or site" />}
          <div data-help="pi-metric-drafts"><Metric label="Drafts to post" value={summary.drafts} tone={summary.drafts > 0 ? "warn" : "default"} href={href({ status: "draft", page: undefined })} hint="Prices update only after posting" /></div>
        </MetricStrip>
      }
      filters={
        <>
          <div data-help="pi-status-filter"><FilterPills label="Filter by status" items={pills} /></div>
          <div data-help="pi-search"><ListFilters q={sp.q} placeholder="Search invoice no. or vendor" clearHref={href({ q: undefined, vendor: undefined, project: undefined, from: undefined, to: undefined, page: undefined })}
            activeCount={activeFilters} hidden={{ status }}>
            <Select name="vendor" defaultValue={sp.vendor ?? ""} aria-label="Vendor" data-help="pi-vendor-filter">
              <option value="">All vendors</option>
              {vendorList.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </Select>
            <Select name="project" defaultValue={sp.project ?? ""} aria-label="Cost centre">
              <option value="">Stock and projects</option>
              <option value="stock">Into stock only</option>
              {projectList.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </Select>
            <Input type="date" name="from" defaultValue={sp.from} aria-label="From date" title="From date" />
            <Input type="date" name="to" defaultValue={sp.to} aria-label="To date" title="To date" />
          </ListFilters></div>
        </>
      }
      isEmpty={rows.length === 0}
      empty={
        <ListEmpty filtered={Object.values(base).some(Boolean)} noun="purchase invoices" clearHref="/purchases"
          action={canCreate && <LinkButton href="/purchases/new"><Plus className="icon-sm" aria-hidden /> Enter a supplier invoice</LinkButton>}>
          Every posted supplier invoice keeps the price master up to date.
        </ListEmpty>
      }
      resultSummary={`${total} purchase invoice${total === 1 ? "" : "s"}`}
      pagination={<Pagination page={page} pages={pages} total={total} noun="invoices" href={(p) => href({ page: p })} />}
    >
      <div data-help="pi-list"><ResponsiveTable rows={rows} columns={columns} rowKey={(r) => r.inv.id} caption="Purchase invoices" /></div>
    </ListPage>
  );
}
