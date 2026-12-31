import { KeepFresh } from "@/components/keep-fresh";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { Ban, FileText, FileSpreadsheet, GraduationCap, Lock, Receipt, RotateCcw, Truck, Undo2, Wallet } from "lucide-react";
import { getDb } from "@/db";
import { customers, deliveries, deliveryLines, items, projects, proformaInvoices, quotations, salesInvoices, salesOrderLines, salesOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { orderScope } from "@/lib/record-scope";
import { canCreateOrders, canRead, canReadArea, canSeeSellingValues, canSeeVendorRates, canWrite, canWriteArea } from "@/lib/rbac";
import { PROFORMA_STATUS_LABEL, type ProformaStatus } from "@/lib/proforma";
import { fmtDate, money as fmtMoney, money0, qty, todayIST } from "@/lib/format";
import { LINE_STATUS_LABEL, MANUAL_LINE_STATUSES, OPEN_ORDER_STATUSES, netDeliveredQty, pendingQtyOf } from "@/lib/orders";
import { noteBalance, reasonLabel, returnsForOrder } from "@/lib/returns";
import { customerAdvances, receiptNumber } from "@/lib/billing";
import { Field, Flash, Input, LinkButton, Select, Textarea, cx } from "@/components/ui";
import {
  Callout, ConfirmButton, DetailPage, KeyValueGrid, MetaChip, ProgressBar, ResponsiveTable, SectionCard, StatusPill, SummaryRows, Tabs, activeTab, tabHref,
  type Column, type TabItem,
} from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { changeOrderStatus, recordDelivery, setOrderSalesperson, updateOrderLine } from "../actions";
import { SalespersonInline } from "@/components/salesperson-select";
import { salespersonNames, salespersonOptions } from "@/lib/salesperson-server";
import { approveEarlyInvoice, rejectEarlyInvoice } from "../../billing/actions";
import { invoiceReadiness } from "@/lib/invoice-readiness";
import { pendingEarlyInvoiceRequest } from "@/lib/invoice-readiness-server";
import { newExpenseHref } from "@/lib/expense-targets";
import { CreateVendorPoButton } from "../../purchase-orders/_components/create-po-button";
import { LinkedPosCard } from "../../purchase-orders/_components/linked-pos-card";
import { OrderPnlCard } from "../../reports/_components/order-pnl-card";
import { ShortfallCallout } from "../../purchase-advisor/_components/shortfall-callout";
import { PoAcceptanceCard } from "../_components/po-acceptance-card";

/**
 * REFERENCE DETAIL PAGE (design system v2). Module teams copy this structure:
 * DetailPage > meta chips, primary / secondary / more actions (ConfirmButton for destructive ones),
 * Callout notices, Tabs (?tab=), SectionCard + ResponsiveTable per tab, summary aside.
 */
export const metadata = { title: "Customer order" };

type Line = typeof salesOrderLines.$inferSelect & { itemCode: string | null };

function effectiveExpected(l: Line, orderExpected: string | null) {
  return l.expectedDate ?? orderExpected;
}

/** Quick per-line status / expected date / remarks form. */
function LineUpdateForm({ orderId, line, help }: { orderId: number; line: Line; help?: boolean }) {
  const current = (MANUAL_LINE_STATUSES as readonly string[]).includes(line.deliveryStatus) ? line.deliveryStatus : "pending";
  return (
    <details className="group">
      <summary className="cursor-pointer select-none rounded-md px-2 py-1 text-xs font-medium text-brand-700 hover:bg-muted dark:text-brand-300" data-help={help ? "order-line-update" : undefined}>Update</summary>
      <form action={updateOrderLine} className="mt-2 grid w-64 gap-2 rounded-lg border border-line bg-surface p-3 shadow-sm">
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="lineId" value={line.id} />
        <Field label="Status">
          <Select name="status" defaultValue={current} data-help={help ? "order-line-status" : undefined}>
            {MANUAL_LINE_STATUSES.map((s) => <option key={s} value={s}>{LINE_STATUS_LABEL[s]}</option>)}
          </Select>
        </Field>
        <Field label="Expected date" hint="Required for in-transit items">
          <Input type="date" name="expectedDate" defaultValue={line.expectedDate ?? ""} data-help={help ? "order-line-expected" : undefined} />
        </Field>
        <Field label="Customer part no." hint="As on the customer's PO. Prints on the invoice and challan">
          <Input name="partNo" defaultValue={line.partNo ?? ""} maxLength={60} data-help={help ? "order-line-part-no-edit" : undefined} />
        </Field>
        <Field label="Remarks">
          <Textarea name="remarks" defaultValue={line.remarks ?? ""} maxLength={1000} className="min-h-14" placeholder="e.g. Vendor dispatch on 25th, LR no…" />
        </Field>
        <SubmitButton size="sm">Save line</SubmitButton>
      </form>
    </details>
  );
}

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; tab?: string }> }) {
  const user = await requireUser("orders");
  const { id } = await params;
  const sp = await searchParams;
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();
  const db = await getDb();
  const today = todayIST();

  const [order] = await db
    .select({
      o: salesOrders, customerName: customers.name, customerPhone: customers.phone, projectName: projects.name, projectCode: projects.code,
      quotationNumber: quotations.number,
    })
    .from(salesOrders)
    .leftJoin(customers, eq(customers.id, salesOrders.customerId))
    .leftJoin(projects, eq(projects.id, salesOrders.projectId))
    .leftJoin(quotations, eq(quotations.id, salesOrders.quotationId))
    .where(and(eq(salesOrders.id, orderId), orderScope(user))); // v10: the site engineer opens only his own orders
  if (!order) notFound();
  const o = order.o;
  // v9: salesperson credited with the order (Sales or the Owner can change it)
  const spWrite = canWrite(user, "orders") && canCreateOrders(user.role);
  const [spNames, spOptions] = await Promise.all([salespersonNames(db, [o.salespersonId]), spWrite ? salespersonOptions(db, o.salespersonId) : Promise.resolve([])]);
  const spName = o.salespersonId ? spNames.get(o.salespersonId) ?? null : null;

  const lineRows = await db.select({ l: salesOrderLines, itemCode: items.code }).from(salesOrderLines)
    .leftJoin(items, eq(items.id, salesOrderLines.itemId))
    .where(eq(salesOrderLines.orderId, orderId)).orderBy(asc(salesOrderLines.sortOrder), asc(salesOrderLines.id));
  const lines: Line[] = lineRows.map((r) => ({ ...r.l, itemCode: r.itemCode }));

  const dels = await db.select().from(deliveries).where(eq(deliveries.orderId, orderId)).orderBy(desc(deliveries.date), desc(deliveries.id));
  const delCounts = dels.length
    ? await db.select({ deliveryId: deliveryLines.deliveryId, n: sql<number>`count(*)`.mapWith(Number), q: sql<number>`coalesce(sum(${deliveryLines.qty}),0)`.mapWith(Number) })
      .from(deliveryLines).where(inArray(deliveryLines.deliveryId, dels.map((d) => d.id))).groupBy(deliveryLines.deliveryId)
    : [];
  const invs = await db.select({ id: salesInvoices.id, number: salesInvoices.number, invoiceDate: salesInvoices.invoiceDate, total: salesInvoices.total, paidAmount: salesInvoices.paidAmount, status: salesInvoices.status })
    .from(salesInvoices).where(eq(salesInvoices.orderId, orderId)).orderBy(desc(salesInvoices.invoiceDate));

  const active = lines.filter((l) => l.deliveryStatus !== "cancelled");
  const deliveredLines = active.filter((l) => l.deliveryStatus === "delivered").length;
  // rule 13: returned goods no longer count as delivered
  const pendingLines = active.filter((l) => pendingQtyOf(l) > 1e-6);
  const overdue = pendingLines.filter((l) => { const e = effectiveExpected(l, o.expectedDelivery); return e && e < today; });
  const isOpen = (OPEN_ORDER_STATUSES as readonly string[]).includes(o.status);
  const write = canWrite(user, "orders");
  const money = canSeeSellingValues(user.role); // store and engineer: quantities only, no rates or values
  const billingWrite = canWrite(user, "billing");
  const uninvoiced = active.some((l) => netDeliveredQty(l.deliveredQty, l.returnedQty) > Number(l.invoicedQty) + 1e-6);
  const delivTotalQty = new Map(delCounts.map((d) => [d.deliveryId, d]));
  const returnsRead = canRead(user, "returns");
  const returnsWrite = canWrite(user, "returns");
  const billingRead = canRead(user, "billing");
  const [creditNotes, advances] = await Promise.all([
    returnsRead ? returnsForOrder(db, orderId) : Promise.resolve([]),
    billingRead ? customerAdvances(db, { orderId }) : Promise.resolve([]),
  ]);
  const canReturn = o.status !== "cancelled" && lines.some((l) => netDeliveredQty(l.deliveredQty, l.returnedQty) > 1e-6);
  const anyReturned = lines.some((l) => Number(l.returnedQty) > 1e-6);
  const poWrite = canWrite(user, "purchaseOrders");
  const showPurchasing = canRead(user, "purchaseOrders") || canSeeVendorRates(user.role);
  const canDeliver = write && isOpen && pendingLines.length > 0;
  const canInvoice = billingWrite && o.status !== "cancelled";
  // v8 delivery challan before invoice: goods are invoiced once the order is fully delivered (lib/invoice-readiness)
  const readiness = invoiceReadiness(lines, o.status);
  const isOwner = user.role === "admin";
  const earlyRequest = billingRead && !readiness.ready ? await pendingEarlyInvoiceRequest(db, o.id) : null;
  const expenseWrite = canWrite(user, "expenses") && o.status !== "cancelled";
  // v8 proforma invoices: Accounts raise them; sales and operations (who see order values) can view and print them
  const proformaBilling = canReadArea(user, "billing", "proformas");
  const proformaView = proformaBilling || canSeeSellingValues(user.role);
  const proformaWrite = canWriteArea(user, "billing", "proformas") && o.status !== "cancelled" && o.status !== "closed";
  const proformas = proformaView
    ? await db.select({ id: proformaInvoices.id, number: proformaInvoices.number, date: proformaInvoices.proformaDate, billMode: proformaInvoices.billMode, billPct: proformaInvoices.billPct, advanceAmount: proformaInvoices.advanceAmount, total: proformaInvoices.total, status: proformaInvoices.status })
      .from(proformaInvoices).where(eq(proformaInvoices.orderId, orderId)).orderBy(desc(proformaInvoices.proformaDate), desc(proformaInvoices.id))
    : [];

  // ------------------------------------------------------------------ tabs (?tab=)
  const tabIds = ["lines", "deliveries", ...(billingRead ? ["billing" as const] : []), ...(proformaView ? ["proformas" as const] : []), ...(returnsRead ? ["returns" as const] : []),
    ...(showPurchasing ? ["purchasing" as const] : [])] as const;
  const tab = activeTab(sp.tab, tabIds);
  const tabItems: TabItem[] = [
    { id: "lines", label: <span data-help="order-tab-lines">Lines</span>, count: lines.length, alert: isOpen && overdue.length > 0 },
    { id: "deliveries", label: <span data-help="order-tab-deliveries">Deliveries</span>, count: dels.length },
    ...(billingRead ? [{ id: "billing", label: <span data-help="order-tab-invoices">Invoices &amp; advances</span>, count: invs.length + advances.length }] : []),
    ...(proformaView ? [{ id: "proformas", label: <span data-help="order-tab-proformas">Proformas</span>, count: proformas.length }] : []),
    ...(returnsRead ? [{ id: "returns", label: <span data-help="order-tab-returns">Returns</span>, count: creditNotes.length }] : []),
    ...(showPurchasing ? [{ id: "purchasing", label: <span data-help="order-tab-purchasing">Vendor POs &amp; profit</span> }] : []),
  ];
  const base = `/orders/${o.id}`;
  const tabParams = { tab: sp.tab };
  /** Help tour: the first line that can still be updated carries the data-help ids. */
  const firstOpenLineId = lines.find((l) => l.deliveryStatus !== "delivered")?.id;

  // ------------------------------------------------------------------ table columns
  const lineCols: Column<Line>[] = [
    { key: "n", header: "#", card: "hidden", className: "text-ink-soft", cell: (_l, i) => i + 1 },
    { key: "item", header: "Item", card: "title", className: "max-w-72 whitespace-normal",
      cell: (l) => <>{l.description}{l.itemCode && <div className="text-caption font-normal text-ink-soft">Part No. {l.itemCode}</div>}{l.partNo && <div className="text-caption font-normal text-ink-soft">Customer Part No. {l.partNo}</div>}</> },
    { key: "ordered", header: "Ordered", align: "right", nowrap: true, cell: (l) => <>{qty(l.qty)} <span className="text-caption text-ink-soft">{l.uom}</span></> },
    { key: "delivered", header: <span data-help="order-delivered-header">Delivered</span>, label: "Delivered", align: "right", cell: (l) => qty(l.deliveredQty) },
    ...(anyReturned ? [{ key: "returned", header: "Returned", align: "right" as const,
      cell: (l: Line) => Number(l.returnedQty) > 0 ? <span className="text-danger">{qty(l.returnedQty)}</span> : "-" }] : []),
    { key: "invoiced", header: <span data-help="order-invoiced-header">Invoiced</span>, label: "Invoiced", align: "right", priority: 3, cell: (l) => qty(l.invoicedQty) },
    { key: "pending", header: <span data-help="order-pending-header">Pending</span>, label: "Pending", align: "right", card: "amount",
      cell: (l) => {
        if (l.deliveryStatus === "cancelled") return "-";
        const pend = pendingQtyOf(l);
        return <span className={cx("font-medium", pend > 0 && "text-warning")}>{qty(pend)}<span className="sm:hidden"> pending</span></span>;
      } },
    ...(money ? [{ key: "rate", header: "Rate", align: "right" as const, priority: 3 as const, nowrap: true, cell: (l: Line) => fmtMoney(l.rate) }] : []),
    { key: "status", header: "Status", card: "badge", cell: (l) => <StatusPill status={l.deliveryStatus} label={LINE_STATUS_LABEL[l.deliveryStatus]} /> },
    { key: "expected", header: "Expected", nowrap: true,
      cell: (l) => {
        const exp = effectiveExpected(l, o.expectedDelivery);
        const late = isOpen && l.deliveryStatus !== "delivered" && l.deliveryStatus !== "cancelled" && exp && exp < today;
        return (
          <span className="inline-flex flex-col items-end sm:items-start">
            <span>{fmtDate(exp)}</span>
            {late && <StatusPill status="late" label="Late" />}
            {!l.expectedDate && exp && <span className="text-caption text-ink-faint">Order default</span>}
          </span>
        );
      } },
    { key: "remarks", header: "Remarks", priority: 3, className: "max-w-56 whitespace-normal text-ink-soft", cell: (l) => l.remarks || "-" },
    ...(write && isOpen ? [{ key: "actions", header: <span className="sr-only">Actions</span>, label: "Actions", card: "actions" as const,
      cell: (l: Line) => l.deliveryStatus !== "delivered" ? <LineUpdateForm orderId={o.id} line={l} help={l.id === firstOpenLineId} /> : null }] : []),
  ];
  type Del = (typeof dels)[number];
  const delCols: Column<Del>[] = [
    { key: "no", header: "Challan", card: "title", nowrap: true,
      cell: (d, i) => <Link href={`/orders/${o.id}/challan/${d.id}`} data-help={i === 0 ? "order-first-challan" : undefined} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{d.number}</Link> },
    { key: "date", header: "Date", card: "subtitle", nowrap: true, cell: (d) => fmtDate(d.date) },
    { key: "vehicle", header: "Vehicle", cell: (d) => d.vehicleNo || "-" },
    { key: "by", header: "Received by", cell: (d) => d.receivedBy || "-" },
    { key: "lines", header: "Lines", align: "right", card: "amount", cell: (d) => delivTotalQty.get(d.id)?.n ?? 0 },
  ];
  type Inv = (typeof invs)[number];
  const invCols: Column<Inv>[] = [
    { key: "no", header: "Invoice", card: "title", nowrap: true,
      cell: (v) => billingRead ? <Link href={`/billing/invoices/${v.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{v.number}</Link> : v.number },
    { key: "date", header: "Date", card: "subtitle", nowrap: true, cell: (v) => fmtDate(v.invoiceDate) },
    { key: "total", header: "Total", align: "right", card: "amount", nowrap: true, cell: (v) => money0(v.total) },
    { key: "status", header: "Status", card: "badge", cell: (v) => <StatusPill status={v.status} /> },
  ];
  type Cn = (typeof creditNotes)[number];
  const cnCols: Column<Cn>[] = [
    { key: "no", header: "Credit note", card: "title", nowrap: true,
      cell: (r) => <Link href={`/returns/${r.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{r.status === "draft" ? "Draft" : r.number}</Link> },
    { key: "date", header: "Date", card: "subtitle", nowrap: true, cell: (r) => fmtDate(r.date) },
    { key: "reason", header: "Reason", cell: (r) => reasonLabel(r.reason) },
    ...(money ? [{ key: "total", header: "Total", align: "right" as const, card: "amount" as const, nowrap: true,
      cell: (r: Cn) => <>{money0(r.total)}{r.status === "posted" && noteBalance(r.total, r.adjustedAmount) > 0.005 && <div className="text-caption font-normal text-ink-soft">{money0(noteBalance(r.total, r.adjustedAmount))} unadjusted</div>}</> }] : []),
    { key: "status", header: "Status", card: "badge", cell: (r) => <StatusPill status={r.status} /> },
  ];
  type Adv = (typeof advances)[number];
  const advCols: Column<Adv>[] = [
    { key: "no", header: "Receipt", card: "title", nowrap: true,
      cell: (a) => <Link href={`/billing/receipts/${a.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{receiptNumber(a)}</Link> },
    { key: "date", header: "Date", card: "subtitle", nowrap: true, cell: (a) => fmtDate(a.date) },
    { key: "amount", header: "Amount", align: "right", card: "amount", nowrap: true, cell: (a) => money0(a.amount) },
    { key: "open", header: "Not yet applied", align: "right", nowrap: true, cell: (a) => a.balance > 0.005 ? money0(a.balance) : "-" },
  ];

  type Pi = (typeof proformas)[number];
  const piCols: Column<Pi>[] = [
    { key: "no", header: "Proforma", card: "title", nowrap: true,
      cell: (r) => <Link href={proformaBilling ? `/billing/proformas/${r.id}` : `/orders/${o.id}/proformas/${r.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link> },
    { key: "date", header: "Date", card: "subtitle", nowrap: true, cell: (r) => fmtDate(r.date) },
    { key: "for", header: "Ask for", cell: (r) => (r.billMode === "percent" ? `${r.billPct}% advance${r.advanceAmount != null ? `: ${fmtMoney(r.advanceAmount)}` : ""}` : "Full value") },
    { key: "total", header: "Total", align: "right", card: "amount", nowrap: true, cell: (r) => money0(r.total) },
    { key: "status", header: "Status", card: "badge", cell: (r) => <StatusPill status={r.status} label={PROFORMA_STATUS_LABEL[r.status as ProformaStatus] ?? r.status} /> },
  ];

  // ------------------------------------------------------------------ actions
  const invoiceBtn = (variant: "primary" | "secondary") => (
    <LinkButton href={`/billing/invoices/new?orderId=${o.id}`} variant={variant} data-help="order-create-invoice"
      title={readiness.ready ? undefined : `${readiness.message}${isOwner ? ". You can still invoice early after confirming" : o.earlyInvoiceApprovedAt ? ". The owner approved one early invoice" : ". Billing earlier needs the owner's approval"}`}>
      <FileText className="icon-sm" aria-hidden /> {readiness.ready || isOwner || o.earlyInvoiceApprovedAt ? "Create invoice" : "Invoice early (needs owner)"}
    </LinkButton>
  );
  // The most likely next step: bill once fully delivered, otherwise deliver what is pending.
  const primary = canInvoice && uninvoiced && (readiness.ready || !canDeliver)
    ? invoiceBtn("primary")
    : canDeliver
      ? <LinkButton href={`${base}#record-delivery`} data-help="order-record-delivery"><Truck className="icon-sm" aria-hidden /> Record delivery</LinkButton>
      : null;
  const invoiceIsPrimary = canInvoice && uninvoiced && (readiness.ready || !canDeliver);
  // v8: a fire fighting training done against this order (customer PO) gets its report from here
  const trainingWrite = canWriteArea(user, "amc", "training");
  const secondary = (
    <>
      {canInvoice && !invoiceIsPrimary && invoiceBtn("secondary")}
      {expenseWrite && (
        <LinkButton href={newExpenseHref({ kind: "order", id: o.id })} variant="secondary" data-help="order-add-expense">
          <Receipt className="icon-sm" aria-hidden /> Add expense
        </LinkButton>
      )}
      {billingWrite && o.status !== "cancelled" && o.status !== "closed" && (
        <LinkButton href={`/billing/advances?orderId=${o.id}&from=order`} variant="secondary" data-help="order-record-advance">
          <Wallet className="icon-sm" aria-hidden /> Record advance
        </LinkButton>
      )}
      {proformaWrite && (
        <LinkButton href={`/billing/proformas/new?orderId=${o.id}`} variant="secondary" data-help="order-proforma">
          <FileSpreadsheet className="icon-sm" aria-hidden /> Proforma invoice
        </LinkButton>
      )}
      {poWrite && isOpen && pendingLines.length > 0 && <CreateVendorPoButton salesOrderId={o.id} />}
      {returnsWrite && canReturn && (
        <LinkButton href={`/returns/new?orderId=${o.id}`} variant="secondary" data-help="order-record-return">
          <Undo2 className="icon-sm" aria-hidden /> Record return
        </LinkButton>
      )}
      {trainingWrite && o.status !== "cancelled" && (
        <LinkButton href={`/training-reports/new?orderId=${o.id}`} variant="secondary" data-help="order-training-report">
          <GraduationCap className="icon-sm" aria-hidden /> Training report
        </LinkButton>
      )}
    </>
  );
  const hasSecondary = (canInvoice && !invoiceIsPrimary) || expenseWrite || (billingWrite && o.status !== "cancelled" && o.status !== "closed") || proformaWrite
    || (poWrite && isOpen && pendingLines.length > 0) || (returnsWrite && canReturn) || (trainingWrite && o.status !== "cancelled");
  const more = write && (
    <>
      {isOpen && (
        <form action={changeOrderStatus}>
          <input type="hidden" name="orderId" value={o.id} />
          <input type="hidden" name="op" value="close" />
          <ConfirmButton variant="ghost" stacked pendingText="Closing…" confirmLabel="Yes, close order" data-help="order-close"
            confirm={pendingLines.length ? `${pendingLines.length} line(s) are still pending. Close anyway? Pending lines will no longer be tracked.` : "Close this order?"}>
            <Lock className="icon-sm" aria-hidden /> Close order
          </ConfirmButton>
        </form>
      )}
      {isOpen && dels.length === 0 && (
        <form action={changeOrderStatus}>
          <input type="hidden" name="orderId" value={o.id} />
          <input type="hidden" name="op" value="cancel" />
          <ConfirmButton variant="ghost" className="text-danger" confirmVariant="danger" stacked pendingText="Cancelling…" confirmLabel="Yes, cancel order"
            confirm="Cancel this order? It cannot be used for deliveries afterwards.">
            <Ban className="icon-sm" aria-hidden /> Cancel order
          </ConfirmButton>
        </form>
      )}
      {(o.status === "closed" || o.status === "cancelled") && (
        <form action={changeOrderStatus}>
          <input type="hidden" name="orderId" value={o.id} />
          <input type="hidden" name="op" value="reopen" />
          <SubmitButton variant="ghost" pendingText="Reopening…"><RotateCcw className="icon-sm" aria-hidden /> Reopen order</SubmitButton>
        </form>
      )}
    </>
  );
  const hasMore = write && (isOpen || o.status === "closed" || o.status === "cancelled");

  return (
    <DetailPage
      back={{ href: "/orders", label: "Orders" }}
      eyebrow="Customer order"
      title={o.number}
      status={<StatusPill status={o.status} />}
      meta={
        <>
          <MetaChip label="Customer">{order.customerName ?? "-"}</MetaChip>
          {o.customerPoNumber && <MetaChip label="PO">{o.customerPoNumber}</MetaChip>}
          {order.projectName && <MetaChip label="Project">{order.projectName}</MetaChip>}
          {spName && <MetaChip label="Salesperson">{spName}</MetaChip>}
          <MetaChip label="Expected">{fmtDate(o.expectedDelivery)}</MetaChip>
          {money && <MetaChip label="Value">{money0(o.total)}</MetaChip>}
        </>
      }
      primaryAction={primary}
      secondaryActions={hasSecondary ? secondary : undefined}
      moreActions={hasMore ? more : undefined}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          {/* v10: shows colleagues' changes (an approval, a PO check) without leaving and coming back */}
          <KeepFresh renderedAt={Date.now()} />
          {money && o.status !== "cancelled" && <PoAcceptanceCard db={db} o={o} user={user} />}
          {billingRead && o.status !== "cancelled" && !readiness.ready && (dels.length > 0 || invs.length > 0) && (
            <div data-help="order-invoice-wait"><Callout tone="info" title="Invoice after full delivery"
              action={canDeliver && <LinkButton href={`${base}#record-delivery`} variant="secondary" size="sm">Record the next delivery</LinkButton>}>
              {readiness.message}.{o.earlyInvoiceApprovedAt ? " The owner has approved one early invoice for this order." : isOwner ? " As the owner you can still invoice early from Create invoice." : " To bill earlier, use Invoice early and give a reason; the owner decides."}
            </Callout></div>
          )}
          {earlyRequest && (
            <Callout tone="warning" title="Early invoice waiting for the owner">
              {earlyRequest.userName ?? "Someone"} asked to invoice this order before it is fully delivered. Reason: {earlyRequest.reason}
              {isOwner && (
                <div className="mt-3 flex flex-wrap items-end gap-2" data-help="order-early-decide">
                  <form action={approveEarlyInvoice}>
                    <input type="hidden" name="orderId" value={o.id} />
                    <SubmitButton size="sm" variant="success" pendingText="Approving…">Approve early invoice</SubmitButton>
                  </form>
                  <form action={rejectEarlyInvoice} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="orderId" value={o.id} />
                    <Input name="note" maxLength={500} placeholder="Note for them (optional)" className="h-8 w-56" aria-label="Note" />
                    <SubmitButton size="sm" variant="secondary" pendingText="Saving…">Do not approve</SubmitButton>
                  </form>
                </div>
              )}
            </Callout>
          )}
          {isOpen && overdue.length > 0 && (
            <Callout tone="danger" title={`${overdue.length} line${overdue.length === 1 ? " is" : "s are"} overdue`}
              action={tab !== "lines" && <LinkButton href={tabHref(base, tabParams, "lines", "lines")} variant="secondary" size="sm">Show lines</LinkButton>}>
              The expected date has passed and the item has not been delivered yet. Update the status or expected date, or record the delivery.
            </Callout>
          )}
        </>
      }
      tabs={<Tabs label="Order sections" basePath={base} params={tabParams} active={tab} items={tabItems} />}
      aside={
        <>
          <div data-help="order-progress"><SectionCard title="Delivery progress" icon={Truck}>
            <ProgressBar value={deliveredLines} max={active.length} label={`${deliveredLines} of ${active.length} lines delivered`} caption={`${deliveredLines}/${active.length} lines`} />
            {!readiness.serviceOnly && (
              <p className="mt-2 text-caption text-ink-soft" data-help="order-goods-progress">
                Goods: {qty(readiness.delivered)} of {qty(readiness.ordered)} delivered{readiness.remaining > 0 ? `, ${qty(readiness.remaining)} to go` : ""}.{" "}
                {readiness.ready ? "Ready to invoice." : "Invoice after full delivery."}
              </p>
            )}
            {dels.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm" aria-label="Challans">
                {dels.slice(0, 5).map((d) => (
                  <li key={d.id} className="flex justify-between gap-2">
                    <Link href={`/orders/${o.id}/challan/${d.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{d.number}</Link>
                    <span className="text-ink-soft">{fmtDate(d.date)} · {qty(delivTotalQty.get(d.id)?.q ?? 0)} qty</span>
                  </li>
                ))}
                {dels.length > 5 && <li><Link href={tabHref(base, tabParams, "deliveries", "lines")} className="text-caption text-brand-700 hover:underline dark:text-brand-300">All {dels.length} challans</Link></li>}
              </ul>
            )}
            <SummaryRows className="mt-4" rows={[
              ["Pending lines", pendingLines.length],
              ["Overdue lines", <span key="o" className={cx(overdue.length > 0 && "text-danger")}>{overdue.length}</span>],
              ["Challans", dels.length],
              ["Invoices", invs.filter((i) => i.status !== "cancelled").length],
            ]} />
          </SectionCard></div>
          <SectionCard title="Order details">
            <KeyValueGrid columns={1} items={[
              { label: "Customer", value: order.customerName },
              { label: "Customer PO", value: o.customerPoNumber ? `${o.customerPoNumber}${o.customerPoDate ? ` dated ${fmtDate(o.customerPoDate)}` : ""}` : null },
              { label: "Order date", value: fmtDate(o.orderDate) },
              { label: "Salesperson", value: <SalespersonInline name={spName} options={spOptions} value={o.salespersonId} action={spWrite ? setOrderSalesperson : undefined} hidden={{ orderId: o.id }} /> },
              { label: "Expected delivery", value: fmtDate(o.expectedDelivery) },
              { label: "Project", value: order.projectName ? `${order.projectCode} · ${order.projectName}` : null },
              { label: "Quotation", value: order.quotationNumber && o.quotationId ? (canRead(user, "quotations") ? <Link className="text-brand-700 hover:underline dark:text-brand-300" href={`/quotations/${o.quotationId}`}>{order.quotationNumber}</Link> : order.quotationNumber) : null },
              ...(money ? [{ label: "Order value (ex-GST)", value: fmtMoney(o.total) }] : []),
              { label: "Notes", value: o.notes },
            ]} />
          </SectionCard>
        </>
      }
    >
      <ShortfallCallout orderId={o.id} role={user.role} who={user} />
      {tab === "lines" && (
        <>
          <div data-help="order-lines"><SectionCard title="Order lines" count={lines.length} flush>
            <ResponsiveTable flush rows={lines} columns={lineCols} rowKey={(l) => l.id} rowId={(l) => `line-${l.id}`} caption="Order lines"
              rowClassName={(l) => {
                const exp = effectiveExpected(l, o.expectedDelivery);
                const late = isOpen && l.deliveryStatus !== "delivered" && l.deliveryStatus !== "cancelled" && exp && exp < today;
                return cx("scroll-mt-36 target:bg-warning-soft", late && "bg-danger-soft", l.deliveryStatus === "cancelled" && "opacity-60");
              }} />
          </SectionCard></div>

          {canDeliver && (
            <div data-help="order-delivery-form"><SectionCard id="record-delivery" title="Record delivery (challan)" icon={Truck} description="Defaults to the full pending quantity. Set 0 to skip a line.">
              <form action={recordDelivery} className="space-y-4">
                <input type="hidden" name="orderId" value={o.id} />
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Field label="Challan date" required><Input type="date" name="date" required defaultValue={today} max={today} data-help="order-challan-date" /></Field>
                  <Field label="Vehicle no."><Input name="vehicleNo" maxLength={30} placeholder="TN 70 AB 1234" autoCapitalize="characters" data-help="order-vehicle" /></Field>
                  <Field label="Received by"><Input name="receivedBy" maxLength={120} placeholder="Name at site" data-help="order-received-by" /></Field>
                  <Field label="Notes"><Input name="notes" maxLength={2000} /></Field>
                </div>
                <fieldset>
                  <legend className="mb-2 text-sm font-medium text-ink">Quantity delivered now</legend>
                  <ul className="divide-y divide-line rounded-xl border border-line" data-help="order-delivery-qty">
                    {pendingLines.map((l) => {
                      const pend = pendingQtyOf(l);
                      return (
                        <li key={l.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                          <label htmlFor={`qty_${l.id}`} className="min-w-0 text-sm">
                            <span className="block font-medium text-ink">{l.description}</span>
                            <span className="text-caption text-ink-soft">Pending {qty(pend)} {l.uom} of {qty(l.qty)} · {LINE_STATUS_LABEL[l.deliveryStatus]}{Number(l.returnedQty) > 0 ? ` · ${qty(l.returnedQty)} returned, replacement due` : ""}</span>
                          </label>
                          <div className="flex items-center gap-2">
                            <Input id={`qty_${l.id}`} name={`qty_${l.id}`} type="number" inputMode="decimal" step="any" min={0} max={pend} defaultValue={pend} className="w-28 text-right" />
                            <span className="w-10 text-caption text-ink-soft">{l.uom}</span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </fieldset>
                <div className="flex justify-end">
                  <SubmitButton pendingText="Recording…" className="max-sm:w-full" data-help="order-delivery-save">Record delivery</SubmitButton>
                </div>
              </form>
            </SectionCard></div>
          )}
        </>
      )}

      {tab === "deliveries" && (
        <div data-help="order-deliveries"><SectionCard title="Deliveries" count={dels.length} icon={Truck} flush
          empty={dels.length === 0 && (canDeliver ? "No deliveries yet. Record a challan from the Lines tab when material leaves for the site." : "No deliveries yet.")}>
          <ResponsiveTable flush rows={dels} columns={delCols} rowKey={(d) => d.id} caption="Deliveries" />
        </SectionCard></div>
      )}

      {tab === "billing" && billingRead && (
        <>
          <div data-help="order-invoices"><SectionCard title="Invoices" count={invs.length} icon={FileText} flush
            empty={invs.length === 0 && (canInvoice ? "Not invoiced yet. Use “Create invoice” to bill delivered quantities." : "Not invoiced yet. Accounts will raise the invoice.")}>
            <ResponsiveTable flush rows={invs} columns={invCols} rowKey={(v) => v.id} caption="Invoices" />
          </SectionCard></div>
          <div data-help="order-advances"><SectionCard title="Advances received" count={advances.length} icon={Wallet} flush
            empty={advances.length === 0 && (billingWrite && o.status !== "cancelled" ? "No advance recorded. If the customer paid an advance against this PO, use “Record advance”." : "Advances against this order appear here.")}>
            <ResponsiveTable flush rows={advances} columns={advCols} rowKey={(a) => a.id} caption="Advances" />
          </SectionCard></div>
        </>
      )}

      {tab === "proformas" && proformaView && (
        <div data-help="order-proformas"><SectionCard title="Proforma invoices" count={proformas.length} icon={FileSpreadsheet} flush
          empty={proformas.length === 0 && (proformaWrite ? "No proforma yet. Use “Proforma invoice” to ask for an advance against this PO." : "Proforma invoices raised by Accounts for this order appear here.")}>
          <ResponsiveTable flush rows={proformas} columns={piCols} rowKey={(r) => r.id} caption="Proforma invoices" />
        </SectionCard></div>
      )}

      {tab === "returns" && returnsRead && (
        <div data-help="order-credit-notes"><SectionCard title="Credit notes" count={creditNotes.length} icon={Undo2} flush
          empty={creditNotes.length === 0 && (returnsWrite && canReturn ? "No returns on this order. If the customer sends material back, use “Record return”." : "Customer returns against this order appear here.")}>
          <ResponsiveTable flush rows={creditNotes} columns={cnCols} rowKey={(r) => r.id} caption="Credit notes" />
        </SectionCard></div>
      )}

      {tab === "purchasing" && showPurchasing && (
        <div className="grid gap-4 empty:hidden xl:grid-cols-2">
          <OrderPnlCard orderId={o.id} />
          <LinkedPosCard role={user.role} who={user} salesOrderId={o.id} />
        </div>
      )}
    </DetailPage>
  );
}
