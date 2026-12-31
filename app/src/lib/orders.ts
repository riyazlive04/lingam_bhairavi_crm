/**
 * Orders & delivery domain helpers (customer POs = sales_orders). Maintainer: Sirah Digital.
 * Implements shared business rule 7 (delivery → deliveredQty, line status, order status).
 * Version 2: customer returns (rule 13) reduce what counts as delivered. Net delivered = deliveredQty − returnedQty,
 * so a fully returned line goes back to pending and shows up in the pending-delivery tracking again.
 */
import type { CompanyKey } from "./companies";
import { and, asc, eq, inArray, isNull, lt, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, items, projects, salesOrderLines, salesOrders } from "@/db/schema";
import { daysBetween, round2, todayIST } from "./format";

/** A Drizzle transaction handle (same query API as DB). */
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type DbOrTx = DB | Tx;

export const OPEN_ORDER_STATUSES = ["open", "partial"] as const;
/** Line statuses that still need a delivery. */
export const PENDING_LINE_STATUSES = ["pending", "ordered", "in_transit", "partial"] as const;
/** Statuses a user may set manually on a line (delivered/partial are derived from challans). */
export const MANUAL_LINE_STATUSES = ["pending", "ordered", "in_transit", "cancelled"] as const;

export const LINE_STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  ordered: "Ordered from vendor",
  in_transit: "In transit",
  partial: "Partially delivered",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const EPS = 1e-6;

/** Net delivered qty of a line (rule 13): delivered − returned, never below 0. */
export function netDeliveredQty(deliveredQty: number, returnedQty: number | null | undefined): number {
  return Math.max(0, round2(Number(deliveredQty) - Number(returnedQty ?? 0)));
}

/** Qty still to deliver on a line = ordered − net delivered (never below 0). */
export function pendingQtyOf(l: { qty: number; deliveredQty: number; returnedQty?: number | null }): number {
  return Math.max(0, round2(Number(l.qty) - netDeliveredQty(l.deliveredQty, l.returnedQty)));
}

/** Rule 7: line status after a delivery quantity change. Pass the NET delivered qty (delivered − returned). Keeps manual statuses (ordered/in_transit) while nothing is delivered. */
export function lineStatusFor(qtyOrdered: number, deliveredQty: number, current: string): string {
  if (current === "cancelled") return "cancelled";
  if (deliveredQty >= qtyOrdered - EPS) return "delivered";
  if (deliveredQty > EPS) return "partial";
  return current === "partial" || current === "delivered" ? "pending" : current;
}

/** Rule 7: order status from its lines. Closed/cancelled orders are never changed automatically. */
export function orderStatusFor(lines: { deliveryStatus: string; deliveredQty: number }[], current: string): string {
  if (current === "closed" || current === "cancelled") return current;
  const active = lines.filter((l) => l.deliveryStatus !== "cancelled");
  if (active.length > 0 && active.every((l) => l.deliveryStatus === "delivered")) return "delivered";
  if (active.some((l) => l.deliveredQty > EPS)) return "partial";
  return "open";
}

/** Recompute and persist the order status from its lines (call inside the same transaction). */
export async function recomputeOrderStatus(db: DbOrTx, orderId: number): Promise<string> {
  const [order] = await db.select({ status: salesOrders.status }).from(salesOrders).where(eq(salesOrders.id, orderId));
  if (!order) throw new Error("Order not found");
  const lines = await db
    .select({ deliveryStatus: salesOrderLines.deliveryStatus, deliveredQty: salesOrderLines.deliveredQty, returnedQty: salesOrderLines.returnedQty })
    .from(salesOrderLines)
    .where(eq(salesOrderLines.orderId, orderId));
  // net delivered (rule 13): returned goods no longer count as delivered
  const next = orderStatusFor(lines.map((l) => ({ deliveryStatus: l.deliveryStatus, deliveredQty: netDeliveredQty(l.deliveredQty, l.returnedQty) })), order.status);
  if (next !== order.status) await db.update(salesOrders).set({ status: next }).where(eq(salesOrders.id, orderId));
  return next;
}

/** Recompute the order total from its lines (Σ qty × rate, excluding cancelled lines). */
export async function recomputeOrderTotal(db: DbOrTx, orderId: number): Promise<number> {
  const lines = await db
    .select({ qty: salesOrderLines.qty, rate: salesOrderLines.rate, st: salesOrderLines.deliveryStatus })
    .from(salesOrderLines)
    .where(eq(salesOrderLines.orderId, orderId));
  const total = round2(lines.filter((l) => l.st !== "cancelled").reduce((s, l) => s + round2(Number(l.qty) * Number(l.rate)), 0));
  await db.update(salesOrders).set({ total }).where(eq(salesOrders.id, orderId));
  return total;
}

export type PendingLine = {
  lineId: number;
  orderId: number;
  orderNumber: string;
  customerPoNumber: string | null;
  customerId: number;
  customerName: string;
  projectId: number | null;
  projectName: string | null;
  description: string;
  uom: string;
  qty: number;
  /** gross delivered qty (all challans) */
  deliveredQty: number;
  /** qty the customer sent back (posted credit notes) */
  returnedQty: number;
  /** qty − (deliveredQty − returnedQty) */
  pendingQty: number;
  /** order rate (ex-GST) */
  rate: number;
  deliveryStatus: string;
  expectedDate: string | null;
  remarks: string | null;
  /** > 0 when expectedDate is in the past; 0 when due today/future; null when no expected date */
  daysOverdue: number | null;
};

/** Every undelivered line across open/partial orders, most overdue first. */
export async function pendingDeliveryLines(
  db: DbOrTx,
  /** v10: scope = extra WHERE on sales_orders (record-scope orderScope: the site engineer's own orders) */
  opts: { customerId?: number; projectId?: number; orderId?: number; today?: string; company?: CompanyKey; scope?: SQL } = {},
): Promise<PendingLine[]> {
  const today = opts.today ?? todayIST();
  const rows = await db
    .select({
      lineId: salesOrderLines.id,
      orderId: salesOrders.id,
      orderNumber: salesOrders.number,
      customerPoNumber: salesOrders.customerPoNumber,
      customerId: salesOrders.customerId,
      customerName: customers.name,
      projectId: salesOrders.projectId,
      projectName: projects.name,
      description: salesOrderLines.description,
      uom: salesOrderLines.uom,
      qty: salesOrderLines.qty,
      deliveredQty: salesOrderLines.deliveredQty,
      returnedQty: salesOrderLines.returnedQty,
      rate: salesOrderLines.rate,
      deliveryStatus: salesOrderLines.deliveryStatus,
      lineExpected: salesOrderLines.expectedDate,
      orderExpected: salesOrders.expectedDelivery,
      remarks: salesOrderLines.remarks,
    })
    .from(salesOrderLines)
    .innerJoin(salesOrders, eq(salesOrders.id, salesOrderLines.orderId))
    .leftJoin(customers, eq(customers.id, salesOrders.customerId))
    .leftJoin(projects, eq(projects.id, salesOrders.projectId))
    .where(and(
      inArray(salesOrders.status, [...OPEN_ORDER_STATUSES]),
      inArray(salesOrderLines.deliveryStatus, [...PENDING_LINE_STATUSES]),
      lt(sql`${salesOrderLines.deliveredQty} - ${salesOrderLines.returnedQty}`, salesOrderLines.qty),
      opts.customerId ? eq(salesOrders.customerId, opts.customerId) : undefined,
      opts.projectId ? eq(salesOrders.projectId, opts.projectId) : undefined,
      opts.orderId ? eq(salesOrders.id, opts.orderId) : undefined,
      opts.company ? eq(salesOrders.company, opts.company) : undefined,
      opts.scope,
    ))
    .orderBy(asc(salesOrders.id), asc(salesOrderLines.sortOrder));

  const out: PendingLine[] = rows.map((r) => {
    const expectedDate = r.lineExpected ?? r.orderExpected ?? null;
    const qty = Number(r.qty), deliveredQty = Number(r.deliveredQty), returnedQty = Number(r.returnedQty ?? 0);
    return {
      lineId: r.lineId, orderId: r.orderId, orderNumber: r.orderNumber, customerPoNumber: r.customerPoNumber,
      customerId: r.customerId, customerName: r.customerName ?? "-", projectId: r.projectId, projectName: r.projectName,
      description: r.description, uom: r.uom, qty, deliveredQty, returnedQty, pendingQty: pendingQtyOf({ qty, deliveredQty, returnedQty }), rate: Number(r.rate),
      deliveryStatus: r.deliveryStatus, expectedDate, remarks: r.remarks,
      daysOverdue: expectedDate ? Math.max(0, daysBetween(expectedDate, today)) : null,
    };
  });
  // most overdue first; then due soonest; lines without an expected date last
  out.sort((a, b) => {
    const ka = a.expectedDate ? daysBetween(today, a.expectedDate) : Number.MAX_SAFE_INTEGER;
    const kb = b.expectedDate ? daysBetween(today, b.expectedDate) : Number.MAX_SAFE_INTEGER;
    return ka - kb || a.orderId - b.orderId;
  });
  return out;
}

export type OrderProgress = { totalLines: number; deliveredLines: number; pendingLines: number; overdueLines: number };

/** Per-order line progress: delivered X/Y (excluding cancelled lines) and overdue pending lines. */
export async function orderProgress(db: DbOrTx, orderIds: number[], today = todayIST()): Promise<Map<number, OrderProgress>> {
  const map = new Map<number, OrderProgress>();
  if (!orderIds.length) return map;
  const rows = await db
    .select({
      orderId: salesOrderLines.orderId,
      total: sql<number>`count(*)`.mapWith(Number),
      delivered: sql<number>`count(*) filter (where ${salesOrderLines.deliveryStatus} = 'delivered')`.mapWith(Number),
      overdue: sql<number>`count(*) filter (where ${salesOrderLines.deliveryStatus} <> 'delivered'
        and coalesce(${salesOrderLines.expectedDate}, ${salesOrders.expectedDelivery}) < ${today})`.mapWith(Number),
    })
    .from(salesOrderLines)
    .innerJoin(salesOrders, eq(salesOrders.id, salesOrderLines.orderId))
    .where(and(inArray(salesOrderLines.orderId, orderIds), notInArray(salesOrderLines.deliveryStatus, ["cancelled"])))
    .groupBy(salesOrderLines.orderId);
  for (const r of rows) {
    map.set(r.orderId, { totalLines: r.total, deliveredLines: r.delivered, pendingLines: r.total - r.delivered, overdueLines: r.overdue });
  }
  return map;
}

/**
 * v10 (client, 31 Dec 2026): one customer PO, one order. Returns the number of a live (not cancelled) order of this
 * customer that already carries this PO number (case and spaces ignored), or null. Used by New order and Mark won.
 */
export async function orderWithPo(db: DB, customerId: number, poNumber: string): Promise<string | null> {
  const po = poNumber.trim();
  if (!po) return null;
  const [dup] = await db.select({ number: salesOrders.number }).from(salesOrders)
    .where(and(eq(salesOrders.customerId, customerId), ne(salesOrders.status, "cancelled"), sql`lower(trim(${salesOrders.customerPoNumber})) = lower(${po})`)).limit(1);
  return dup?.number ?? null;
}

export const duplicatePoMessage = (po: string, orderNumber: string) =>
  `PO ${po} is already on order ${orderNumber} for this customer. Open that order instead of entering the PO again`;

// ---------------------------------------------------------------- v10: order lines and What to buy
const norm = (s: string | null | undefined) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * v10 (client, 31 Dec 2026: "when the order is punched it should come to What to buy"): What to buy works per item, so a
 * free-text line is linked to the item master when its text names exactly one active item (by name or description,
 * case and spaces ignored). Lines that match none, or more than one, stay as they are and are listed in What to buy to
 * link by hand. Returns how many lines were linked.
 */
export async function autoLinkOrderLines(db: DB, orderId: number): Promise<number> {
  const free = await db.select({ id: salesOrderLines.id, description: salesOrderLines.description }).from(salesOrderLines)
    .where(and(eq(salesOrderLines.orderId, orderId), isNull(salesOrderLines.itemId)));
  if (!free.length) return 0;
  const wanted = [...new Set(free.map((l) => norm(l.description.split(/\r?\n/)[0])).filter(Boolean))];
  if (!wanted.length) return 0;
  const cands = await db.select({ id: items.id, name: items.name, description: items.description, uom: items.uom }).from(items)
    .where(and(eq(items.active, true), or(
      inArray(sql`lower(regexp_replace(trim(${items.name}), '\\s+', ' ', 'g'))`, wanted),
      inArray(sql`lower(regexp_replace(trim(coalesce(${items.description}, '')), '\\s+', ' ', 'g'))`, wanted),
    )));
  const byText = new Map<string, Set<number>>();
  for (const c of cands) for (const k of new Set([norm(c.name), norm(c.description)])) if (k) byText.set(k, (byText.get(k) ?? new Set()).add(c.id));
  let n = 0;
  for (const l of free) {
    const ids = byText.get(norm(l.description.split(/\r?\n/)[0]));
    if (ids?.size !== 1) continue;
    await db.update(salesOrderLines).set({ itemId: [...ids][0] }).where(and(eq(salesOrderLines.id, l.id), isNull(salesOrderLines.itemId)));
    n++;
  }
  return n;
}

export type LineToLink = { lineId: number; orderId: number; orderNumber: string; customerName: string | null; description: string; pending: number; uom: string };

/** Open lines of buy-ready orders that What to buy cannot plan: not linked to an item and not marked "nothing to buy". */
export async function orderLinesToLink(db: DB, buyReadySql: SQL): Promise<LineToLink[]> {
  const rows = await db.select({
    lineId: salesOrderLines.id, orderId: salesOrders.id, orderNumber: salesOrders.number, customerName: customers.name,
    description: salesOrderLines.description, qty: salesOrderLines.qty, deliveredQty: salesOrderLines.deliveredQty, uom: salesOrderLines.uom,
  }).from(salesOrderLines)
    .innerJoin(salesOrders, eq(salesOrders.id, salesOrderLines.orderId))
    .leftJoin(customers, eq(customers.id, salesOrders.customerId))
    .where(and(
      inArray(salesOrders.status, [...OPEN_ORDER_STATUSES]), buyReadySql,
      isNull(salesOrderLines.itemId), eq(salesOrderLines.noPurchase, false),
      notInArray(salesOrderLines.deliveryStatus, ["cancelled", "delivered"]),
      sql`${salesOrderLines.qty} - ${salesOrderLines.deliveredQty} > 0.0001`,
    ))
    .orderBy(asc(salesOrders.orderDate), asc(salesOrders.id), asc(salesOrderLines.sortOrder));
  return rows.map((r) => ({ lineId: r.lineId, orderId: r.orderId, orderNumber: r.orderNumber, customerName: r.customerName, description: r.description, pending: round2(Number(r.qty) - Number(r.deliveredQty)), uom: r.uom }));
}

/** Open orders made after the order acceptance step that have not sent it yet: they are not in What to buy. */
export async function ordersAwaitingAcceptance(db: DB) {
  return db.select({ id: salesOrders.id, number: salesOrders.number, customerName: customers.name, orderDate: salesOrders.orderDate,
    poCheckedAt: salesOrders.poCheckedAt, poApprovedAt: salesOrders.poApprovedAt, poValue: salesOrders.poValue, total: salesOrders.total })
    .from(salesOrders).leftJoin(customers, eq(customers.id, salesOrders.customerId))
    .where(and(inArray(salesOrders.status, [...OPEN_ORDER_STATUSES]), eq(salesOrders.acceptanceRequired, true), isNull(salesOrders.acceptanceSentAt)))
    .orderBy(asc(salesOrders.orderDate), asc(salesOrders.id));
}
