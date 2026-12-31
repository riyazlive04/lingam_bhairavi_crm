import { KeepFresh } from "@/components/keep-fresh";
import Link from "@/components/link";
import { getActiveCompany } from "@/lib/active-company";
import { and, asc, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { Plus } from "lucide-react";
import { getDb } from "@/db";
import { customers, projects, salesOrders, users } from "@/db/schema";
import { readSp, spConds, spParam } from "@/lib/salesperson";
import { salespersonFilterOptions } from "@/lib/salesperson-server";
import { SalespersonFilter } from "@/components/salesperson-select";
import { requireUser } from "@/lib/auth";
import { canCreateOrders, canReadArea, canSeeSellingValues, canWrite } from "@/lib/rbac";
import { readyToInvoiceOrderIds } from "@/lib/invoice-readiness-server";
import { orderScope } from "@/lib/record-scope";
import { ORDER_STATUSES } from "@/lib/constants";
import { fmtDate, money0, qty, todayIST } from "@/lib/format";
import { LINE_STATUS_LABEL, OPEN_ORDER_STATUSES, orderProgress, pendingDeliveryLines, type PendingLine } from "@/lib/orders";
import { Flash, LinkButton, Select, cx } from "@/components/ui";
import {
  ListEmpty, ListFilters, ListPage, Metric, MetricStrip, ProgressBar, ResponsiveTable, StatusPill, Tabs, activeTab, statusLabel,
  type Column,
} from "@/components/patterns";

export const metadata = { title: "Orders & delivery" };

type SP = { q?: string; sp?: string; status?: string; customer?: string; project?: string; pending?: string; ready?: string; tab?: string; ok?: string; err?: string };

function OverdueChip({ l, today }: { l: PendingLine; today: string }) {
  if (l.daysOverdue == null) return <span className="text-ink-faint">No date</span>;
  if (l.daysOverdue > 0) return <StatusPill status="overdue" label={`${l.daysOverdue} day${l.daysOverdue === 1 ? "" : "s"} overdue`} />;
  return l.expectedDate === today ? <StatusPill status="due_soon" label="Due today" /> : <span className="text-ink-soft">On time</span>;
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("orders");
  const sp = await searchParams;
  const db = await getDb();
  const today = todayIST();
  const customerId = Number(sp.customer) || undefined;
  const projectId = Number(sp.project) || undefined;
  const status = (ORDER_STATUSES as readonly string[]).includes(sp.status ?? "") ? sp.status : undefined;
  const q = sp.q?.trim();
  const company = await getActiveCompany(user); // v7: active company
  const spF = readSp(user, sp.sp); // v9: salesperson filter

  // Filter dropdown data does not depend on anything else: start it now, await it later.
  const listsP = Promise.all([
    db.select({ id: customers.id, name: customers.name }).from(customers).orderBy(asc(customers.name)),
    db.select({ id: projects.id, name: projects.name, code: projects.code }).from(projects).where(eq(projects.company, company)).orderBy(desc(projects.id)).limit(300),
    salespersonFilterOptions(db),
  ]);
  // v10: the site engineer sees only the orders won from technical BOQs he created (undefined for other roles)
  const scope = orderScope(user);
  const pending = await pendingDeliveryLines(db, { customerId, projectId, today, company, scope });
  const overdueCount = pending.filter((l) => (l.daysOverdue ?? 0) > 0).length;
  const inTransit = pending.filter((l) => l.deliveryStatus === "in_transit").length;
  const pendingOrderIds = new Set(pending.map((l) => l.orderId));
  // v8: fully delivered orders with something still to bill (goods are invoiced once the order is fully delivered)
  const showReady = canReadArea(user, "billing", "invoices");
  const readyIds = showReady ? await readyToInvoiceOrderIds(db, { company }) : [];

  const where: SQL[] = [eq(salesOrders.company, company)];
  if (scope) where.push(scope);
  if (status) where.push(eq(salesOrders.status, status));
  if (customerId) where.push(eq(salesOrders.customerId, customerId));
  if (projectId) where.push(eq(salesOrders.projectId, projectId));
  where.push(...spConds(salesOrders.salespersonId, spF));
  if (q) {
    const like = `%${q}%`;
    const c = or(ilike(salesOrders.number, like), ilike(salesOrders.customerPoNumber, like), ilike(customers.name, like));
    if (c) where.push(c);
  }
  if (sp.ready === "1") where.push(readyIds.length ? inArray(salesOrders.id, readyIds) : eq(salesOrders.id, -1));
  if (sp.pending === "1") where.push(pendingOrderIds.size ? inArray(salesOrders.id, [...pendingOrderIds]) : eq(salesOrders.id, -1));

  const orders = await db
    .select({
      id: salesOrders.id, number: salesOrders.number, customerPoNumber: salesOrders.customerPoNumber, customerPoDate: salesOrders.customerPoDate,
      status: salesOrders.status, orderDate: salesOrders.orderDate, expectedDelivery: salesOrders.expectedDelivery, total: salesOrders.total,
      customerName: customers.name, projectName: projects.name, salesperson: users.name,
    })
    .from(salesOrders)
    .leftJoin(customers, eq(customers.id, salesOrders.customerId))
    .leftJoin(users, eq(users.id, salesOrders.salespersonId))
    .leftJoin(projects, eq(projects.id, salesOrders.projectId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(salesOrders.orderDate), desc(salesOrders.id))
    .limit(200);
  const progress = await orderProgress(db, orders.map((o) => o.id), today);

  const [custList, projList, spList] = await listsP;
  const write = canWrite(user, "orders") && canCreateOrders(user.role); // only used for "New order" here
  const money = canSeeSellingValues(user.role); // store and engineer see quantities, never order values

  const tab = activeTab(sp.tab, ["orders", "pending"] as const);
  const qs = (patch: Partial<SP>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ok: undefined, err: undefined, ...patch })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `/orders?${s}` : "/orders";
  };
  const orderFilters = [q, status, customerId, projectId, spParam(spF), sp.pending === "1" ? "1" : undefined, sp.ready === "1" ? "1" : undefined].filter(Boolean).length;
  const lineFilters = [customerId, projectId].filter(Boolean).length;

  type Order = (typeof orders)[number];
  const orderCols: Column<Order>[] = [
    { key: "no", header: "Order", card: "title", nowrap: true,
      cell: (o, i) => (
        <>
          <Link href={`/orders/${o.id}`} data-help={i === 0 ? "order-first-row" : undefined} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{o.number}</Link>
          <div className="text-caption font-normal text-ink-soft">{fmtDate(o.orderDate)}</div>
        </>
      ) },
    { key: "customer", header: "Customer / project", card: "subtitle", className: "max-w-60 whitespace-normal",
      cell: (o) => (
        <>
          <div className="font-medium text-ink">{o.customerName ?? "-"}</div>
          {o.projectName && <div className="truncate text-caption text-ink-soft">{o.projectName}</div>}
        </>
      ) },
    { key: "status", header: "Status", card: "badge", cell: (o) => <StatusPill status={o.status} /> },
    ...(money ? [{ key: "value", header: "Value", align: "right" as const, card: "amount" as const, nowrap: true, cell: (o: Order) => money0(o.total) }] : []),
    { key: "po", header: "Customer PO", nowrap: true,
      cell: (o) => <>{o.customerPoNumber || "-"}{o.customerPoDate && <div className="text-caption text-ink-soft">{fmtDate(o.customerPoDate)}</div>}</> },
    { key: "expected", header: "Expected", nowrap: true, priority: 3, cell: (o) => fmtDate(o.expectedDelivery) },
    { key: "sp", header: "Salesperson", nowrap: true, priority: 3, className: "text-ink-soft", cell: (o) => o.salesperson ?? "-" },
    { key: "delivery", header: "Delivery",
      cell: (o) => {
        const p = progress.get(o.id) ?? { totalLines: 0, deliveredLines: 0, pendingLines: 0, overdueLines: 0 };
        const isOpen = (OPEN_ORDER_STATUSES as readonly string[]).includes(o.status);
        return (
          <div className="flex flex-col gap-1 max-sm:w-40">
            <ProgressBar value={p.deliveredLines} max={p.totalLines} label={`${p.deliveredLines} of ${p.totalLines} lines delivered`} caption={`${p.deliveredLines}/${p.totalLines} lines`} />
            {isOpen && p.overdueLines > 0 && <StatusPill status="overdue" label={`${p.overdueLines} overdue`} />}
          </div>
        );
      } },
  ];

  const lineCols: Column<PendingLine>[] = [
    { key: "item", header: "Item", card: "title", className: "max-w-72 whitespace-normal",
      cell: (l) => (
        <>
          <Link href={`/orders/${l.orderId}#line-${l.lineId}`} className="rt-stretch font-medium text-ink hover:underline">{l.description}</Link>
          {l.remarks && <div className="text-caption font-normal text-ink-soft">{l.remarks}</div>}
        </>
      ) },
    { key: "overdue", header: "Overdue", card: "badge", nowrap: true, cell: (l) => <OverdueChip l={l} today={today} /> },
    { key: "customer", header: "Customer", card: "subtitle", className: "max-w-52 whitespace-normal",
      cell: (l) => <>{l.customerName}{l.projectName && <div className="truncate text-caption text-ink-soft">{l.projectName}</div>}</> },
    { key: "pending", header: "Qty pending", align: "right", card: "amount", nowrap: true,
      cell: (l) => <>{qty(l.pendingQty)} <span className="text-caption text-ink-soft">{l.uom}</span><div className="text-caption font-normal text-ink-faint">of {qty(l.qty)}</div></> },
    { key: "po", header: "PO / order", nowrap: true,
      cell: (l) => <>{l.customerPoNumber || "-"}<div className="text-caption text-ink-soft">{l.orderNumber}</div></> },
    { key: "status", header: "Status", cell: (l) => <StatusPill status={l.deliveryStatus} label={LINE_STATUS_LABEL[l.deliveryStatus]} /> },
    { key: "expected", header: "Expected", nowrap: true, priority: 3, cell: (l) => fmtDate(l.expectedDate) },
  ];

  const custSelect = (
    <Select name="customer" defaultValue={customerId ? String(customerId) : ""} aria-label="Customer">
      <option value="">All customers</option>
      {custList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </Select>
  );
  const projSelect = (
    <Select name="project" defaultValue={projectId ? String(projectId) : ""} aria-label="Project">
      <option value="">All projects</option>
      {projList.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
    </Select>
  );

  return (
    <ListPage
      title="Orders & delivery"
      subtitle="Customer purchase orders, line-wise delivery status and challans."
      primaryAction={write && <LinkButton href="/orders/new" data-help="order-new"><Plus className="icon-sm" aria-hidden /> New order</LinkButton>}
      notices={<><Flash ok={sp.ok} err={sp.err} /><KeepFresh renderedAt={Date.now()} /></>}
      stats={
        <div data-help="order-metrics"><MetricStrip>
          <Metric label="Pending lines" value={pending.length} hint={`Across ${pendingOrderIds.size} open order${pendingOrderIds.size === 1 ? "" : "s"}`}
            tone={pending.length ? "warn" : "good"} href={qs({ tab: "pending" })} />
          {showReady && (
            <div data-help="order-metric-ready"><Metric label="Ready to invoice" value={readyIds.length} hint="Fully delivered, not yet billed in full"
              tone={readyIds.length ? "warn" : "good"} href={qs({ tab: "orders", ready: "1", pending: undefined })} /></div>
          )}
          <Metric label="Overdue lines" value={overdueCount} hint="Expected date has passed" tone={overdueCount ? "bad" : "good"} href={qs({ tab: "pending" })} />
          <Metric href={qs({ tab: "pending" })} label="In transit" value={inTransit} hint="Waiting for vendor supply" />
          {money
            ? <Metric href={qs({ tab: "pending" })} label="Pending value" value={money0(pending.reduce((s, l) => s + l.pendingQty * l.rate, 0))} hint="Ex-GST, yet to deliver" />
            : <Metric href={qs({ tab: "orders", pending: "1" })} label="Open orders" value={pendingOrderIds.size} hint="With lines still to deliver" />}
        </MetricStrip></div>
      }
      tabs={
        <Tabs label="Order views" basePath="/orders" params={{ ...sp, ok: undefined, err: undefined }} active={tab} items={[
          { id: "orders", label: <span data-help="order-tab-orders">Customer orders</span>, count: orders.length },
          { id: "pending", label: <span data-help="order-tab-pending">Pending delivery lines</span>, count: pending.length, alert: overdueCount > 0 },
        ]} />
      }
      filters={
        <>
          {tab === "orders" ? (
            <div data-help="order-search"><ListFilters q={q} placeholder="Search order, PO number, customer" clearHref="/orders" activeCount={orderFilters}>
              <Select name="status" defaultValue={status ?? ""} aria-label="Status">
                <option value="">All statuses</option>
                {ORDER_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </Select>
              {custSelect}
              {projSelect}
              <SalespersonFilter options={spList} value={spParam(spF)} />
              <Select name="pending" defaultValue={sp.pending === "1" ? "1" : ""} aria-label="Delivery">
                <option value="">Any delivery state</option>
                <option value="1">Has pending lines</option>
              </Select>
              {showReady && (
                <Select name="ready" defaultValue={sp.ready === "1" ? "1" : ""} aria-label="Billing">
                  <option value="">Any billing state</option>
                  <option value="1">Ready to invoice</option>
                </Select>
              )}
            </ListFilters></div>
          ) : (
            <div data-help="order-pending-filters"><ListFilters searchName={false} clearHref="/orders?tab=pending" activeCount={lineFilters} hidden={{ tab: "pending" }}>
              {custSelect}
              {projSelect}
            </ListFilters></div>
          )}
        </>
      }
      isEmpty={tab === "orders" ? orders.length === 0 : pending.length === 0}
      empty={tab === "orders"
        ? (
          <ListEmpty filtered={orderFilters > 0} noun="orders" clearHref="/orders" title={orderFilters > 0 ? undefined : "No customer orders yet"}
            action={write && <LinkButton href="/orders/new"><Plus className="icon-sm" aria-hidden /> Record a customer PO</LinkButton>}>
            Record a customer PO from a won quotation or enter it by hand.
          </ListEmpty>
        )
        : (
          <ListEmpty filtered={false} noun="pending lines" title={lineFilters > 0 ? "Nothing pending for these filters" : "Nothing pending"}>
            Every customer PO line is delivered.
          </ListEmpty>
        )}
      resultSummary={tab === "orders"
        ? (orders.length === 200 ? "Showing the latest 200 orders. Use filters to narrow down." : `${orders.length} order${orders.length === 1 ? "" : "s"}`)
        : `${pending.length} pending line${pending.length === 1 ? "" : "s"}${overdueCount ? ` · ${overdueCount} overdue` : ""}`}
    >
      {tab === "orders"
        ? <div data-help="order-list"><ResponsiveTable rows={orders} columns={orderCols} rowKey={(o) => o.id} caption="Customer orders" /></div>
        : (
          <div data-help="order-pending-list"><ResponsiveTable rows={pending} columns={lineCols} rowKey={(l) => l.lineId} caption="Pending delivery lines"
            rowClassName={(l) => cx((l.daysOverdue ?? 0) > 0 && "bg-danger-soft")} /></div>
        )}
    </ListPage>
  );
}
