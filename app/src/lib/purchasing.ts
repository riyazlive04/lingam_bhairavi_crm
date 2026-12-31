/**
 * Purchase invoice domain logic. Maintainer: Sirah Digital.
 *
 * `postPurchaseInvoice` implements CONVENTIONS rule 4, the single place that turns a supplier invoice into
 * price history, vendor-item rates, stock movements and the item's latest cost (which quotations auto-pick).
 */
import "server-only";
import { and, asc, eq, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db";
import { items, payments, priceHistory, purchaseInvoiceLines, purchaseInvoices, stockMovements, vendorCategories, vendorItems, vendors } from "@/db/schema";
import { SYSTEMS } from "./constants";
import { round2 } from "./format";
import { recordLatestCost, type Executor } from "./items";
import { masterCategory } from "./master-boq";
import { allocateLandedCost } from "./landed-cost";
import { applyPoReceipts, type PoReceiptResult } from "./purchase-orders";

/** Price change threshold (%) reported after posting. */
export const PRICE_JUMP_PCT = 5;

export type PurchaseLineInput = { itemId: number; description?: string | null; qty: number; rate: number; gstRate: number };

/** Line amount = qty × rate (pre-tax). */
export const lineAmount = (l: { qty: number; rate: number }) => round2(Number(l.qty) * Number(l.rate));

/** Invoice totals from lines (qty-0 lines are ignored). */
export function computePurchaseTotals(lines: { qty: number; rate: number; gstRate: number }[]) {
  let subtotal = 0, taxAmount = 0;
  for (const l of lines) {
    if (!Number(l.qty)) continue;
    const amt = lineAmount(l);
    subtotal += amt;
    taxAmount += (amt * Number(l.gstRate)) / 100;
  }
  subtotal = round2(subtotal);
  taxAmount = round2(taxAmount);
  return { subtotal, taxAmount, total: round2(subtotal + taxAmount) };
}

export type PriceChange = { itemId: number; oldRate: number; newRate: number; changePct: number };
export type PostResult = {
  invoiceId: number; lines: number; itemsUpdated: number; priceChanges: PriceChange[];
  /** vendor POs whose received qty was updated by this invoice (rule 16) */
  purchaseOrders: PoReceiptResult[];
};

export class PurchaseError extends Error {}

/**
 * Post a draft purchase invoice (draft → posted, exactly once). Runs in a single DB transaction:
 *  - price_history(kind 'purchase') per line
 *  - vendor_items upsert (lastRate/lastDate only move forward in time)
 *  - stock_movements purchase_in (+qty); if invoice.projectId also issue_project (−qty) to that project
 *  - items.lastPurchaseRate/Date/VendorId when invoice date ≥ item's current lastPurchaseDate, and with them
 *    v5 items.landedCost (rate + this bill's add-ons allocated by line value, see lib/landed-cost.ts)
 *  - rule 16: lines with poLineId add their qty to purchase_order_lines.receivedQty and the PO becomes partial / received
 * Throws PurchaseError when the invoice is missing, not a draft, or has no lines.
 */
export async function postPurchaseInvoice(db: DB, invoiceId: number, userId: number | null): Promise<PostResult> {
  return db.transaction(async (tx) => {
    // Atomic claim: only one caller can flip draft → posted.
    const claimed = await tx.update(purchaseInvoices).set({ status: "posted" })
      .where(and(eq(purchaseInvoices.id, invoiceId), eq(purchaseInvoices.status, "draft")))
      .returning();
    const inv = claimed[0];
    if (!inv) {
      const [cur] = await tx.select({ status: purchaseInvoices.status }).from(purchaseInvoices).where(eq(purchaseInvoices.id, invoiceId));
      throw new PurchaseError(cur ? `Invoice is already ${cur.status}. Only drafts can be posted` : "Invoice not found");
    }
    const lines = (await tx.select().from(purchaseInvoiceLines).where(eq(purchaseInvoiceLines.invoiceId, invoiceId)))
      .filter((l) => Number(l.qty) > 0)
      .sort((a, b) => a.id - b.id);
    if (!lines.length) throw new PurchaseError("This invoice has no lines with a quantity. Add items before posting");

    // Recompute totals from lines so the posted figures are always consistent.
    const totals = computePurchaseTotals(lines);
    await tx.update(purchaseInvoices).set(totals).where(eq(purchaseInvoices.id, invoiceId));

    const itemIds = [...new Set(lines.map((l) => l.itemId))];
    const before = new Map((await tx.select({ id: items.id, lastPurchaseRate: items.lastPurchaseRate, lastPurchaseDate: items.lastPurchaseDate })
      .from(items).where(inArray(items.id, itemIds))).map((r) => [r.id, r]));
    if (before.size !== itemIds.length) throw new PurchaseError("Invoice references an item that no longer exists");

    for (const l of lines) {
      const qty = Number(l.qty), rate = Number(l.rate);
      await tx.insert(priceHistory).values({
        itemId: l.itemId, kind: "purchase", rate, date: inv.invoiceDate, vendorId: inv.vendorId,
        refType: "purchase_invoice", refId: inv.id, qty,
      });
      await tx.insert(stockMovements).values({
        itemId: l.itemId, qty, type: "purchase_in", rate, refType: "purchase_invoice", refId: inv.id,
        date: inv.invoiceDate, notes: `Purchase ${inv.invoiceNo}`, createdBy: userId,
      });
      if (inv.projectId) {
        await tx.insert(stockMovements).values({
          itemId: l.itemId, qty: -qty, type: "issue_project", rate, projectId: inv.projectId, refType: "purchase_invoice", refId: inv.id,
          date: inv.invoiceDate, notes: `Direct to site, purchase ${inv.invoiceNo}`, createdBy: userId,
        });
      }
    }

    // Per item, the last line on the invoice decides the rate.
    const lastByItem = new Map<number, number>();
    for (const l of lines) lastByItem.set(l.itemId, Number(l.rate));
    // v5 landed cost: the bill's freight / handling / non-recoverable tax spread over lines by value (same last-line rule).
    const landed = allocateLandedCost(lines, { freight: inv.freightAmount, handling: inv.handlingAmount, nonRecoverableTax: inv.nonRecoverableTaxAmount });
    const landedByItem = new Map<number, number>();
    lines.forEach((l, i) => landedByItem.set(l.itemId, landed[i].landedUnitCost));

    const priceChanges: PriceChange[] = [];
    let itemsUpdated = 0;
    for (const [itemId, rate] of lastByItem) {
      await tx.insert(vendorItems).values({ vendorId: inv.vendorId, itemId, lastRate: rate, lastDate: inv.invoiceDate })
        .onConflictDoUpdate({
          target: [vendorItems.vendorId, vendorItems.itemId],
          set: {
            lastRate: sql`case when ${vendorItems.lastDate} is null or excluded.last_date >= ${vendorItems.lastDate} then excluded.last_rate else ${vendorItems.lastRate} end`,
            lastDate: sql`case when ${vendorItems.lastDate} is null or excluded.last_date >= ${vendorItems.lastDate} then excluded.last_date else ${vendorItems.lastDate} end`,
          },
        });
      const b = before.get(itemId)!;
      if (!b.lastPurchaseDate || inv.invoiceDate >= b.lastPurchaseDate) {
        await tx.update(items).set({ lastPurchaseRate: rate, lastPurchaseDate: inv.invoiceDate, lastPurchaseVendorId: inv.vendorId, landedCost: landedByItem.get(itemId) ?? rate }).where(eq(items.id, itemId));
        itemsUpdated++;
        const old = b.lastPurchaseRate == null ? null : Number(b.lastPurchaseRate);
        if (old && old > 0) {
          const changePct = round2(((rate - old) / old) * 100);
          if (Math.abs(changePct) >= PRICE_JUMP_PCT) priceChanges.push({ itemId, oldRate: old, newRate: rate, changePct });
        }
      }
    }
    const purchaseOrders = await applyPoReceipts(tx, lines);
    return { invoiceId, lines: lines.length, itemsUpdated, priceChanges, purchaseOrders };
  });
}

/** Human summary for the flash after posting. */
export function postSummary(r: Pick<PostResult, "itemsUpdated" | "priceChanges"> & { purchaseOrders?: PoReceiptResult[] }) {
  const po = r.purchaseOrders?.length
    ? ` Received against ${r.purchaseOrders.length === 1 ? "the purchase order" : `${r.purchaseOrders.length} purchase orders`}${r.purchaseOrders.every((p) => p.status === "received") ? ", now fully received" : ""}.`
    : "";
  return `Invoice posted. Updated latest price for ${r.itemsUpdated} item${r.itemsUpdated === 1 ? "" : "s"} (${r.priceChanges.length} price change${r.priceChanges.length === 1 ? "" : "s"} ≥${PRICE_JUMP_PCT}%).${po}`;
}

/** Outstanding of a purchase invoice. */
export const purchaseOutstanding = (inv: { total: number; paidAmount: number }) => round2(Math.max(0, Number(inv.total) - Number(inv.paidAmount)));

/** Outstanding payable per vendor (posted invoices: total − paid) → Map(vendorId → amount). */
export async function vendorOutstanding(db: Executor, vendorIds?: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (vendorIds && !vendorIds.length) return out;
  const rows = await db
    .select({ vendorId: purchaseInvoices.vendorId, amt: sql<number>`coalesce(sum(${purchaseInvoices.total} - ${purchaseInvoices.paidAmount}),0)`.mapWith(Number) })
    .from(purchaseInvoices)
    .where(and(eq(purchaseInvoices.status, "posted"), vendorIds ? inArray(purchaseInvoices.vendorId, vendorIds) : undefined))
    .groupBy(purchaseInvoices.vendorId);
  for (const r of rows) out.set(r.vendorId, round2(Math.max(0, Number(r.amt))));
  return out;
}

/**
 * Record a payment to a vendor against a posted invoice (payments.direction = 'out') and bump paidAmount.
 * Rejects overpayment beyond outstanding (+₹0.50 rounding tolerance).
 */
export async function recordPurchasePayment(
  db: DB,
  input: { invoiceId: number; amount: number; date: string; mode: string; reference?: string | null; notes?: string | null },
  userId: number | null,
): Promise<{ paymentId: number; outstanding: number }> {
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, input.invoiceId)).for("update");
    if (!inv) throw new PurchaseError("Invoice not found");
    if (inv.status !== "posted") throw new PurchaseError("Payments can only be recorded against posted invoices");
    const outstanding = purchaseOutstanding(inv);
    if (input.amount <= 0) throw new PurchaseError("Amount must be greater than zero");
    if (input.amount > outstanding + 0.5) throw new PurchaseError(`Amount exceeds outstanding (₹${outstanding.toFixed(2)})`);
    const [p] = await tx.insert(payments).values({
      company: inv.company, direction: "out", vendorId: inv.vendorId, purchaseInvoiceId: inv.id, amount: round2(input.amount), date: input.date,
      mode: input.mode, reference: input.reference || null, notes: input.notes || null, createdBy: userId,
    }).returning({ id: payments.id });
    const paid = round2(Number(inv.paidAmount) + input.amount);
    await tx.update(purchaseInvoices).set({ paidAmount: paid }).where(eq(purchaseInvoices.id, inv.id));
    return { paymentId: p.id, outstanding: round2(Math.max(0, Number(inv.total) - paid)) };
  });
}

/** True when another invoice from the same vendor already uses this invoice number. */
export async function duplicateInvoiceNo(db: Executor, vendorId: number, invoiceNo: string, exceptId?: number): Promise<boolean> {
  const rows = await db.select({ id: purchaseInvoices.id }).from(purchaseInvoices)
    .where(and(eq(purchaseInvoices.vendorId, vendorId), sql`lower(${purchaseInvoices.invoiceNo}) = lower(${invoiceNo})`, exceptId ? ne(purchaseInvoices.id, exceptId) : undefined));
  return rows.length > 0;
}

// ================================================================== v10 vendor supply (meeting 31 Dec 2026)
// Which items a vendor supplies: single items with a rate (vendor_items, typed or from a price list Excel) and whole
// categories (vendor_categories: an item group, a master BOQ category or a system), so every item in it has that supplier.

export const VENDOR_CATEGORY_KINDS = ["group", "boq", "system"] as const;
export type VendorCategoryKind = (typeof VENDOR_CATEGORY_KINDS)[number];
export const VENDOR_CATEGORY_KIND_LABEL: Record<VendorCategoryKind, string> = { group: "Item group", boq: "BOQ category", system: "System" };

/** Trim and collapse spaces (values are stored this way and compared ignoring case). */
export const normCategoryValue = (v: string) => v.replace(/\s+/g, " ").trim();

/** "GI pipe", "Hydrant system", "Fire Alarm (FAS)". */
export function categoryLabel(kind: string, value: string): string {
  if (kind === "boq") return masterCategory(value.toLowerCase())?.label ?? value;
  if (kind === "system") return SYSTEMS[value.toLowerCase() as keyof typeof SYSTEMS] ?? value;
  return value;
}

/** An item's group name as compared with a category value: lower case, spaces collapsed. */
const groupKey = sql`regexp_replace(lower(trim(${items.groupName})), '\\s+', ' ', 'g')`;

/** Items of one category (SQL condition on `items`). */
export function categoryItemsWhere(kind: VendorCategoryKind, value: string): SQL {
  const v = normCategoryValue(value);
  if (kind === "group") return sql`${groupKey} = lower(${v})`;
  return sql`lower(${kind === "boq" ? items.boqCategory : items.system}) = lower(${v})`;
}

/** An item row matches a vendor_categories row (join condition). */
const categoryJoin = or(
  and(eq(vendorCategories.kind, "group"), sql`${groupKey} = lower(${vendorCategories.value})`),
  and(eq(vendorCategories.kind, "boq"), sql`lower(${items.boqCategory}) = lower(${vendorCategories.value})`),
  and(eq(vendorCategories.kind, "system"), sql`lower(${items.system}) = lower(${vendorCategories.value})`),
)!;

export type CategoryChoice = { kind: VendorCategoryKind; value: string; label: string; items: number };

/** Every category that exists among active items, with its item count (for the "add category" picker). */
export async function vendorCategoryChoices(db: Executor): Promise<CategoryChoice[]> {
  const n = sql<number>`count(*)`.mapWith(Number);
  const [groups, boqs, systems] = await Promise.all([
    db.select({ value: items.groupName, n }).from(items).where(eq(items.active, true)).groupBy(items.groupName).orderBy(asc(items.groupName)),
    db.select({ value: items.boqCategory, n }).from(items).where(and(eq(items.active, true), sql`${items.boqCategory} is not null`)).groupBy(items.boqCategory),
    db.select({ value: items.system, n }).from(items).where(eq(items.active, true)).groupBy(items.system).orderBy(asc(items.system)),
  ]);
  const out: CategoryChoice[] = [];
  for (const r of boqs) if (r.value) out.push({ kind: "boq", value: r.value, label: categoryLabel("boq", r.value), items: Number(r.n) });
  out.sort((a, b) => (masterCategory(a.value)?.letter ?? "Z").localeCompare(masterCategory(b.value)?.letter ?? "Z"));
  for (const r of groups) if (r.value?.trim()) out.push({ kind: "group", value: normCategoryValue(r.value), label: normCategoryValue(r.value), items: Number(r.n) });
  for (const r of systems) out.push({ kind: "system", value: r.value, label: categoryLabel("system", r.value), items: Number(r.n) });
  // "Pipe GI" and "pipe  GI" are one category (matched ignoring case and extra spaces)
  const seen = new Map<string, CategoryChoice>();
  for (const c of out) {
    const k = `${c.kind}|${c.value.toLowerCase()}`;
    const prev = seen.get(k);
    if (prev) prev.items += c.items; else seen.set(k, c);
  }
  return [...seen.values()];
}

/** Active items covered by each of a vendor's categories → Map(category id → count). */
export async function vendorCategoryCoverage(db: Executor, vendorId: number): Promise<Map<number, number>> {
  const rows = await db.select({ id: vendorCategories.id, n: sql<number>`count(${items.id})`.mapWith(Number) })
    .from(vendorCategories).leftJoin(items, and(categoryJoin, eq(items.active, true)))
    .where(eq(vendorCategories.vendorId, vendorId)).groupBy(vendorCategories.id);
  return new Map(rows.map((r) => [r.id, Number(r.n)]));
}

export type CategoryVendor = { vendorId: number; vendorName: string; labels: string[] };

/** Active vendors that supply each item through a category → Map(itemId → vendors, by name). */
export async function categoryVendorsForItems(db: Executor, itemIds: number[]): Promise<Map<number, CategoryVendor[]>> {
  const out = new Map<number, CategoryVendor[]>();
  const ids = [...new Set(itemIds)];
  if (!ids.length) return out;
  const rows = await db.select({ itemId: items.id, vendorId: vendorCategories.vendorId, vendorName: vendors.name, kind: vendorCategories.kind, value: vendorCategories.value })
    .from(vendorCategories).innerJoin(vendors, eq(vendors.id, vendorCategories.vendorId)).innerJoin(items, categoryJoin)
    .where(and(inArray(items.id, ids), eq(vendors.active, true)))
    .orderBy(asc(vendors.name), asc(vendorCategories.id));
  for (const r of rows) {
    const list = out.get(r.itemId) ?? [];
    let v = list.find((x) => x.vendorId === r.vendorId);
    if (!v) { v = { vendorId: r.vendorId, vendorName: r.vendorName, labels: [] }; list.push(v); }
    const label = categoryLabel(r.kind, r.value);
    if (!v.labels.includes(label)) v.labels.push(label);
    out.set(r.itemId, list);
  }
  return out;
}

// ------------------------------------------------------------------ price list Excel
export type PriceListCell = string | number | null;
export type PriceListRow = { rowNo: number; code: string | null; description: string | null; rate: number | null; leadTimeDays: number | null };
export type PriceListParse = { rows: PriceListRow[]; problems: string[]; headerRow: number | null };

const HEAD = {
  code: /^(item\s*code|code|part\s*(no|number|#)|item\s*no|sku|cat(alogue|alog)?\s*no)\b/,
  description: /^(description|item\s*description|material(\s*description)?|item(\s*name)?|name|particulars)\b/,
  rate: /^(rate|price|unit\s*(rate|price)|basic\s*(rate|price)|net\s*(rate|price)|cost)\b/,
  lead: /^lead/,
};
const cellText = (c: PriceListCell | undefined) => (c == null ? "" : String(c).replace(/\s+/g, " ").trim());
const headText = (c: PriceListCell | undefined) => cellText(c).toLowerCase().replace(/[.:()₹/]/g, " ").replace(/\s+/g, " ").trim();
function numberOf(c: PriceListCell | undefined): number | null {
  if (c == null || c === "") return null;
  if (typeof c === "number") return Number.isFinite(c) ? c : NaN;
  const t = c.replace(/[₹,\s]|rs\.?|inr/gi, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Pure: reads a price list sheet. Header row (first 15 rows): Item code / Part No., Description, Rate, Lead time days
 * (names may vary; code or description plus rate are needed). Blank rows are skipped; rows without a valid rate are reported.
 */
export function parsePriceListGrid(grid: readonly (readonly PriceListCell[])[]): PriceListParse {
  let header = -1;
  const col = { code: -1, description: -1, rate: -1, lead: -1 };
  for (let r = 0; r < Math.min(grid.length, 15) && header < 0; r++) {
    const found = { code: -1, description: -1, rate: -1, lead: -1 };
    (grid[r] ?? []).forEach((c, i) => {
      const h = headText(c);
      if (!h) return;
      if (found.lead < 0 && HEAD.lead.test(h)) found.lead = i;
      else if (found.code < 0 && HEAD.code.test(h)) found.code = i;
      else if (found.rate < 0 && HEAD.rate.test(h)) found.rate = i;
      else if (found.description < 0 && HEAD.description.test(h)) found.description = i;
    });
    if (found.rate >= 0 && (found.code >= 0 || found.description >= 0)) { header = r; Object.assign(col, found); }
  }
  if (header < 0) return { rows: [], problems: ["We could not find the heading row. Use the columns Item code, Description, Rate and Lead time days (download the template)."], headerRow: null };
  const rows: PriceListRow[] = [];
  const problems: string[] = [];
  for (let r = header + 1; r < grid.length; r++) {
    const line = grid[r] ?? [];
    const code = col.code >= 0 ? cellText(line[col.code]) || null : null;
    const description = col.description >= 0 ? cellText(line[col.description]) || null : null;
    const rateRaw = numberOf(line[col.rate]);
    const leadRaw = col.lead >= 0 ? numberOf(line[col.lead]) : null;
    if (!code && !description) continue;
    const rowNo = r + 1;
    if (rateRaw == null || Number.isNaN(rateRaw) || rateRaw <= 0 || rateRaw > 1e9) {
      problems.push(`Row ${rowNo} (${code ?? description}): no valid rate`);
      continue;
    }
    const lead = leadRaw != null && !Number.isNaN(leadRaw) && leadRaw >= 0 && leadRaw <= 365 ? Math.round(leadRaw) : null;
    if (leadRaw != null && lead == null) problems.push(`Row ${rowNo} (${code ?? description}): lead time ignored (use 0 to 365 days)`);
    rows.push({ rowNo, code: code?.slice(0, 60) ?? null, description: description?.slice(0, 300) ?? null, rate: round2(rateRaw), leadTimeDays: lead });
  }
  return { rows, problems, headerRow: header + 1 };
}

/** Lower case, spaces and punctuation collapsed: "GI Pipe 25 NB (Heavy)" → "gi pipe 25 nb heavy". */
export const normItemText = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]+/g, " ").replace(/\s+/g, " ").trim();

export type PriceListMatch = {
  rowNo: number; itemId: number; code: string; name: string; uom: string; by: "code" | "description";
  rate: number; leadTimeDays: number | null; oldRate: number | null;
};
export type PriceListMiss = { rowNo: number; code: string | null; description: string | null; rate: number | null; reason: string };

/**
 * Matches price list rows to items: by item code (ignoring case), else by the description when exactly one active item
 * has that name or description (after normalising). The same item twice: the later row wins.
 */
export async function matchPriceList(db: Executor, vendorId: number, rows: readonly PriceListRow[]): Promise<{ matched: PriceListMatch[]; unmatched: PriceListMiss[]; duplicates: number }> {
  const all = await db.select({ id: items.id, code: items.code, name: items.name, description: items.description, uom: items.uom, active: items.active }).from(items);
  const byCode = new Map(all.map((i) => [i.code.trim().toLowerCase(), i]));
  const byText = new Map<string, Set<number>>();
  for (const i of all) {
    if (!i.active) continue;
    for (const t of [i.name, i.description]) {
      if (!t) continue;
      const k = normItemText(t);
      if (!k) continue;
      const s = byText.get(k) ?? new Set<number>();
      s.add(i.id);
      byText.set(k, s);
    }
  }
  const byId = new Map(all.map((i) => [i.id, i]));
  const current = new Map((await db.select({ itemId: vendorItems.itemId, lastRate: vendorItems.lastRate }).from(vendorItems).where(eq(vendorItems.vendorId, vendorId)))
    .map((r) => [r.itemId, r.lastRate]));
  const matched = new Map<number, PriceListMatch>();
  const unmatched: PriceListMiss[] = [];
  let duplicates = 0;
  for (const r of rows) {
    let it: (typeof all)[number] | undefined;
    let by: PriceListMatch["by"] = "code";
    let reason = "";
    if (r.code) it = byCode.get(r.code.trim().toLowerCase());
    if (!it && r.description) {
      const hits = byText.get(normItemText(r.description));
      if (hits?.size === 1) { it = byId.get([...hits][0]); by = "description"; }
      else if (hits && hits.size > 1) reason = `Description fits ${hits.size} items; add the item code`;
    }
    if (!it) {
      unmatched.push({ rowNo: r.rowNo, code: r.code, description: r.description, rate: r.rate, reason: reason || (r.code ? "No item with this code or description" : "No item with this description") });
      continue;
    }
    if (r.rate == null) continue;
    if (matched.has(it.id)) duplicates++;
    matched.set(it.id, { rowNo: r.rowNo, itemId: it.id, code: it.code, name: it.name, uom: it.uom, by, rate: r.rate, leadTimeDays: r.leadTimeDays, oldRate: current.get(it.id) ?? null });
  }
  return { matched: [...matched.values()].sort((a, b) => a.rowNo - b.rowNo), unmatched, duplicates };
}

export type PriceListApplyRow = { itemId: number; rate: number; leadTimeDays: number | null };

/**
 * Saves price list rates as this vendor's rates (vendor_items lastRate, lastDate = date; lead time only when given, so a
 * blank cell keeps the saved one). With `useForQuotes`, a rate also becomes the item's latest cost when it is the newest
 * (same rule as a typed quoted rate). One transaction.
 */
export async function applyPriceList(db: DB, vendorId: number, rows: readonly PriceListApplyRow[], date: string, opts: { useForQuotes: boolean }): Promise<{ saved: number; latestCost: number }> {
  if (!rows.length) return { saved: 0, latestCost: 0 };
  const ids = [...new Set(rows.map((r) => r.itemId))];
  const known = new Set((await db.select({ id: items.id }).from(items).where(inArray(items.id, ids))).map((r) => r.id));
  const [v] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.id, vendorId));
  if (!v) throw new PurchaseError("Vendor not found");
  return db.transaction(async (tx) => {
    let saved = 0, latestCost = 0;
    for (const r of rows) {
      if (!known.has(r.itemId) || !(r.rate > 0)) continue;
      const set: { lastRate: number; lastDate: string; leadTimeDays?: number } = { lastRate: round2(r.rate), lastDate: date };
      if (r.leadTimeDays != null) set.leadTimeDays = r.leadTimeDays;
      await tx.insert(vendorItems).values({ vendorId, itemId: r.itemId, ...set })
        .onConflictDoUpdate({ target: [vendorItems.vendorId, vendorItems.itemId], set });
      saved++;
      if (opts.useForQuotes && await recordLatestCost(tx, r.itemId, set.lastRate, date, vendorId)) latestCost++;
    }
    return { saved, latestCost };
  });
}
