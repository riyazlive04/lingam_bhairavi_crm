/**
 * v10 (client meeting 31 Dec 2026): "I want all these to be ordered in one order."
 * Short now rows the user ticked + the vendor chosen per row → one PO prefill link per vendor.
 * Pure (no React, no DB) so it runs on the server, in the browser and in tests. Maintainer: Sirah Digital.
 */
import { poPrefillHref } from "@/lib/advisor-core";
import { round2 } from "@/lib/format";
import type { ItemShortfall, VendorAdvice } from "@/lib/advisor";

/** The PO form reads at most this many lines from one link (parsePrefillLines). */
export const MAX_PO_LINES = 50;

/** One vendor that can supply the row's item. `rate` is null when costs are hidden or the vendor has no rate yet. */
export type MultiPoOption = { vendorId: number; vendorName: string; rate: number | null };
export type MultiPoOrder = { id: number; number: string; customerName: string | null };
/** A Short now row as the browser sees it (plain, serialisable; no rates when costs are hidden). */
export type MultiPoRow = {
  itemId: number; name: string; code: string; uom: string;
  /** qty to buy = short qty */
  qty: number;
  /** customer orders this item is short for (oldest first) */
  orders: MultiPoOrder[];
  /** best vendor first; empty = no vendor yet */
  options: MultiPoOption[];
};
/** Chosen vendor per item: a vendor id, null = "choose on the PO form", missing = the suggested (first) vendor. */
export type VendorChoice = Readonly<Record<number, number | null | undefined>>;

export type PoGroup = {
  key: string;
  vendorId: number | null;
  vendorName: string | null;
  lines: { itemId: number; qty: number; name: string }[];
  /** linked customer order: set only when every line in this PO is short for that one order */
  salesOrderId: number | null;
  /** qty × rate when every line has a rate (costs shown), else null */
  total: number | null;
  href: string;
  /** set when one vendor has more than MAX_PO_LINES lines and the PO is split */
  part: { n: number; of: number } | null;
};

/** Build the browser rows from the page data. Rates are dropped when `showCost` is false so they never reach the browser. */
export function toMultiPoRows(short: readonly ItemShortfall[], advice: ReadonlyMap<number, VendorAdvice>, showCost: boolean): MultiPoRow[] {
  return short.filter((s) => s.alloc.short > 0).map((s) => {
    const orders = new Map<number, MultiPoOrder>();
    for (const l of s.alloc.lines) if (l.short > 0 && !orders.has(l.orderId)) orders.set(l.orderId, { id: l.orderId, number: l.orderNumber, customerName: l.customerName ?? null });
    const seen = new Set<number>();
    const options: MultiPoOption[] = [];
    for (const o of advice.get(s.item.id)?.options ?? []) {
      if (seen.has(o.vendorId)) continue;
      seen.add(o.vendorId);
      options.push({ vendorId: o.vendorId, vendorName: o.vendorName, rate: showCost ? (o.lastRate ?? o.refRate ?? null) : null });
    }
    return { itemId: s.item.id, name: s.item.name, code: s.item.code, uom: s.item.uom, qty: round2(s.alloc.short), orders: [...orders.values()], options };
  });
}

/** The vendor a row will be bought from: the chosen one if it is still an option, null if "choose on the PO", else the first option. */
export function chosenVendor(row: MultiPoRow, choice: VendorChoice): MultiPoOption | null {
  const c = choice[row.itemId];
  if (c === null) return null;
  if (c !== undefined) {
    const hit = row.options.find((o) => o.vendorId === c);
    if (hit) return hit;
  }
  return row.options[0] ?? null;
}

/**
 * Group the ticked rows by chosen vendor: one PO link per vendor with all its lines (qty = short qty).
 * Vendors keep the order of their first ticked row; "No vendor yet" comes last.
 * A PO is linked to a customer order only when all of its lines are short for that same single order.
 */
export function groupForPos(rows: readonly MultiPoRow[], selected: Iterable<number>, choice: VendorChoice = {}): PoGroup[] {
  const pick = new Set(selected);
  const buckets = new Map<string, { vendor: MultiPoOption | null; rows: MultiPoRow[] }>();
  for (const r of rows) {
    if (!pick.has(r.itemId) || !(r.qty > 0)) continue;
    const v = chosenVendor(r, choice);
    const key = v ? `v${v.vendorId}` : "none";
    const b = buckets.get(key) ?? { vendor: v, rows: [] };
    b.rows.push(r);
    buckets.set(key, b);
  }
  const ordered = [...buckets.entries()].sort(([a], [b]) => Number(a === "none") - Number(b === "none"));
  const out: PoGroup[] = [];
  for (const [key, b] of ordered) {
    const chunks: MultiPoRow[][] = [];
    for (let i = 0; i < b.rows.length; i += MAX_PO_LINES) chunks.push(b.rows.slice(i, i + MAX_PO_LINES));
    chunks.forEach((chunk, i) => {
      const orderIds = new Set(chunk.flatMap((r) => r.orders.map((o) => o.id)));
      const salesOrderId = orderIds.size === 1 && chunk.every((r) => r.orders.length === 1) ? [...orderIds][0] : null;
      const rates = chunk.map((r) => b.vendor ? r.options.find((o) => o.vendorId === b.vendor!.vendorId)?.rate ?? null : null);
      const total = b.vendor && rates.every((x) => x != null) ? round2(chunk.reduce((s, r, j) => s + r.qty * (rates[j] as number), 0)) : null;
      const lines = chunk.map((r) => ({ itemId: r.itemId, qty: r.qty, name: r.name }));
      out.push({
        key: chunks.length > 1 ? `${key}-${i + 1}` : key,
        vendorId: b.vendor?.vendorId ?? null, vendorName: b.vendor?.vendorName ?? null,
        lines, salesOrderId, total,
        href: poPrefillHref(b.vendor?.vendorId ?? null, lines, salesOrderId),
        part: chunks.length > 1 ? { n: i + 1, of: chunks.length } : null,
      });
    });
  }
  return out;
}

/** Customer orders on the list with the items short for each (for "tick an order to tick its items"). */
export function ordersOf(rows: readonly MultiPoRow[]): (MultiPoOrder & { itemIds: number[] })[] {
  const m = new Map<number, MultiPoOrder & { itemIds: number[] }>();
  for (const r of rows) for (const o of r.orders) {
    const e = m.get(o.id) ?? { ...o, itemIds: [] };
    if (!e.itemIds.includes(r.itemId)) e.itemIds.push(r.itemId);
    m.set(o.id, e);
  }
  return [...m.values()];
}
