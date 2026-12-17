/**
 * Purchase advisor: pure maths (no database, no "server-only"), so it can be unit tested.
 * Maintainer: Sirah Digital.
 *
 * 1. Stock shortfall across orders (client review 30 Nov 2026, topic 3)
 *    Hard demand = open sales order lines (order open / partial, line not cancelled or delivered) qty − deliveredQty.
 *    Goods delivered and then returned (rule 13) do not create new demand here: the return is a credit note matter.
 *    Supply = on-hand stock + vendor PO qty not yet received (draft, sent and partly received POs).
 *    Supply is given to orders oldest first (order date, then id), so we can say WHICH order goes short.
 *    Earmarks win first: stock reserved for an order (stock_allocations) and PO lines bought for an SO line.
 *    Stock reserved for something that is not an open order (a project, a closed order) is not available.
 *    Soft demand = lines of quotes that are sent / in negotiation / won but not yet converted. It is never part of
 *    the hard shortfall; it is shown as "if these quotes are won you will also need N".
 *
 * 2. Vendor ranking per item (topic 7): score 0 to 100 from price, reliability, trust and recency (see SCORE_WEIGHTS)
 *    with a plain-English reason. Suggestions only: a person always raises the PO.
 *
 * 3. Stock for the next 3 months: average monthly use over the last 6 months × 3, less what is free after open orders.
 *    Shown as "Consider keeping", never as a reorder level.
 */
import { daysBetween, fmtDate, money0, qty, round2 } from "./format";

const EPS = 1e-6;
const pos = (n: number) => (n > EPS ? n : 0);

// ================================================================== 1. shortfall allocation
export type DemandLine = {
  lineId: number;
  orderId: number;
  orderNumber: string;
  /** YYYY-MM-DD */
  orderDate: string;
  customerName?: string | null;
  /** line expected date, else the order's expected delivery */
  expectedDate?: string | null;
  /** qty still to deliver (qty − deliveredQty), > 0 */
  need: number;
};
export type IncomingLine = {
  poLineId: number;
  poId: number;
  poNumber: string;
  vendorId?: number | null;
  vendorName?: string | null;
  /** qty − receivedQty, > 0 */
  qty: number;
  expectedDate?: string | null;
  status?: string;
  /** customer order line this PO line was bought for, if any */
  salesOrderLineId?: number | null;
};
export type Reservation = { orderId: number | null; qty: number };
export type ItemSupply = { onHand: number; reservations?: Reservation[]; incoming?: IncomingLine[] };

export type AllocatedLine = DemandLine & { fromStock: number; fromIncoming: number; short: number };
export type ItemAllocation = {
  onHand: number;
  /** stock reserved for something other than an open order line in this list */
  blocked: number;
  incoming: number;
  demand: number;
  /** oldest order first */
  lines: AllocatedLine[];
  short: number;
  /** stock + incoming still free after every open order is served (≥ 0) */
  freeAfter: number;
};

/** Oldest order first: order date, then order id, then line id. */
export function compareDemand(a: Pick<DemandLine, "orderDate" | "orderId" | "lineId">, b: Pick<DemandLine, "orderDate" | "orderId" | "lineId">): number {
  return a.orderDate < b.orderDate ? -1 : a.orderDate > b.orderDate ? 1 : a.orderId - b.orderId || a.lineId - b.lineId;
}

/** Give one item's stock and incoming POs to its open order lines (see file header). */
export function allocateItem(supply: ItemSupply, demands: readonly DemandLine[]): ItemAllocation {
  const onHand = Number(supply.onHand) || 0;
  const reservations = supply.reservations ?? [];
  const incoming = (supply.incoming ?? []).filter((i) => Number(i.qty) > EPS);
  const lines: AllocatedLine[] = demands
    .filter((d) => Number(d.need) > EPS)
    .map((d) => ({ ...d, need: Number(d.need), fromStock: 0, fromIncoming: 0, short: 0 }))
    .sort(compareDemand);
  const demandOrders = new Set(lines.map((l) => l.orderId));
  const demandLineIds = new Set(lines.map((l) => l.lineId));

  // reservations for open orders in this list are earmarks; the rest block stock
  const earmarkByOrder = new Map<number, number>();
  let blocked = 0;
  for (const r of reservations) {
    const q = Number(r.qty) || 0;
    if (q <= EPS) continue;
    if (r.orderId != null && demandOrders.has(r.orderId)) earmarkByOrder.set(r.orderId, (earmarkByOrder.get(r.orderId) ?? 0) + q);
    else blocked += q;
  }
  const earmarked = [...earmarkByOrder.values()].reduce((s, q) => s + q, 0);
  // stock that is neither blocked nor earmarked (never negative)
  let freeStock = pos(onHand - blocked - earmarked);
  // an earmark cannot be bigger than what is physically on hand
  let earmarkCap = pos(onHand - blocked);
  for (const [o, q] of earmarkByOrder) {
    const c = Math.min(q, earmarkCap);
    earmarkByOrder.set(o, c);
    earmarkCap -= c;
  }

  const incomingByLine = new Map<number, number>();
  let freeIncoming = 0;
  for (const i of incoming) {
    const q = Number(i.qty);
    if (i.salesOrderLineId != null && demandLineIds.has(i.salesOrderLineId)) incomingByLine.set(i.salesOrderLineId, (incomingByLine.get(i.salesOrderLineId) ?? 0) + q);
    else freeIncoming += q;
  }

  // pass 1: earmarks
  for (const l of lines) {
    const left = () => l.need - l.fromStock - l.fromIncoming;
    const em = earmarkByOrder.get(l.orderId) ?? 0;
    const s = Math.min(em, left());
    if (s > EPS) { l.fromStock += s; earmarkByOrder.set(l.orderId, em - s); }
    const inc = incomingByLine.get(l.lineId) ?? 0;
    const t = Math.min(inc, left());
    if (t > EPS) { l.fromIncoming += t; incomingByLine.set(l.lineId, inc - t); }
  }
  // unused earmarks go back to the free pools
  for (const q of earmarkByOrder.values()) freeStock += pos(q);
  for (const q of incomingByLine.values()) freeIncoming += pos(q);

  // pass 2: oldest first, stock before incoming
  for (const l of lines) {
    let left = l.need - l.fromStock - l.fromIncoming;
    const s = Math.min(freeStock, pos(left));
    l.fromStock += s; freeStock -= s; left -= s;
    const t = Math.min(freeIncoming, pos(left));
    l.fromIncoming += t; freeIncoming -= t; left -= t;
    l.short = round2(pos(left));
    l.fromStock = round2(l.fromStock);
    l.fromIncoming = round2(l.fromIncoming);
  }
  const demand = round2(lines.reduce((s, l) => s + l.need, 0));
  return {
    onHand: round2(onHand), blocked: round2(blocked), incoming: round2(incoming.reduce((s, i) => s + Number(i.qty), 0)), demand, lines,
    short: round2(lines.reduce((s, l) => s + l.short, 0)), freeAfter: round2(pos(freeStock) + pos(freeIncoming)),
  };
}

// ------------------------------------------------------------------ soft demand (quotes)
export type SoftLine = {
  quotationId: number;
  quotationNumber: string;
  quoteDate: string;
  status: string;
  customerName?: string | null;
  need: number;
};
export type SoftResult = { total: number; extraNeeded: number; quotes: SoftLine[] };

/** "If these quotes are won you will also need N": soft demand beyond what is free after the open orders. */
export function softDemand(freeAfter: number, soft: readonly SoftLine[]): SoftResult {
  const quotes = soft.filter((s) => Number(s.need) > EPS)
    .slice().sort((a, b) => (a.quoteDate < b.quoteDate ? -1 : a.quoteDate > b.quoteDate ? 1 : a.quotationId - b.quotationId));
  const total = round2(quotes.reduce((s, q) => s + Number(q.need), 0));
  return { total, extraNeeded: round2(pos(total - pos(freeAfter))), quotes };
}

// ------------------------------------------------------------------ wording
const joinList = (xs: string[], max = 3) => {
  if (xs.length <= 1) return xs[0] ?? "";
  if (xs.length > max) return `${xs.slice(0, max).join(", ")} and ${xs.length - max} more`;
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
};

/** What earlier orders took before `line` (same item): total and their numbers. */
export function promisedBefore(a: ItemAllocation, line: Pick<DemandLine, "orderId" | "orderDate" | "lineId">) {
  const before = a.lines.filter((l) => l.orderId !== line.orderId && compareDemand(l, line) < 0 && l.fromStock + l.fromIncoming > EPS);
  const orders = [...new Set(before.map((l) => l.orderNumber))];
  return { qty: round2(before.reduce((s, l) => s + l.fromStock + l.fromIncoming, 0)), orders };
}

/**
 * One line of the order pop-up, e.g.
 * "NRV 150NB: 3 in stock, 2 already blocked for SO-0012 and SO-0013. This order needs 2, short by 1."
 * When the same item sits in several BOQ sections of one order, the earlier sections are named too:
 * "Fire extinguisher: 8 in stock, 8 already blocked for earlier lines of this order. This line needs 4, short by 4."
 */
export function describeOrderLine(itemName: string, a: ItemAllocation, line: AllocatedLine, uom = ""): string {
  const u = uom ? ` ${uom}` : "";
  const parts = [`${qty(a.onHand)} in stock`];
  if (a.incoming > EPS) parts.push(`${qty(a.incoming)} on order from vendors`);
  const p = promisedBefore(a, line);
  if (p.qty > EPS) parts.push(`${qty(p.qty)} already blocked for ${joinList(p.orders)}`);
  // earlier lines of the same order (the same item in several BOQ sections) took stock first
  const same = round2(a.lines.filter((l) => l.orderId === line.orderId && l.lineId !== line.lineId && compareDemand(l, line) < 0)
    .reduce((s, l) => s + l.fromStock + l.fromIncoming, 0));
  if (same > EPS) parts.push(`${qty(same)} already blocked for earlier lines of this order`);
  const tail = line.short > EPS ? `short by ${qty(line.short)}${u}` : "covered";
  return `${itemName}: ${parts.join(", ")}. ${same > EPS ? "This line" : "This order"} needs ${qty(line.need)}${u}, ${tail}.`;
}

/** One line of the quotation pop-up. `free` = stock + incoming left after every open order. */
export function describeQuoteLine(itemName: string, a: ItemAllocation, need: number, otherQuotes: number, uom = ""): string {
  const u = uom ? ` ${uom}` : "";
  const free = pos(a.freeAfter);
  const short = round2(pos(need - free));
  const parts = [`${qty(a.onHand)} in stock`];
  if (a.incoming > EPS) parts.push(`${qty(a.incoming)} on order from vendors`);
  if (a.demand > EPS) parts.push(`${qty(a.demand)} needed by open orders`);
  const others = otherQuotes > EPS ? ` Other open quotes also need ${qty(otherQuotes)}.` : "";
  return `${itemName}: ${parts.join(", ")}. This quote needs ${qty(need)}${u}, ${short > EPS ? `short by ${qty(short)}${u} if won` : "covered"}.${others}`;
}

// ================================================================== 2. vendor ranking
/**
 * Score weights (must add up to 1). Cheapest matters most, then whether the vendor delivers on time,
 * then how often we buy from them (trust), then how recently. Change here; no settings screen.
 */
export const SCORE_WEIGHTS = { price: 0.4, reliability: 0.3, trust: 0.2, recency: 0.1 } as const;
/** Window for "average rate" and "cheapest in the last 6 months". */
export const PRICE_WINDOW_DAYS = 180;
/** Window for counting purchases (trust) and earlier rates (trend). */
export const HISTORY_WINDOW_DAYS = 365;
/** Bought within this many days counts as fully recent; it fades to 0 at HISTORY_WINDOW_DAYS. */
export const RECENT_DAYS = 30;
/** A price change smaller than this (%) is not worth mentioning. */
export const TREND_MENTION_PCT = 3;

/** One posted purchase invoice line. */
export type PurchasePoint = { vendorId: number; date: string; rate: number; qty?: number };
/** One PO (per item) with its first receipt (first posted bill against it), for lead time and on-time rate. */
export type PoReceipt = { vendorId: number; poId: number; poDate: string; expectedDate: string | null; firstReceiptDate: string | null; open: boolean };
export type VendorInput = { vendorId: number; vendorName: string; lastRate?: number | null; lastDate?: string | null; leadTimeDays?: number | null };

export type VendorStats = {
  vendorId: number;
  vendorName: string;
  lastRate: number | null;
  lastDate: string | null;
  /** simple average of rates in the last PRICE_WINDOW_DAYS */
  avgRate: number | null;
  /** rate used for the price comparison: avgRate, else lastRate */
  refRate: number | null;
  /** last rate vs the average of this vendor's earlier rates (HISTORY_WINDOW_DAYS), % */
  trendPct: number | null;
  /** purchases in HISTORY_WINDOW_DAYS */
  purchases: number;
  /** average days from PO to first receipt, else vendor_items.leadTimeDays */
  leadDays: number | null;
  leadFromHistory: boolean;
  onTime: number;
  /** deliveries we can judge: received with an expected date, or still open past the expected date */
  rated: number;
  daysSinceLast: number | null;
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** % change of the latest point vs the average of the earlier points (null when there is nothing earlier). */
export function trendPct(points: readonly { date: string; rate: number }[]): number | null {
  if (points.length < 2) return null;
  const sorted = points.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const last = sorted[sorted.length - 1];
  const earlier = avg(sorted.slice(0, -1).map((p) => Number(p.rate)));
  if (!earlier || earlier <= 0) return null;
  return round2(((Number(last.rate) - earlier) / earlier) * 100);
}

/** Per-vendor statistics for one item. */
export function vendorStats(vendors: readonly VendorInput[], purchases: readonly PurchasePoint[], receipts: readonly PoReceipt[], today: string): VendorStats[] {
  const ids = new Set<number>(vendors.map((v) => v.vendorId));
  for (const p of purchases) ids.add(p.vendorId);
  const nameOf = new Map(vendors.map((v) => [v.vendorId, v]));
  const out: VendorStats[] = [];
  for (const vendorId of ids) {
    const vi = nameOf.get(vendorId);
    const ps = purchases.filter((p) => p.vendorId === vendorId && Number(p.rate) > 0)
      .slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const lastP = ps[ps.length - 1];
    let lastRate = lastP ? Number(lastP.rate) : null, lastDate = lastP ? lastP.date : null;
    if (vi?.lastDate && vi.lastRate != null && (!lastDate || vi.lastDate > lastDate)) { lastRate = Number(vi.lastRate); lastDate = vi.lastDate; }
    const inWindow = ps.filter((p) => daysBetween(p.date, today) <= PRICE_WINDOW_DAYS);
    const avgRate = inWindow.length ? round2(avg(inWindow.map((p) => Number(p.rate)))!) : null;
    const inYear = ps.filter((p) => daysBetween(p.date, today) <= HISTORY_WINDOW_DAYS);
    const rs = receipts.filter((r) => r.vendorId === vendorId);
    let onTime = 0, rated = 0;
    const leads: number[] = [];
    for (const r of rs) {
      if (r.firstReceiptDate) {
        leads.push(Math.max(0, daysBetween(r.poDate, r.firstReceiptDate)));
        if (r.expectedDate) { rated++; if (r.firstReceiptDate <= r.expectedDate) onTime++; }
      } else if (r.open && r.expectedDate && r.expectedDate < today) {
        rated++; // still not here and already late
      }
    }
    const leadAvg = avg(leads);
    out.push({
      vendorId, vendorName: vi?.vendorName ?? `Vendor ${vendorId}`,
      lastRate: lastRate != null ? round2(lastRate) : null, lastDate,
      avgRate, refRate: avgRate ?? (lastRate != null ? round2(lastRate) : null),
      trendPct: trendPct(inYear), purchases: inYear.length,
      leadDays: leadAvg != null ? Math.round(leadAvg) : vi?.leadTimeDays ?? null, leadFromHistory: leadAvg != null,
      onTime, rated, daysSinceLast: lastDate ? Math.max(0, daysBetween(lastDate, today)) : null,
    });
  }
  return out;
}

export type ScoreParts = { price: number; reliability: number; trust: number; recency: number };
export type VendorOption = VendorStats & { score: number; parts: ScoreParts; rank: number; cheapest: boolean; reason: string };

/** 0..1 parts of the score (see SCORE_WEIGHTS). */
export function scoreParts(v: VendorStats, all: readonly VendorStats[]): ScoreParts {
  const rates = all.map((x) => x.refRate).filter((r): r is number => r != null && r > 0);
  const min = rates.length ? Math.min(...rates) : null;
  const price = v.refRate != null && v.refRate > 0 && min != null ? min / v.refRate : 0;
  // Laplace smoothing: no record = 0.5, one on-time delivery = 0.67, 5 of 6 = 0.75
  const reliability = (v.onTime + 1) / (v.rated + 2);
  const maxBuys = Math.max(0, ...all.map((x) => x.purchases));
  const trust = maxBuys > 0 ? v.purchases / maxBuys : 0;
  const d = v.daysSinceLast;
  const recency = d == null ? 0 : d <= RECENT_DAYS ? 1 : Math.max(0, 1 - (d - RECENT_DAYS) / (HISTORY_WINDOW_DAYS - RECENT_DAYS));
  return { price, reliability, trust, recency };
}

export function scoreOf(p: ScoreParts): number {
  const w = SCORE_WEIGHTS;
  return Math.round(100 * (w.price * p.price + w.reliability * p.reliability + w.trust * p.trust + w.recency * p.recency));
}

/** Plain-English reason for one vendor, e.g. "Cheapest in the last 6 months (₹1,240, 3% below the next), delivered on time 5 of 6 times. Last bought 12 Nov 2026." */
export function vendorReason(v: VendorStats, all: readonly VendorStats[], opts: { showCost: boolean }): string {
  const bits: string[] = [];
  const priced = all.filter((x) => x.refRate != null && x.refRate > 0).sort((a, b) => a.refRate! - b.refRate!);
  const window = v.avgRate != null ? "in the last 6 months" : "by last price";
  if (v.refRate != null && v.refRate > 0 && priced.length) {
    const cheapest = priced[0];
    if (cheapest.vendorId === v.vendorId || cheapest.refRate === v.refRate) {
      const next = priced.find((x) => x.vendorId !== v.vendorId && x.refRate! > v.refRate!);
      const only = `Only vendor with a price ${v.avgRate != null ? "in the last 6 months" : "on record"}`;
      if (priced.length === 1) bits.push(opts.showCost ? `${only} (${money0(v.refRate)})` : only);
      else if (opts.showCost && next) bits.push(`Cheapest ${window} (${money0(v.refRate)}, ${Math.round(((next.refRate! - v.refRate) / next.refRate!) * 100)}% below the next)`);
      else bits.push(opts.showCost ? `Cheapest ${window} (${money0(v.refRate)})` : `Cheapest ${window}`);
    } else {
      const above = Math.round(((v.refRate - cheapest.refRate!) / cheapest.refRate!) * 100);
      bits.push(opts.showCost ? `${money0(v.refRate)}, ${above}% above the cheapest` : `${above}% dearer than the cheapest`);
    }
  } else {
    bits.push("No price on record");
  }
  if (v.rated > 0) bits.push(`delivered on time ${v.onTime} of ${v.rated} time${v.rated === 1 ? "" : "s"}`);
  else bits.push("no delivery dates on record yet");
  if (v.leadDays != null) bits.push(v.leadFromHistory ? `usually delivers in ${v.leadDays} day${v.leadDays === 1 ? "" : "s"}` : `quotes ${v.leadDays} day${v.leadDays === 1 ? "" : "s"} lead time`);
  if (v.purchases > 1) bits.push(`bought ${v.purchases} times this year`);
  if (opts.showCost && v.trendPct != null && Math.abs(v.trendPct) >= TREND_MENTION_PCT) bits.push(`price ${v.trendPct > 0 ? "up" : "down"} ${Math.round(Math.abs(v.trendPct))}% on earlier buys`);
  const first = bits[0].charAt(0).toUpperCase() + bits[0].slice(1);
  const sentence = [first, ...bits.slice(1)].join(", ") + ".";
  return v.lastDate ? `${sentence} Last bought ${fmtDate(v.lastDate)}.` : sentence;
}

/** Rank vendors for one item, best first, each with a score and a reason. */
export function rankVendors(stats: readonly VendorStats[], opts: { showCost: boolean }): VendorOption[] {
  const rates = stats.map((x) => x.refRate).filter((r): r is number => r != null && r > 0);
  const min = rates.length ? Math.min(...rates) : null;
  return stats
    .map((v) => {
      const parts = scoreParts(v, stats);
      return { ...v, parts, score: scoreOf(parts), rank: 0, cheapest: min != null && v.refRate === min, reason: vendorReason(v, stats, opts) };
    })
    .sort((a, b) => b.score - a.score || (a.refRate ?? Infinity) - (b.refRate ?? Infinity) || a.vendorName.localeCompare(b.vendorName))
    .map((v, i) => ({ ...v, rank: i + 1 }));
}

// ================================================================== 3. stock for the next months
export const PLAN_HISTORY_MONTHS = 6;
export const PLAN_HORIZON_MONTHS = 3;

export type StockPlan = { monthly: number; needHorizon: number; free: number; suggest: number };

/**
 * "Consider keeping" quantity: average monthly use × horizon, less what is free after open orders
 * (on hand + incoming − open order need, never below 0; a current shortfall is shown on its own).
 */
export function stockPlan(input: { used: number; onHand: number; incoming: number; openDemand: number; months?: number; horizon?: number }): StockPlan {
  const months = input.months ?? PLAN_HISTORY_MONTHS, horizon = input.horizon ?? PLAN_HORIZON_MONTHS;
  const monthly = months > 0 ? round2(pos(Number(input.used)) / months) : 0;
  const needHorizon = round2(monthly * horizon);
  const free = round2(pos(Number(input.onHand) + Number(input.incoming) - Number(input.openDemand)));
  const suggest = Math.max(0, Math.ceil(needHorizon - free - EPS));
  return { monthly, needHorizon, free, suggest };
}

/** "/purchase-orders/new?vendor=3&lines=12:4,15:2&so=7" (lines with qty > 0 only; `so` links the PO to that customer order). */
export function poPrefillHref(vendorId: number | null | undefined, lines: readonly { itemId: number; qty: number }[], salesOrderId?: number | null): string {
  const p = new URLSearchParams();
  if (vendorId) p.set("vendor", String(vendorId));
  if (salesOrderId) p.set("so", String(salesOrderId));
  const ls = lines.filter((l) => l.qty > EPS).map((l) => `${l.itemId}:${round2(l.qty)}`);
  if (ls.length) p.set("lines", ls.join(","));
  const s = p.toString();
  return `/purchase-orders/new${s ? `?${s.replace(/%3A/g, ":").replace(/%2C/g, ",")}` : ""}`;
}

/** Parse "12:4,15:2" from poPrefillHref back into lines (bad parts are skipped, max 50 lines). */
export function parsePrefillLines(raw: string | null | undefined): { itemId: number; qty: number }[] {
  if (!raw) return [];
  const out: { itemId: number; qty: number }[] = [];
  for (const part of raw.split(",").slice(0, 50)) {
    const [a, b] = part.split(":");
    const itemId = Number(a), q = Number(b);
    if (Number.isInteger(itemId) && itemId > 0 && Number.isFinite(q) && q > 0) out.push({ itemId, qty: round2(q) });
  }
  return out;
}
