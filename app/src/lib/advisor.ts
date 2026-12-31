/**
 * Purchase advisor: database side. Maintainer: Sirah Digital.
 * Everything is computed with queries (no tables of its own). The maths lives in ./advisor-core (unit tested).
 *
 * - shortfalls():        per item, open sales order demand vs stock + incoming vendor POs, oldest order first
 * - softDemandByItem():  quote lines (sent / negotiation / won, not yet an order) per item
 * - orderShortfall() / quotationShortfall(): the pop-up on the order and quotation pages
 * - vendorAdvice():      vendors ranked per item from posted bills, POs and vendor_items, then vendors that supply the
 *                        item's category (vendor_categories) with no price yet
 * - stockPlans():        "Consider keeping" quantities for the next 3 months
 * Suggestions only. Nothing here buys anything.
 */
import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, notInArray, or, sql } from "drizzle-orm";
import {
  customers, deliveries, deliveryLines, items, priceHistory, purchaseInvoiceLines, purchaseInvoices, purchaseOrderLines, purchaseOrders,
  quotationLines, quotations, salesOrderLines, salesOrders, stockAllocations, stockMovements, vendorItems, vendors,
} from "@/db/schema";
import { addDays, addMonths, round2, todayIST } from "./format";
import type { Executor } from "./items";
import { stockOnHand } from "./stock";
import { buyReady } from "./order-acceptance";
import { categoryVendorsForItems } from "./purchasing";
import {
  HISTORY_WINDOW_DAYS, PLAN_HISTORY_MONTHS, allocateItem, rankVendors, softDemand, stockPlan, vendorStats,
  type DemandLine, type IncomingLine, type ItemAllocation, type PoReceipt, type PurchasePoint, type Reservation, type SoftLine,
  type SoftResult, type StockPlan, type VendorInput, type VendorOption,
} from "./advisor-core";

export * from "./advisor-core";

/** POs whose unreceived qty still counts as coming in. Closed POs were closed short, so the rest will not come. */
export const INCOMING_PO_STATUSES = ["draft", "sent", "partial"] as const;
const OPEN_ORDER = ["open", "partial"] as const;
const SOFT_QUOTE_STATUSES = ["sent", "negotiation", "won"] as const;

export type ItemInfo = {
  id: number; code: string; name: string; size: string | null; uom: string; groupName: string;
  lastPurchaseRate: number | null; lastPurchaseDate: string | null; lastPurchaseVendorId: number | null; listPrice: number | null;
};
export type ItemShortfall = { item: ItemInfo; alloc: ItemAllocation; incomingLines: IncomingLine[] };

const itemCols = {
  id: items.id, code: items.code, name: items.name, size: items.size, uom: items.uom, groupName: items.groupName,
  lastPurchaseRate: items.lastPurchaseRate, lastPurchaseDate: items.lastPurchaseDate, lastPurchaseVendorId: items.lastPurchaseVendorId, listPrice: items.listPrice,
};

async function itemInfo(db: Executor, ids: number[]): Promise<Map<number, ItemInfo>> {
  if (!ids.length) return new Map();
  const rows = await db.select(itemCols).from(items).where(inArray(items.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

/** Open sales order demand per item (qty − deliveredQty; returns do not add demand). v10: only orders whose order acceptance is sent. */
async function demandByItem(db: Executor, itemIds?: number[]): Promise<Map<number, DemandLine[]>> {
  const rows = await db
    .select({
      lineId: salesOrderLines.id, itemId: salesOrderLines.itemId, qty: salesOrderLines.qty, deliveredQty: salesOrderLines.deliveredQty,
      lineExpected: salesOrderLines.expectedDate, orderId: salesOrders.id, orderNumber: salesOrders.number, orderDate: salesOrders.orderDate,
      orderExpected: salesOrders.expectedDelivery, customerName: customers.name,
    })
    .from(salesOrderLines)
    .innerJoin(salesOrders, eq(salesOrders.id, salesOrderLines.orderId))
    .leftJoin(customers, eq(customers.id, salesOrders.customerId))
    .where(and(
      inArray(salesOrders.status, [...OPEN_ORDER]),
      buyReady(), // v10: an order counts once its order acceptance is sent (older orders always)
      notInArray(salesOrderLines.deliveryStatus, ["cancelled", "delivered"]),
      isNotNull(salesOrderLines.itemId),
      sql`${salesOrderLines.qty} - ${salesOrderLines.deliveredQty} > 0.0001`,
      itemIds ? inArray(salesOrderLines.itemId, itemIds) : undefined,
    ));
  const out = new Map<number, DemandLine[]>();
  for (const r of rows) {
    const list = out.get(r.itemId!) ?? [];
    list.push({
      lineId: r.lineId, orderId: r.orderId, orderNumber: r.orderNumber, orderDate: r.orderDate, customerName: r.customerName,
      expectedDate: r.lineExpected ?? r.orderExpected ?? null, need: round2(Number(r.qty) - Number(r.deliveredQty)),
    });
    out.set(r.itemId!, list);
  }
  return out;
}

/** Vendor PO qty not yet received per item. */
async function incomingByItem(db: Executor, itemIds?: number[]): Promise<Map<number, IncomingLine[]>> {
  const rows = await db
    .select({
      poLineId: purchaseOrderLines.id, itemId: purchaseOrderLines.itemId, qty: purchaseOrderLines.qty, receivedQty: purchaseOrderLines.receivedQty,
      salesOrderLineId: purchaseOrderLines.salesOrderLineId, poId: purchaseOrders.id, poNumber: purchaseOrders.number, status: purchaseOrders.status,
      expectedDate: purchaseOrders.expectedDate, vendorId: purchaseOrders.vendorId, vendorName: vendors.name,
    })
    .from(purchaseOrderLines)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, purchaseOrderLines.poId))
    .leftJoin(vendors, eq(vendors.id, purchaseOrders.vendorId))
    .where(and(
      inArray(purchaseOrders.status, [...INCOMING_PO_STATUSES]),
      sql`${purchaseOrderLines.qty} - ${purchaseOrderLines.receivedQty} > 0.0001`,
      itemIds ? inArray(purchaseOrderLines.itemId, itemIds) : undefined,
    ));
  const out = new Map<number, IncomingLine[]>();
  for (const r of rows) {
    const list = out.get(r.itemId) ?? [];
    list.push({
      poLineId: r.poLineId, poId: r.poId, poNumber: r.poNumber, vendorId: r.vendorId, vendorName: r.vendorName, status: r.status,
      qty: round2(Number(r.qty) - Number(r.receivedQty)), expectedDate: r.expectedDate, salesOrderLineId: r.salesOrderLineId,
    });
    out.set(r.itemId, list);
  }
  return out;
}

async function reservationsByItem(db: Executor, itemIds?: number[]): Promise<Map<number, Reservation[]>> {
  const rows = await db.select({ itemId: stockAllocations.itemId, orderId: stockAllocations.orderId, qty: stockAllocations.qty })
    .from(stockAllocations)
    .where(and(eq(stockAllocations.status, "reserved"), itemIds ? inArray(stockAllocations.itemId, itemIds) : undefined));
  const out = new Map<number, Reservation[]>();
  for (const r of rows) {
    const list = out.get(r.itemId) ?? [];
    list.push({ orderId: r.orderId, qty: Number(r.qty) });
    out.set(r.itemId, list);
  }
  return out;
}

/**
 * Allocation for every item with open order demand (or only `itemIds`, which then are always returned even without demand).
 * Sorted most urgent first (earliest due date of a line that goes short), then the biggest shortfall.
 */
export async function shortfalls(db: Executor, itemIds?: number[]): Promise<ItemShortfall[]> {
  if (itemIds && !itemIds.length) return [];
  const demand = await demandByItem(db, itemIds);
  const ids = itemIds ?? [...demand.keys()];
  if (!ids.length) return [];
  const [onHand, incoming, reservations, info] = await Promise.all([
    stockOnHand(db, ids), incomingByItem(db, ids), reservationsByItem(db, ids), itemInfo(db, ids),
  ]);
  const out: ItemShortfall[] = [];
  for (const id of ids) {
    const item = info.get(id);
    if (!item) continue;
    const inc = incoming.get(id) ?? [];
    const alloc = allocateItem({ onHand: onHand.get(id) ?? 0, reservations: reservations.get(id) ?? [], incoming: inc }, demand.get(id) ?? []);
    out.push({ item, alloc, incomingLines: inc });
  }
  // most urgent first: earliest due date of a line that goes short (no date last), then the biggest shortfall
  const dueOf = (s: ItemShortfall) => s.alloc.lines.filter((l) => l.short > 0).map((l) => l.expectedDate ?? "9999-12-31").sort()[0] ?? "9999-12-31";
  return out.sort((a, b) => (dueOf(a) < dueOf(b) ? -1 : dueOf(a) > dueOf(b) ? 1 : 0) || b.alloc.short - a.alloc.short || a.item.name.localeCompare(b.item.name));
}

/** Lines of quotes that may still turn into orders (sent / negotiation / won, no live order yet), per item. */
export async function softLinesByItem(db: Executor, itemIds?: number[], exceptQuotationId?: number): Promise<Map<number, SoftLine[]>> {
  if (itemIds && !itemIds.length) return new Map();
  const converted = db.select({ id: salesOrders.quotationId }).from(salesOrders)
    .where(and(isNotNull(salesOrders.quotationId), sql`${salesOrders.status} <> 'cancelled'`));
  const rows = await db
    .select({
      itemId: quotationLines.itemId, qty: sql<number>`sum(${quotationLines.qty})`.mapWith(Number),
      quotationId: quotations.id, quotationNumber: quotations.number, quoteDate: quotations.quoteDate, status: quotations.status, customerName: customers.name,
    })
    .from(quotationLines)
    .innerJoin(quotations, eq(quotations.id, quotationLines.quotationId))
    .leftJoin(customers, eq(customers.id, quotations.customerId))
    .where(and(
      inArray(quotations.status, [...SOFT_QUOTE_STATUSES]),
      isNotNull(quotationLines.itemId),
      sql`${quotationLines.qty} > 0`,
      sql`${quotations.id} not in (${converted})`,
      exceptQuotationId ? sql`${quotations.id} <> ${exceptQuotationId}` : undefined,
      itemIds ? inArray(quotationLines.itemId, itemIds) : undefined,
    ))
    .groupBy(quotationLines.itemId, quotations.id, quotations.number, quotations.quoteDate, quotations.status, customers.name);
  const out = new Map<number, SoftLine[]>();
  for (const r of rows) {
    const list = out.get(r.itemId!) ?? [];
    list.push({ quotationId: r.quotationId, quotationNumber: r.quotationNumber, quoteDate: r.quoteDate, status: r.status, customerName: r.customerName, need: round2(Number(r.qty)) });
    out.set(r.itemId!, list);
  }
  return out;
}

export type ComingUp = ItemShortfall & { soft: SoftResult };

/** Items in open quotes, with what is free after the open orders and the extra needed if the quotes are won. */
export async function comingUp(db: Executor, itemIds?: number[]): Promise<ComingUp[]> {
  const soft = await softLinesByItem(db, itemIds);
  const ids = [...soft.keys()];
  const sf = await shortfalls(db, ids);
  return sf.map((s) => ({ ...s, soft: softDemand(s.alloc.freeAfter, soft.get(s.item.id) ?? []) }))
    .sort((a, b) => b.soft.extraNeeded - a.soft.extraNeeded || b.soft.total - a.soft.total);
}

// ------------------------------------------------------------------ pop-ups on the order and quotation pages
export type OrderShortLine = { lineId: number; description: string; item: ItemInfo; alloc: ItemAllocation; line: ItemAllocation["lines"][number] };

/** Lines of one open order that will go short (empty for closed / cancelled / delivered orders). */
export async function orderShortfall(db: Executor, orderId: number): Promise<OrderShortLine[]> {
  const [o] = await db.select({ status: salesOrders.status }).from(salesOrders).where(eq(salesOrders.id, orderId));
  if (!o || !(OPEN_ORDER as readonly string[]).includes(o.status)) return [];
  const ls = await db.select({ id: salesOrderLines.id, itemId: salesOrderLines.itemId, description: salesOrderLines.description })
    .from(salesOrderLines).where(and(eq(salesOrderLines.orderId, orderId), isNotNull(salesOrderLines.itemId)))
    .orderBy(asc(salesOrderLines.sortOrder), asc(salesOrderLines.id));
  if (!ls.length) return [];
  const sf = await shortfalls(db, [...new Set(ls.map((l) => l.itemId!))]);
  const byItem = new Map(sf.map((s) => [s.item.id, s]));
  const out: OrderShortLine[] = [];
  for (const l of ls) {
    const s = byItem.get(l.itemId!);
    const line = s?.alloc.lines.find((x) => x.lineId === l.id);
    if (s && line && line.short > 0) out.push({ lineId: l.id, description: l.description, item: s.item, alloc: s.alloc, line });
  }
  return out;
}

export type QuoteShortLine = { item: ItemInfo; alloc: ItemAllocation; need: number; short: number; otherQuotes: number };

/** Items of a quotation that would be short if it is won (after every open order). Empty once it became an order or was lost. */
export async function quotationShortfall(db: Executor, quotationId: number): Promise<QuoteShortLine[]> {
  const [q] = await db.select({ status: quotations.status }).from(quotations).where(eq(quotations.id, quotationId));
  if (!q || q.status === "lost" || q.status === "expired") return [];
  const [conv] = await db.select({ id: salesOrders.id }).from(salesOrders)
    .where(and(eq(salesOrders.quotationId, quotationId), sql`${salesOrders.status} <> 'cancelled'`)).limit(1);
  if (conv) return [];
  const ls = await db.select({ itemId: quotationLines.itemId, qty: sql<number>`sum(${quotationLines.qty})`.mapWith(Number) })
    .from(quotationLines).where(and(eq(quotationLines.quotationId, quotationId), isNotNull(quotationLines.itemId), sql`${quotationLines.qty} > 0`))
    .groupBy(quotationLines.itemId);
  if (!ls.length) return [];
  const ids = ls.map((l) => l.itemId!);
  const [sf, others] = await Promise.all([shortfalls(db, ids), softLinesByItem(db, ids, quotationId)]);
  const byItem = new Map(sf.map((s) => [s.item.id, s]));
  const out: QuoteShortLine[] = [];
  for (const l of ls) {
    const s = byItem.get(l.itemId!);
    if (!s) continue;
    const need = round2(Number(l.qty));
    const short = round2(Math.max(0, need - Math.max(0, s.alloc.freeAfter)));
    if (short <= 0) continue;
    const otherQuotes = round2((others.get(l.itemId!) ?? []).reduce((a, x) => a + x.need, 0));
    out.push({ item: s.item, alloc: s.alloc, need, short, otherQuotes });
  }
  return out;
}

// ------------------------------------------------------------------ vendor advice
/**
 * Where a vendor option comes from: posted bills or POs (history), only a saved or uploaded rate (price_list), or only a
 * category the vendor supplies (category: no rate yet, always listed after the vendors above).
 */
export type VendorAdviceSource = "history" | "price_list" | "category";
export type VendorAdviceOption = VendorOption & {
  source: VendorAdviceSource;
  /** categories of this item the vendor supplies, e.g. ["Pipe GI", "Hydrant system"] (empty when none) */
  categories: string[];
};

export type VendorAdvice = {
  itemId: number;
  /** ranked vendors with rates and history first, then category-only vendors (by name) */
  options: VendorAdviceOption[];
  /** item-level price trend across all vendors (last buy vs earlier average, %) */
  trendPct: number | null;
  /** no purchase history: latest cost (rule 1) or list price to fall back on */
  noHistory: boolean;
  fallbackRate: number | null;
  fallbackSource: "purchase" | "list" | null;
};

/**
 * Rank vendors for each item from posted bills (last year), PO receipts and vendor_items; vendors that supply the item's
 * group, BOQ category or system (vendor_categories) and have no record for it are added after them, with no score.
 */
export async function vendorAdvice(db: Executor, itemIds: number[], opts: { showCost: boolean; today?: string }): Promise<Map<number, VendorAdvice>> {
  const out = new Map<number, VendorAdvice>();
  const ids = [...new Set(itemIds)];
  if (!ids.length) return out;
  const today = opts.today ?? todayIST();
  const since = addDays(today, -HISTORY_WINDOW_DAYS);

  const [buys, vis, poLines, info] = await Promise.all([
    db.select({ vendorId: purchaseInvoices.vendorId, itemId: purchaseInvoiceLines.itemId, rate: purchaseInvoiceLines.rate, qty: purchaseInvoiceLines.qty, date: purchaseInvoices.invoiceDate })
      .from(purchaseInvoiceLines).innerJoin(purchaseInvoices, eq(purchaseInvoices.id, purchaseInvoiceLines.invoiceId))
      .innerJoin(vendors, eq(vendors.id, purchaseInvoices.vendorId))
      .where(and(eq(purchaseInvoices.status, "posted"), eq(vendors.active, true), inArray(purchaseInvoiceLines.itemId, ids), gte(purchaseInvoices.invoiceDate, since))),
    db.select({ vendorId: vendorItems.vendorId, itemId: vendorItems.itemId, lastRate: vendorItems.lastRate, lastDate: vendorItems.lastDate, leadTimeDays: vendorItems.leadTimeDays, vendorName: vendors.name })
      .from(vendorItems).innerJoin(vendors, eq(vendors.id, vendorItems.vendorId))
      .where(and(inArray(vendorItems.itemId, ids), eq(vendors.active, true))),
    db.select({ poLineId: purchaseOrderLines.id, itemId: purchaseOrderLines.itemId, poId: purchaseOrders.id, vendorId: purchaseOrders.vendorId, poDate: purchaseOrders.poDate, expectedDate: purchaseOrders.expectedDate, status: purchaseOrders.status, vendorName: vendors.name })
      .from(purchaseOrderLines).innerJoin(purchaseOrders, eq(purchaseOrders.id, purchaseOrderLines.poId)).innerJoin(vendors, eq(vendors.id, purchaseOrders.vendorId))
      .where(and(inArray(purchaseOrderLines.itemId, ids), notInArray(purchaseOrders.status, ["draft", "cancelled"]), gte(purchaseOrders.poDate, since), eq(vendors.active, true))),
    itemInfo(db, ids),
  ]);
  const byCategory = await categoryVendorsForItems(db, ids);

  // first posted bill per (PO, item): by PO line link, else by the bill's PO header
  const poIds = [...new Set(poLines.map((p) => p.poId))];
  const poLineIds = poLines.map((p) => p.poLineId);
  const receipts = poIds.length ? await db
    .select({ poLineId: purchaseInvoiceLines.poLineId, poId: purchaseInvoices.purchaseOrderId, itemId: purchaseInvoiceLines.itemId, date: purchaseInvoices.invoiceDate })
    .from(purchaseInvoiceLines).innerJoin(purchaseInvoices, eq(purchaseInvoices.id, purchaseInvoiceLines.invoiceId))
    .where(and(eq(purchaseInvoices.status, "posted"), or(inArray(purchaseInvoiceLines.poLineId, poLineIds), inArray(purchaseInvoices.purchaseOrderId, poIds)))) : [];
  const poOfLine = new Map(poLines.map((p) => [p.poLineId, p.poId]));
  const firstReceipt = new Map<string, string>();
  for (const r of receipts) {
    const poId = (r.poLineId != null ? poOfLine.get(r.poLineId) : undefined) ?? r.poId;
    if (poId == null) continue;
    const k = `${poId}:${r.itemId}`;
    const cur = firstReceipt.get(k);
    if (!cur || r.date < cur) firstReceipt.set(k, r.date);
  }

  const vendorNames = new Map<number, string>();
  for (const v of vis) vendorNames.set(v.vendorId, v.vendorName);
  for (const p of poLines) vendorNames.set(p.vendorId, p.vendorName);
  const missing = [...new Set(buys.map((b) => b.vendorId))].filter((v) => !vendorNames.has(v));
  if (missing.length) {
    for (const v of await db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(inArray(vendors.id, missing))) vendorNames.set(v.id, v.name);
  }

  for (const itemId of ids) {
    const purchases: PurchasePoint[] = buys.filter((b) => b.itemId === itemId).map((b) => ({ vendorId: b.vendorId, date: b.date, rate: Number(b.rate), qty: Number(b.qty) }));
    const seenPo = new Set<number>();
    const rec: PoReceipt[] = [];
    for (const p of poLines) {
      if (p.itemId !== itemId || seenPo.has(p.poId)) continue;
      seenPo.add(p.poId);
      rec.push({
        vendorId: p.vendorId, poId: p.poId, poDate: p.poDate, expectedDate: p.expectedDate,
        firstReceiptDate: firstReceipt.get(`${p.poId}:${itemId}`) ?? null, open: p.status === "sent" || p.status === "partial",
      });
    }
    const vIds = new Set<number>([...purchases.map((p) => p.vendorId), ...vis.filter((v) => v.itemId === itemId).map((v) => v.vendorId), ...rec.map((r) => r.vendorId)]);
    const inputs: VendorInput[] = [...vIds].map((vendorId) => {
      const vi = vis.find((v) => v.itemId === itemId && v.vendorId === vendorId);
      return { vendorId, vendorName: vendorNames.get(vendorId) ?? `Vendor ${vendorId}`, lastRate: vi?.lastRate ?? null, lastDate: vi?.lastDate ?? null, leadTimeDays: vi?.leadTimeDays ?? null };
    });
    const stats = vendorStats(inputs, purchases, rec, today);
    const cats = byCategory.get(itemId) ?? [];
    const catLabels = new Map(cats.map((c) => [c.vendorId, c.labels]));
    const withHistory = new Set<number>([...purchases.map((p) => p.vendorId), ...rec.map((r) => r.vendorId)]);
    const ranked: VendorAdviceOption[] = rankVendors(stats, { showCost: opts.showCost }).map((o) => ({
      ...o, source: withHistory.has(o.vendorId) ? "history" : "price_list", categories: catLabels.get(o.vendorId) ?? [],
    }));
    const options = ranked.concat(cats.filter((c) => !vIds.has(c.vendorId)).map((c, i) => categoryOption(c.vendorId, c.vendorName, c.labels, ranked.length + i + 1)));
    const it = info.get(itemId);
    const noHistory = purchases.length === 0;
    const sorted = purchases.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const last = sorted[sorted.length - 1];
    const earlier = sorted.slice(0, -1).filter((p) => p.date >= addDays(today, -180));
    const earlierAvg = earlier.length ? earlier.reduce((s, p) => s + p.rate, 0) / earlier.length : null;
    out.set(itemId, {
      itemId, options,
      trendPct: last && earlierAvg ? round2(((last.rate - earlierAvg) / earlierAvg) * 100) : null,
      noHistory,
      fallbackRate: it?.lastPurchaseRate ?? it?.listPrice ?? null,
      fallbackSource: it?.lastPurchaseRate != null ? "purchase" : it?.listPrice != null ? "list" : null,
    });
  }
  return out;
}

/** A vendor known only from a category it supplies: no rate, no score, listed after the vendors with a record. */
function categoryOption(vendorId: number, vendorName: string, labels: string[], rank: number): VendorAdviceOption {
  return {
    vendorId, vendorName, lastRate: null, lastDate: null, avgRate: null, refRate: null, trendPct: null, purchases: 0,
    leadDays: null, leadFromHistory: false, onTime: 0, rated: 0, daysSinceLast: null,
    parts: { price: 0, reliability: 0, trust: 0, recency: 0 }, score: 0, rank, cheapest: false,
    reason: `Supplies ${labels.join(", ")} (category). No rate on record yet; ask for a quote.`,
    source: "category", categories: labels,
  };
}

// ------------------------------------------------------------------ consumption and the 3 month plan
/** Qty used per item since `since`: deliveries to customers + net issues to projects (issues − project returns). */
export async function consumptionByItem(db: Executor, since: string, itemIds?: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (itemIds && !itemIds.length) return out;
  const [del, mov] = await Promise.all([
    db.select({ itemId: salesOrderLines.itemId, q: sql<number>`coalesce(sum(${deliveryLines.qty}),0)`.mapWith(Number) })
      .from(deliveryLines).innerJoin(deliveries, eq(deliveries.id, deliveryLines.deliveryId))
      .innerJoin(salesOrderLines, eq(salesOrderLines.id, deliveryLines.orderLineId))
      .where(and(gte(deliveries.date, since), isNotNull(salesOrderLines.itemId), itemIds ? inArray(salesOrderLines.itemId, itemIds) : undefined))
      .groupBy(salesOrderLines.itemId),
    db.select({ itemId: stockMovements.itemId, q: sql<number>`coalesce(sum(-${stockMovements.qty}),0)`.mapWith(Number) })
      .from(stockMovements)
      .where(and(inArray(stockMovements.type, ["issue_project", "return"]), gte(stockMovements.date, since), itemIds ? inArray(stockMovements.itemId, itemIds) : undefined))
      .groupBy(stockMovements.itemId),
  ]);
  for (const r of [...del, ...mov]) if (r.itemId != null) out.set(r.itemId, round2((out.get(r.itemId) ?? 0) + Number(r.q)));
  for (const [k, v] of out) if (v <= 0) out.delete(k);
  return out;
}

export type ItemPlan = { item: ItemInfo; used: number; onHand: number; incoming: number; openDemand: number; plan: StockPlan };

/** "Consider keeping" quantities for items used in the last 6 months. Only items with a suggestion > 0. */
export async function stockPlans(db: Executor, opts: { today?: string; itemIds?: number[] } = {}): Promise<ItemPlan[]> {
  const today = opts.today ?? todayIST();
  const used = await consumptionByItem(db, addMonths(today, -PLAN_HISTORY_MONTHS), opts.itemIds);
  const ids = [...used.keys()];
  if (!ids.length) return [];
  const sf = await shortfalls(db, ids);
  const out: ItemPlan[] = [];
  for (const s of sf) {
    const u = used.get(s.item.id) ?? 0;
    const plan = stockPlan({ used: u, onHand: s.alloc.onHand - s.alloc.blocked, incoming: s.alloc.incoming, openDemand: s.alloc.demand });
    if (plan.suggest > 0) out.push({ item: s.item, used: u, onHand: s.alloc.onHand, incoming: s.alloc.incoming, openDemand: s.alloc.demand, plan });
  }
  return out.sort((a, b) => b.plan.monthly - a.plan.monthly || a.item.name.localeCompare(b.item.name));
}

// ------------------------------------------------------------------ item detail
export type PricePoint = { id: number; date: string; rate: number; qty: number | null; vendorId: number | null; vendorName: string | null };

/** Purchase price history of an item (last 12 months, oldest first). */
export async function purchasePrices(db: Executor, itemId: number, today = todayIST()): Promise<PricePoint[]> {
  const rows = await db.select({ id: priceHistory.id, date: priceHistory.date, rate: priceHistory.rate, qty: priceHistory.qty, vendorId: priceHistory.vendorId, vendorName: vendors.name })
    .from(priceHistory).leftJoin(vendors, eq(vendors.id, priceHistory.vendorId))
    .where(and(eq(priceHistory.itemId, itemId), eq(priceHistory.kind, "purchase"), gte(priceHistory.date, addMonths(today, -12))))
    .orderBy(asc(priceHistory.date), asc(priceHistory.id));
  return rows.map((r) => ({ ...r, rate: Number(r.rate), qty: r.qty == null ? null : Number(r.qty) }));
}

/** Monthly average buying rate for the chart: last 12 months, months without a purchase are left out. */
export function monthlyAverages(points: readonly PricePoint[]): { month: string; avg: number; buys: number }[] {
  const by = new Map<string, number[]>();
  for (const p of points) {
    const m = p.date.slice(0, 7);
    by.set(m, [...(by.get(m) ?? []), p.rate]);
  }
  return [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([month, rs]) => ({ month, avg: round2(rs.reduce((s, r) => s + r, 0) / rs.length), buys: rs.length }));
}
