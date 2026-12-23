/** Server-side data helpers for quotations / BOQ templates / follow-ups. Maintainer: Sirah Digital. */
import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, ne } from "drizzle-orm";
import type { DB } from "@/db";
import { items, priceHistory, quotationLines, quotations, vendors } from "@/db/schema";
import { computeQuoteTotals, costSnapshot, suggestRates, type CostSource } from "@/lib/pricing";
import type { PickerItem } from "../_components/item-picker";

export type CatalogItem = PickerItem & {
  /** latest cost (rule 1); null when the viewer may not see cost */
  cost: number | null;
  /** item default markup % (only used when the viewer can see cost) */
  /** null unless the viewer may see buying cost (markup + selling rate would reveal the cost) */
  markupPct: number | null;
  /** suggested supply rate at the quotation markup (always present) */
  supply: number;
  erectionRate: number;
  /** last quoted / sold rate to show as reference */
  lastSaleRate: number | null;
  /** rule 10: date + supplier of the latest cost (date/vendor null for list prices) */
  costDate: string | null;
  costVendorId: number | null;
  costVendorName: string | null;
  costSource: CostSource;
  /** fast-moving price (pipes): 7-day stale window instead of 90 */
  volatile: boolean;
  /** the item's long description (items.description), added under the name on a new quote line, printed in full */
  longDescription: string | null;
  /** v9: HSN/SAC in the item master (a new line starts with it) */
  hsn: string | null;
};

/** Active items for pickers. Cost fields are stripped unless `withCost`. */
export async function loadCatalog(db: DB, opts: { withCost: boolean; markupPct: number }): Promise<CatalogItem[]> {
  const rows = await db.select({ r: items, vendorName: vendors.name }).from(items).leftJoin(vendors, eq(vendors.id, items.lastPurchaseVendorId))
    .where(eq(items.active, true)).orderBy(asc(items.system), asc(items.groupName), asc(items.name));
  return rows.map(({ r, vendorName }) => {
    const s = suggestRates(r, opts.markupPct);
    const snap = costSnapshot(r);
    return {
      id: r.id, code: r.code, name: r.name, size: r.size, make: r.make, uom: r.uom, groupName: r.groupName, system: r.system,
      cost: opts.withCost ? s.costRate : null,
      markupPct: opts.withCost ? Number(r.markupPct) : null,
      supply: s.supplyRate,
      erectionRate: s.erectionRate,
      lastSaleRate: r.lastSaleRate,
      costDate: snap.costDate,
      costVendorId: snap.costVendorId,
      costVendorName: snap.costVendorId != null ? vendorName ?? null : null,
      costSource: snap.costSource,
      volatile: r.volatilePrice,
      longDescription: r.description?.trim() || null,
      hsn: r.hsn,
    };
  });
}

export type CustomerPrice = { quoted?: { rate: number; date: string; number: string }; sold?: { rate: number; date: string } };

/**
 * REQ-009: this customer's last quoted supply rate (quotes that went out, not drafts, not the one being edited)
 * and last sold rate (posted sales invoices) per item, for the quotation lines.
 */
export async function customerLastPrices(db: DB, customerId: number, exceptQuoteId?: number): Promise<Record<number, CustomerPrice>> {
  const [quoted, sold] = await Promise.all([
    db.select({ itemId: quotationLines.itemId, rate: quotationLines.supplyRate, date: quotations.quoteDate, number: quotations.number })
      .from(quotationLines).innerJoin(quotations, eq(quotations.id, quotationLines.quotationId))
      .where(and(eq(quotations.customerId, customerId), ne(quotations.status, "draft"), exceptQuoteId ? ne(quotations.id, exceptQuoteId) : undefined,
        isNotNull(quotationLines.itemId), gt(quotationLines.supplyRate, 0)))
      .orderBy(desc(quotations.quoteDate), desc(quotationLines.id)),
    db.select({ itemId: priceHistory.itemId, rate: priceHistory.rate, date: priceHistory.date }).from(priceHistory)
      .where(and(eq(priceHistory.customerId, customerId), eq(priceHistory.kind, "sale"))).orderBy(desc(priceHistory.date), desc(priceHistory.id)),
  ]);
  const out: Record<number, CustomerPrice> = {};
  for (const p of quoted) (out[p.itemId!] ??= {}).quoted ??= { rate: Number(p.rate), date: p.date, number: p.number };
  for (const p of sold) (out[p.itemId] ??= {}).sold ??= { rate: Number(p.rate), date: p.date };
  return out;
}

/** Vendor id → name for cost-source labels. */
export async function vendorNames(db: DB, ids: (number | null | undefined)[]): Promise<Map<number, string>> {
  const uniq = [...new Set(ids.filter((x): x is number => x != null))];
  if (!uniq.length) return new Map();
  const rows = await db.select({ id: vendors.id, name: vendors.name }).from(vendors).where(inArray(vendors.id, uniq));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Picker list without any pricing (BOQ templates). */
export async function loadPickerItems(db: DB): Promise<PickerItem[]> {
  const rows = await db
    .select({ id: items.id, code: items.code, name: items.name, size: items.size, make: items.make, uom: items.uom, groupName: items.groupName, system: items.system })
    .from(items).where(eq(items.active, true)).orderBy(asc(items.system), asc(items.groupName), asc(items.name));
  return rows;
}

/** Map of itemId → latest cost/erection for server-side pricing (never trust client cost). */
export async function itemPricing(db: DB, ids: number[]) {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return new Map<number, typeof items.$inferSelect>();
  const rows = await db.select().from(items).where(inArray(items.id, uniq));
  return new Map(rows.map((r) => [r.id, r]));
}

/** Recomputes and stores header totals from the quotation's lines (rule 3). */
export async function recalcQuotation(db: DB, quotationId: number) {
  const [q] = await db.select().from(quotations).where(eq(quotations.id, quotationId));
  if (!q) return null;
  const ls = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, quotationId));
  const t = computeQuoteTotals(ls, q.discountPct, q.gstPct);
  await db.update(quotations).set({
    subtotalSupply: t.supply, subtotalErection: t.erection, costTotal: t.cost, taxAmount: t.tax, grandTotal: t.grand,
  }).where(eq(quotations.id, quotationId));
  return t;
}

/**
 * Re-pulls latest cost (with its date + supplier, rule 10) and suggested supply/erection rates for all
 * item-linked lines of a quotation. Returns the number of lines whose rates or cost source changed.
 */
export async function refreshLinePrices(db: DB, quotationId: number, markupPct: number) {
  const ls = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, quotationId));
  const map = await itemPricing(db, ls.map((l) => l.itemId).filter((x): x is number => x != null));
  let changed = 0;
  await db.transaction(async (tx) => {
    for (const l of ls) {
      if (l.itemId == null) continue;
      const it = map.get(l.itemId);
      if (!it) continue;
      const s = suggestRates(it, markupPct);
      const snap = costSnapshot(it);
      if (s.costRate !== l.costRate || s.supplyRate !== l.supplyRate || s.erectionRate !== l.erectionRate
        || snap.costDate !== l.costDate || snap.costVendorId !== l.costVendorId || snap.costSource !== l.costSource) {
        await tx.update(quotationLines).set({
          costRate: s.costRate, supplyRate: s.supplyRate, erectionRate: s.erectionRate,
          costDate: snap.costDate, costVendorId: snap.costVendorId, costSource: snap.costSource,
        }).where(eq(quotationLines.id, l.id));
        changed++;
      }
    }
  });
  return changed;
}


