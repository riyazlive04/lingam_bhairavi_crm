/**
 * Pull purchase bills, debit notes and vendor payments from Tally (one-way sync, v6). Maintainer: Sirah Digital.
 *
 * Purchase bills (Tally voucher family "purchase") become POSTED purchase_invoices with source "tally":
 *   - vendor via resolveParty; bill number = the supplier's bill number (voucher REFERENCE), else the Tally voucher number;
 *     due date = the bill-wise credit period, else the vendor's payment terms.
 *   - an existing CRM bill of the same vendor and number is taken over: linked to the Tally voucher and source "tally"
 *     (read-only) from then on. A clash with a bill that belongs to ANOTHER Tally voucher is a warning; the bill is skipped.
 *   - inventory lines map to CRM items (resolveItem). Lines Tally books to a ledger only (an accounting-mode bill,
 *     freight, packing...) all use ONE item, "General purchase (from Tally)" (code TALLY-GENERAL, inactive so it never
 *     shows in pickers), with the ledger name as the line description. purchase_invoice_lines.itemId is NOT NULL, and
 *     one shared item keeps ledger names out of the item master. That item gets no price history.
 *   - posting effects are the CRM's own (CONVENTIONS rule 4, postPurchaseInvoice in lib/purchasing.ts) WITHOUT stock
 *     movements: price history, vendor item rates, the item's latest purchase rate / date / vendor and landed cost, and
 *     vendor PO received qty (rule 16) when the reference or narration names a CRM PO of that vendor. Stock itself comes
 *     from Tally's closing stock (pull/stock.ts).
 *   - edited in Tally: the old effects are undone (the bill's price history removed, latest rates worked out again from
 *     the history that is left, PO received qty reduced) and the new ones applied. Cancelled, or deleted in Tally (found
 *     by the daily "full" run): undone and the bill cancelled.
 * Debit notes (family "debit_note") become posted purchase_returns with source "tally" and the Tally voucher number.
 *   A bill-wise "Agst Ref" naming one of the vendor's bills adjusts the note against that bill exactly like
 *   "Adjust against vendor bill" (rule 14: purchase_invoices.paidAmount and purchase_returns.adjustedAmount go up
 *   together). Otherwise the note stays unadjusted, which still reduces the vendor's net payable. No stock movement.
 * Vendor payments (family "payment") whose debited ledger is a vendor become payments (direction "out", source "tally"):
 *   one row per bill the payment is allocated to (bill-wise Agst Ref) plus one "on account" row for the rest, every row
 *   linked to the same Tally GUID. Each bill's paidAmount goes up like "Record vendor payment" (never above its balance;
 *   any excess stays on account). Payments to other ledgers (expenses, salaries, taxes) are skipped without a message.
 *   The CRM has no "delete payment" action, so a payment cancelled or edited in Tally is reversed (bill paidAmount down)
 *   and its CRM rows deleted (edits then add the new rows); the audit log keeps the history.
 */
import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  customers, items, payments, priceHistory, purchaseInvoiceLines, purchaseInvoices, purchaseOrderLines, purchaseOrders,
  purchaseReturnLines, purchaseReturns, tallyLinks, vendorItems, vendors,
} from "@/db/schema";
import { audit } from "@/lib/audit";
import { addDays, money, round2 } from "@/lib/format";
import { allocateLandedCost } from "@/lib/landed-cost";
import { applyPoReceipts, recomputePoStatuses } from "@/lib/purchase-orders";
import { resolveItem, resolveParty } from "./resolve";
import {
  TallyConnectionError, bump, exportOrWarn, lc, linkByGuid, linkByName, linkOf, planned, pullFail, raiseWatermark, savePulledLink,
  timeUp, watermark, type PullCtx, type PullDocKey,
} from "./types";
import {
  isRoundOffLedger, isTaxLedger, parseVouchers, voucherExportRequest, type TallyVoucher, type VoucherFamily, type VoucherLedgerLine,
} from "./voucher";

/** Collection ids of the three requests (the demo simulator answers by these, see sim-purchases.ts). */
export const PURCHASES_COLLECTION = "LBE Pull Purchases";
export const DEBIT_NOTES_COLLECTION = "LBE Pull Debit Notes";
export const VENDOR_PAYMENTS_COLLECTION = "LBE Pull Vendor Payments";

/** The one CRM item used for bill and debit note lines that Tally books to a ledger rather than a stock item. */
export const GENERAL_ITEM_CODE = "TALLY-GENERAL";
export const GENERAL_ITEM_NAME = "General purchase (from Tally)";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Exec = DB | Tx;
type Bill = typeof purchaseInvoices.$inferSelect;
type BillLine = typeof purchaseInvoiceLines.$inferSelect;
type Note = typeof purchaseReturns.$inferSelect;
type NoteLine = typeof purchaseReturnLines.$inferSelect;
type Payment = typeof payments.$inferSelect;

const EPS = 0.005;
const near = (a: number | null | undefined, b: number | null | undefined) => Math.abs(Number(a ?? 0) - Number(b ?? 0)) < EPS;
/** savePulledLink and friends take a DB; a transaction has the same query API. */
const asDb = (x: Exec) => x as unknown as DB;
const guid120 = (g: string) => g.slice(0, 120);

// ================================================================ shared helpers

/** Reads one voucher family from the start date to today (only what changed since the watermark in "changes" scope). */
async function readVouchers(ctx: PullCtx, key: PullDocKey, collectionId: string, family: VoucherFamily, label: string): Promise<TallyVoucher[] | null> {
  if (ctx.cfg.startDate > ctx.today) return [];
  const xml = voucherExportRequest({ company: ctx.cfg.company, collectionId, family, fromIso: ctx.cfg.startDate, toIso: ctx.today, alterIdAbove: watermark(ctx, key) });
  const reply = await exportOrWarn(ctx, key, label, xml);
  if (!reply) return null;
  const list = parseVouchers(reply.root).sort((a, b) => a.alterId - b.alterId);
  bump(ctx, key, "read", list.length);
  return list;
}

/**
 * Runs `fn` for every voucher (oldest ALTERID first), never letting one bad voucher stop the rest, and raises the
 * watermark after each. `complete` is false when the time budget ran out (then deletions must not be looked for).
 */
async function eachVoucher(ctx: PullCtx, key: PullDocKey, entityType: string, list: TallyVoucher[], labelOf: (v: TallyVoucher) => string, fn: (v: TallyVoucher) => Promise<void>) {
  const seen = new Set(list.map((v) => guid120(v.guid)));
  let complete = true;
  for (const v of list) {
    if (timeUp(ctx)) { complete = false; break; }
    try {
      await fn(v);
    } catch (e) {
      if (e instanceof TallyConnectionError) throw e;
      console.error(`[tally] ${entityType} ${v.number}`, e);
      pullFail(ctx, key, entityType, null, labelOf(v), "Could not be brought in because of an unexpected error. The next daily full sync tries again");
    }
    raiseWatermark(ctx, key, v.alterId);
  }
  return { seen, complete };
}

/** Same as eachVoucher's error handling, for the deletion checks of the "full" scope. */
async function guarded(ctx: PullCtx, key: PullDocKey, entityType: string, id: number, label: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    if (e instanceof TallyConnectionError) throw e;
    console.error(`[tally] ${entityType} ${id}`, e);
    pullFail(ctx, key, entityType, id, label, "Could not be cancelled because of an unexpected error. The next daily full sync tries again");
  }
}

/** The party's ledger line on a voucher. */
const partyLineOf = (v: TallyVoucher): VoucherLedgerLine | undefined =>
  v.ledgers.find((l) => l.isParty) ?? v.ledgers.find((l) => lc(l.ledger) === lc(v.party));

/** Bill-wise "Agst Ref" allocations of a ledger line (references to an earlier bill). */
const agstRefs = (line: VoucherLedgerLine | undefined) =>
  (line?.bills ?? []).filter((b) => /agst/i.test(b.type) && b.name.trim()).map((b) => ({ name: b.name.trim(), amount: round2(b.amount) }));

/** Credit period (days) from the bill-wise details of the party line, if Tally has one. */
function creditDays(v: TallyVoucher): number | null {
  const d = partyLineOf(v)?.bills.find((b) => b.creditDays != null)?.creditDays;
  return d != null && Number.isFinite(d) && d >= 0 && d <= 365 ? d : null;
}

/**
 * A tax ledger line. voucher.ts isTaxLedger also matches purchase / sales ledgers named after their GST rate
 * ("Purchase GST 18%", the default purchase ledger name, or "Purchase IGST 18%"), so a ledger naming purchase or sale
 * is a tax ledger only when the name starts like one ("Input CGST on purchase", "Tax on purchase").
 */
const isTax = (name: string) => isTaxLedger(name) && (!/purchase|sale/i.test(name) || /^\s*(input|output|tax|[csiu]?gst|cess)\b/i.test(name));

const GST_SLABS = [0, 0.25, 3, 5, 12, 18, 28];
/** An effective GST rate snapped to the nearest slab when it is within 0.6 points (round-off noise). */
function snapGst(rate: number): number {
  if (!Number.isFinite(rate) || rate < 0) return 0;
  return GST_SLABS.find((s) => Math.abs(s - rate) < 0.6) ?? round2(rate);
}

/** The general item's id; created on first use in real runs (null in a dry run when it does not exist yet). */
async function generalItemId(ctx: PullCtx, create: boolean): Promise<number | null> {
  const key = "item:#tally-general";
  const hit = ctx.cache.get(key);
  if (hit) return hit;
  const find = async () => (await ctx.db.select({ id: items.id }).from(items).where(eq(items.code, GENERAL_ITEM_CODE)).limit(1))[0]?.id ?? null;
  let id = await find();
  if (!id && create && !ctx.dryRun) {
    await ctx.db.insert(items).values({
      code: GENERAL_ITEM_CODE, name: GENERAL_ITEM_NAME, system: "general", groupName: "From Tally", uom: "Nos", active: false,
      description: "Used for purchase bill and debit note lines that Tally books to a ledger (freight, an accounting-mode bill) rather than a stock item",
    }).onConflictDoNothing();
    id = await find();
  }
  if (id) ctx.cache.set(key, id);
  return id;
}

type DocLine = { itemId: number | null; general: boolean; description: string | null; qty: number; rate: number; gstRate: number; amount: number };
type Doc = { lines: DocLine[]; subtotal: number; taxAmount: number; total: number };

/**
 * Lines and totals of a purchase bill (side -1: the debit side carries the bill's value) or a debit note (side +1:
 * the credit side). Inventory lines use resolveItem; every other ledger that is not the party, tax or round-off
 * becomes a line on the general item. The total is the party line (what is owed), so it includes any round-off.
 */
async function buildDoc(ctx: PullCtx, v: TallyVoucher, side: 1 | -1): Promise<Doc | null> {
  const val = (amt: number) => round2(side * amt);
  const others = v.ledgers.filter((l) => !l.isParty && lc(l.ledger) !== lc(v.party));
  const taxAmount = round2(others.filter((l) => isTax(l.ledger)).reduce((s, l) => s + val(l.amount), 0));
  const roundOff = round2(others.filter((l) => !isTax(l.ledger) && isRoundOffLedger(l.ledger)).reduce((s, l) => s + val(l.amount), 0));
  // on an item invoice the purchase ledger is the items' accounting allocation; do not count it twice
  const itemLedgers = new Set(v.items.map((i) => lc(i.ledger)).filter(Boolean));
  const plain = others.filter((l) => !isTax(l.ledger) && !isRoundOffLedger(l.ledger) && Math.abs(l.amount) >= EPS
    && !(v.items.length && (itemLedgers.has(lc(l.ledger)) || /purchase/i.test(l.ledger))));
  const taxable = round2(v.items.reduce((s, i) => s + i.amount, 0) + plain.reduce((s, l) => s + val(l.amount), 0));
  const effGst = taxable > 0 ? snapGst((taxAmount / taxable) * 100) : 0;

  const lines: DocLine[] = [];
  for (const it of v.items) {
    const r = await resolveItem(ctx, { name: it.item, hsn: it.hsn, gstRate: it.gstRate, uom: it.uom });
    lines.push({
      itemId: r.id, general: false, description: null, qty: it.qty, rate: round2(it.rate),
      gstRate: it.gstRate != null ? snapGst(it.gstRate) : effGst, amount: round2(it.amount),
    });
  }
  if (plain.length || !lines.length) {
    const gid = await generalItemId(ctx, true);
    for (const l of plain) {
      const amt = val(l.amount);
      lines.push({ itemId: gid, general: true, description: l.ledger.slice(0, 500), qty: 1, rate: amt, gstRate: effGst, amount: amt });
    }
    if (!lines.length) {
      // only the party and tax lines: the taxable value goes on the general item
      const amt = round2(v.total - taxAmount - roundOff);
      if (amt > EPS) lines.push({ itemId: gid, general: true, description: (v.type || "Purchase").slice(0, 500), qty: 1, rate: amt, gstRate: effGst, amount: amt });
    }
  }
  if (!lines.length) return null;
  const subtotal = round2(lines.reduce((s, l) => s + l.amount, 0));
  const total = v.total > 0 ? round2(v.total) : round2(subtotal + taxAmount + roundOff);
  return { lines, subtotal, taxAmount, total };
}

/** A bill of this vendor by its number or, failing that, by the Tally voucher number it was pulled from. */
async function findVendorBill(db: Exec, vendorId: number, ref: string): Promise<Bill | null> {
  const r = ref.trim();
  if (!r) return null;
  const [b] = await db.select().from(purchaseInvoices)
    .where(and(eq(purchaseInvoices.vendorId, vendorId), sql`lower(${purchaseInvoices.invoiceNo}) = ${r.toLowerCase()}`, ne(purchaseInvoices.status, "cancelled")))
    .orderBy(asc(purchaseInvoices.id)).limit(1);
  if (b) return b;
  const [l] = await db.select({ bill: purchaseInvoices }).from(tallyLinks)
    .innerJoin(purchaseInvoices, eq(purchaseInvoices.id, tallyLinks.entityId))
    .where(and(eq(tallyLinks.entityType, "purchase_invoice"), sql`lower(${tallyLinks.tallyVoucherNo}) = ${r.toLowerCase()}`,
      eq(purchaseInvoices.vendorId, vendorId), ne(purchaseInvoices.status, "cancelled")))
    .limit(1);
  return l?.bill ?? null;
}

/** True when a ledger name is a CRM customer (a refund to a customer is not a vendor payment). */
async function isCustomerLedger(ctx: PullCtx, name: string): Promise<boolean> {
  if (await linkByName(ctx.db, "customer", name)) return true;
  const [c] = await ctx.db.select({ id: customers.id }).from(customers).where(sql`lower(${customers.name}) = ${lc(name)}`).limit(1);
  return !!c;
}

// ================================================================ purchase bills

const billLabel = (v: TallyVoucher) => `Bill ${v.reference || v.number || "(no number)"} from ${v.party || "unknown party"}`;

async function billById(db: Exec, id: number): Promise<Bill | null> {
  const [b] = await db.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, id)).limit(1);
  return b ?? null;
}

/** The vendor's bill with this number (case-insensitive, like the CRM's duplicate check), any status. */
async function billByNo(db: Exec, vendorId: number, invoiceNo: string): Promise<Bill | null> {
  const [b] = await db.select().from(purchaseInvoices)
    .where(and(eq(purchaseInvoices.vendorId, vendorId), sql`lower(${purchaseInvoices.invoiceNo}) = ${invoiceNo.toLowerCase()}`))
    .orderBy(asc(purchaseInvoices.id)).limit(1);
  return b ?? null;
}

const billLinesOf = (db: Exec, billId: number) =>
  db.select().from(purchaseInvoiceLines).where(eq(purchaseInvoiceLines.invoiceId, billId)).orderBy(asc(purchaseInvoiceLines.id));

const normRef = (s: string) => s.toUpperCase().replace(/\s+/g, " ").trim();
/** True when `text` contains `no` as a whole reference (LBE/PO/2026-27/0001 is not found inside .../00011). */
function mentions(text: string, no: string): boolean {
  const n = normRef(no);
  if (!n) return false;
  for (let i = text.indexOf(n); i >= 0; i = text.indexOf(n, i + 1)) {
    const before = text[i - 1] ?? "", after = text[i + n.length] ?? "";
    if (!/[A-Z0-9]/.test(before) && !/[A-Z0-9]/.test(after)) return true;
  }
  return false;
}

/** A CRM vendor PO of this vendor whose number appears in the bill's reference, narration or bill-wise names. */
async function poMentioned(db: Exec, vendorId: number, v: TallyVoucher): Promise<number | null> {
  const text = normRef([v.reference, v.narration, ...(partyLineOf(v)?.bills.map((b) => b.name) ?? [])].join(" "));
  if (!text) return null;
  const pos = await db.select({ id: purchaseOrders.id, number: purchaseOrders.number }).from(purchaseOrders)
    .where(and(eq(purchaseOrders.vendorId, vendorId), ne(purchaseOrders.status, "cancelled"), ne(purchaseOrders.status, "draft")))
    .orderBy(desc(purchaseOrders.id));
  return pos.sort((a, b) => b.number.length - a.number.length).find((p) => mentions(text, p.number))?.id ?? null;
}

/** The PO line each bill line receives: same item, preferring a line with quantity still to receive. */
async function mapPoLines(db: Exec, poId: number | null, lines: DocLine[]): Promise<(number | null)[]> {
  if (!poId) return lines.map(() => null);
  const pl = await db.select({ id: purchaseOrderLines.id, itemId: purchaseOrderLines.itemId, qty: purchaseOrderLines.qty, receivedQty: purchaseOrderLines.receivedQty })
    .from(purchaseOrderLines).where(eq(purchaseOrderLines.poId, poId)).orderBy(asc(purchaseOrderLines.sortOrder), asc(purchaseOrderLines.id));
  const left = new Map(pl.map((p) => [p.id, Math.max(0, Number(p.qty) - Number(p.receivedQty))]));
  return lines.map((l) => {
    if (l.general || l.itemId == null) return null;
    const same = pl.filter((p) => p.itemId === l.itemId);
    const pick = same.find((p) => (left.get(p.id) ?? 0) > EPS) ?? same[0];
    if (!pick) return null;
    left.set(pick.id, Math.max(0, (left.get(pick.id) ?? 0) - l.qty));
    return pick.id;
  });
}

async function insertBillLines(tx: Tx, billId: number, lines: DocLine[], poLineIds: (number | null)[]): Promise<BillLine[]> {
  if (!lines.length) return [];
  return tx.insert(purchaseInvoiceLines).values(lines.map((l, i) => ({
    invoiceId: billId, itemId: l.itemId as number, description: l.description, qty: l.qty, rate: l.rate, gstRate: l.gstRate, amount: l.amount,
    poLineId: poLineIds[i] ?? null,
  }))).returning();
}

const sameBillLines = (a: BillLine[], b: DocLine[]) => a.length === b.length && a.every((x, i) =>
  x.itemId === b[i].itemId && (x.description ?? null) === (b[i].description ?? null) && near(x.qty, b[i].qty) && near(x.rate, b[i].rate)
  && near(x.gstRate, b[i].gstRate) && near(x.amount, b[i].amount));

/**
 * CONVENTIONS rule 4 without the stock movements (stock comes from Tally): price_history per line, vendor_items
 * (only moving forward in time), items.lastPurchaseRate/Date/VendorId and landedCost when this bill is not older than
 * the item's current latest purchase, and rule 16 PO received qty. Mirrors postPurchaseInvoice in lib/purchasing.ts.
 */
async function applyBillEffects(tx: Tx, bill: Bill, lines: BillLine[], generalId: number | null) {
  const priced = lines.filter((l) => Number(l.qty) > 0 && l.itemId !== generalId).sort((a, b) => a.id - b.id);
  for (const l of priced) {
    await tx.insert(priceHistory).values({
      itemId: l.itemId, kind: "purchase", rate: Number(l.rate), date: bill.invoiceDate, vendorId: bill.vendorId,
      refType: "purchase_invoice", refId: bill.id, qty: Number(l.qty),
    });
  }
  const lastByItem = new Map<number, number>();
  for (const l of priced) lastByItem.set(l.itemId, Number(l.rate));
  const landed = allocateLandedCost(priced, { freight: bill.freightAmount, handling: bill.handlingAmount, nonRecoverableTax: bill.nonRecoverableTaxAmount });
  const landedByItem = new Map<number, number>();
  priced.forEach((l, i) => landedByItem.set(l.itemId, landed[i].landedUnitCost));
  const ids = [...lastByItem.keys()];
  const before = new Map(ids.length
    ? (await tx.select({ id: items.id, lastPurchaseDate: items.lastPurchaseDate }).from(items).where(inArray(items.id, ids))).map((r) => [r.id, r])
    : []);
  for (const [itemId, rate] of lastByItem) {
    await tx.insert(vendorItems).values({ vendorId: bill.vendorId, itemId, lastRate: rate, lastDate: bill.invoiceDate })
      .onConflictDoUpdate({
        target: [vendorItems.vendorId, vendorItems.itemId],
        set: {
          lastRate: sql`case when ${vendorItems.lastDate} is null or excluded.last_date >= ${vendorItems.lastDate} then excluded.last_rate else ${vendorItems.lastRate} end`,
          lastDate: sql`case when ${vendorItems.lastDate} is null or excluded.last_date >= ${vendorItems.lastDate} then excluded.last_date else ${vendorItems.lastDate} end`,
        },
      });
    const b = before.get(itemId);
    if (b && (!b.lastPurchaseDate || bill.invoiceDate >= b.lastPurchaseDate)) {
      await tx.update(items).set({ lastPurchaseRate: rate, lastPurchaseDate: bill.invoiceDate, lastPurchaseVendorId: bill.vendorId, landedCost: landedByItem.get(itemId) ?? rate })
        .where(eq(items.id, itemId));
    }
  }
  await applyPoReceipts(tx, lines.filter((l) => l.itemId !== generalId));
}

/**
 * Undoes applyBillEffects for a bill about to change or be cancelled: its price history goes, PO received qty comes
 * down, and an item's / vendor item's latest rate that this bill may have set (same date and vendor) is worked out
 * again from the purchase history that is left (like cancelling a sales invoice restores lastSaleRate).
 * Stock movements are never touched (a bill entered in the CRM and taken over keeps them; stock follows Tally).
 */
async function reverseBillEffects(tx: Tx, bill: Bill, lines: BillLine[]) {
  await tx.delete(priceHistory).where(and(eq(priceHistory.refType, "purchase_invoice"), eq(priceHistory.refId, bill.id)));
  const byPoLine = new Map<number, number>();
  for (const l of lines) if (l.poLineId != null && Number(l.qty) > 0) byPoLine.set(l.poLineId, round2((byPoLine.get(l.poLineId) ?? 0) + Number(l.qty)));
  const poIds = new Set<number>();
  for (const [id, q] of byPoLine) {
    const r = await tx.update(purchaseOrderLines).set({ receivedQty: sql`greatest(0, ${purchaseOrderLines.receivedQty} - ${q})` })
      .where(eq(purchaseOrderLines.id, id)).returning({ poId: purchaseOrderLines.poId });
    if (r[0]) poIds.add(r[0].poId);
  }
  if (poIds.size) await recomputePoStatuses(tx, [...poIds]);

  const itemIds = [...new Set(lines.map((l) => l.itemId))];
  if (!itemIds.length) return;
  const its = await tx.select({ id: items.id, lastPurchaseDate: items.lastPurchaseDate, lastPurchaseVendorId: items.lastPurchaseVendorId })
    .from(items).where(inArray(items.id, itemIds));
  for (const it of its) {
    if (it.lastPurchaseDate !== bill.invoiceDate || it.lastPurchaseVendorId !== bill.vendorId) continue;
    const [last] = await tx.select({ rate: priceHistory.rate, date: priceHistory.date, vendorId: priceHistory.vendorId }).from(priceHistory)
      .where(and(eq(priceHistory.itemId, it.id), eq(priceHistory.kind, "purchase"))).orderBy(desc(priceHistory.date), desc(priceHistory.id)).limit(1);
    await tx.update(items).set({
      lastPurchaseRate: last?.rate ?? null, lastPurchaseDate: last?.date ?? null, lastPurchaseVendorId: last?.vendorId ?? null, landedCost: last?.rate ?? null,
    }).where(eq(items.id, it.id));
  }
  const vis = await tx.select().from(vendorItems).where(and(eq(vendorItems.vendorId, bill.vendorId), inArray(vendorItems.itemId, itemIds)));
  for (const vi of vis) {
    if (vi.lastDate !== bill.invoiceDate) continue;
    const [last] = await tx.select({ rate: priceHistory.rate, date: priceHistory.date }).from(priceHistory)
      .where(and(eq(priceHistory.itemId, vi.itemId), eq(priceHistory.kind, "purchase"), eq(priceHistory.vendorId, bill.vendorId)))
      .orderBy(desc(priceHistory.date), desc(priceHistory.id)).limit(1);
    await tx.update(vendorItems).set({ lastRate: last?.rate ?? null, lastDate: last?.date ?? null }).where(eq(vendorItems.id, vi.id));
  }
}

function billNotes(v: TallyVoucher): string {
  const parts = [`Entered in Tally as ${v.type || "Purchase"} ${v.number || ""}`.trim()];
  if (v.referenceDate) parts.push(`supplier bill dated ${v.referenceDate}`);
  return `${parts.join(", ")}${v.narration ? `. ${v.narration}` : ""}`.slice(0, 2000);
}

async function cancelBill(ctx: PullCtx, bill: Bill, label: string, why: string) {
  const K: PullDocKey = "purchases";
  if (ctx.dryRun) {
    planned(ctx, { entityType: "purchase_invoice", entityId: bill.id, label, action: "pull_cancel", amount: Number(bill.total), detail: `Bill ${why}` });
    bump(ctx, K, "cancelled");
    return;
  }
  await ctx.db.transaction(async (tx) => {
    const lines = await billLinesOf(tx, bill.id);
    if (bill.status === "posted") await reverseBillEffects(tx, bill, lines);
    await tx.update(purchaseInvoices).set({ status: "cancelled" }).where(eq(purchaseInvoices.id, bill.id));
  });
  await audit(ctx.db, null, "cancel", "purchase_invoice", bill.id, { source: "tally", reason: why, invoiceNo: bill.invoiceNo, total: bill.total });
  bump(ctx, K, "cancelled");
  if (Number(bill.paidAmount) > EPS) {
    pullFail(ctx, K, "purchase_invoice", bill.id, label, `This bill was ${why}, but ${money(bill.paidAmount)} is recorded as paid against it. Check the payments and debit notes for it in Tally`, "warning");
  }
}

async function processBill(ctx: PullCtx, v: TallyVoucher) {
  const K: PullDocKey = "purchases";
  const label = billLabel(v);
  const link = await linkByGuid(ctx.db, "purchase_invoice", v.guid);
  let bill = link ? await billById(ctx.db, link.entityId) : null;
  if (v.cancelled) {
    // a bill cancelled in Tally before the CRM ever saw it is simply not brought in
    if (bill && bill.status !== "cancelled") await cancelBill(ctx, bill, label, "cancelled in Tally");
    else if (bill) bump(ctx, K, "unchanged");
    return;
  }
  if (!v.date) return void pullFail(ctx, K, "purchase_invoice", bill?.id ?? null, label, "This bill has no date in Tally, so it was not brought in", "warning");
  const vendor = await resolveParty(ctx, "vendor", { name: v.party, gstin: v.partyGstin, state: v.partyState });
  if (!vendor.id && !vendor.created) return void pullFail(ctx, K, "purchase_invoice", bill?.id ?? null, label, "This bill has no party ledger in Tally, so it was not brought in", "warning");
  const invoiceNo = (v.reference || v.number).trim().slice(0, 60);
  if (!invoiceNo) return void pullFail(ctx, K, "purchase_invoice", null, label, "This bill has neither a supplier bill number nor a voucher number in Tally", "warning");

  // the same bill entered in the CRM too: take it over (unless another Tally voucher already owns it)
  let adopt = false;
  if (!bill && vendor.id) {
    const same = await billByNo(ctx.db, vendor.id, invoiceNo);
    if (same) {
      const other = await linkOf(ctx.db, "purchase_invoice", same.id);
      if (other?.tallyGuid && other.tallyGuid !== guid120(v.guid) && same.status !== "cancelled") {
        return void pullFail(ctx, K, "purchase_invoice", same.id, label,
          `Bill ${same.invoiceNo} from this vendor is already in the CRM from another Tally voucher, so this one was skipped. Check Tally for a duplicate bill`, "warning");
      }
      bill = same;
      adopt = true;
    }
  }

  const doc = await buildDoc(ctx, v, -1);
  if (!doc) return void pullFail(ctx, K, "purchase_invoice", bill?.id ?? null, label, "This bill has no lines or amounts in Tally, so it was not brought in", "warning");
  if (!vendor.id) {
    // dry run with a vendor that a real run would add first
    planned(ctx, { entityType: "purchase_invoice", entityId: bill?.id ?? null, label, action: bill ? "pull_update" : "pull_create", amount: doc.total, detail: "A vendor new to the CRM would be added first" });
    bump(ctx, K, bill ? "updated" : "created");
    return;
  }
  if (!ctx.dryRun && doc.lines.some((l) => l.itemId == null)) {
    return void pullFail(ctx, K, "purchase_invoice", bill?.id ?? null, label, "A stock item on this bill could not be found or added in the CRM", "warning");
  }
  const vendorId = vendor.id;
  const [vrow] = await ctx.db.select({ terms: vendors.paymentTermsDays }).from(vendors).where(eq(vendors.id, vendorId));
  const dueDate = addDays(v.date, creditDays(v) ?? Number(vrow?.terms ?? 30));
  // a bill the CRM made against a PO keeps that PO when Tally does not name one
  const purchaseOrderId = (await poMentioned(ctx.db, vendorId, v)) ?? (bill && bill.source !== "tally" ? bill.purchaseOrderId : null);
  const generalId = await generalItemId(ctx, false);
  const header = { vendorId, invoiceNo, invoiceDate: v.date, dueDate, purchaseOrderId, subtotal: doc.subtotal, taxAmount: doc.taxAmount, total: doc.total };
  const linkValues = { entityType: "purchase_invoice", tallyName: v.party, tallyGuid: v.guid, tallyVoucherNo: v.number, alterId: v.alterId };

  if (!bill) {
    if (ctx.dryRun) {
      planned(ctx, { entityType: "purchase_invoice", entityId: null, label, action: "pull_create", amount: doc.total, detail: "New bill in Tally" });
      bump(ctx, K, "created");
      return;
    }
    const id = await ctx.db.transaction(async (tx) => {
      const [row] = await tx.insert(purchaseInvoices).values({ ...header, status: "posted", source: "tally", notes: billNotes(v) }).returning();
      const lines = await insertBillLines(tx, row.id, doc.lines, await mapPoLines(tx, purchaseOrderId, doc.lines));
      await applyBillEffects(tx, row, lines, generalId);
      await savePulledLink(asDb(tx), { ...linkValues, entityId: row.id });
      return row.id;
    });
    await audit(ctx.db, null, "create", "purchase_invoice", id, { source: "tally", guid: v.guid, voucher: v.number, invoiceNo, total: doc.total, purchaseOrderId });
    bump(ctx, K, "created");
    return;
  }

  const prev: Bill = bill;
  // a changed vendor or number must not collide with another bill (unique vendor + number)
  if (prev.vendorId !== vendorId || lc(prev.invoiceNo) !== lc(invoiceNo)) {
    const clash = await billByNo(ctx.db, vendorId, invoiceNo);
    if (clash && clash.id !== prev.id) {
      return void pullFail(ctx, K, "purchase_invoice", prev.id, label, `Bill ${invoiceNo} from this vendor is already in the CRM as another bill, so this change was not brought in`, "warning");
    }
  }
  const oldLines = await billLinesOf(ctx.db, prev.id);
  // an accounting-mode bill in Tally has no items: keep the CRM's item lines when they add up to the same value
  const keepLines = v.items.length === 0 && oldLines.length > 0 && Math.abs(round2(oldLines.reduce((s, l) => s + Number(l.amount), 0)) - doc.subtotal) <= 1;
  const linesSame = keepLines || sameBillLines(oldLines, doc.lines);
  const headerSame = prev.vendorId === vendorId && prev.invoiceNo === invoiceNo && prev.invoiceDate === v.date && prev.dueDate === dueDate
    && (prev.purchaseOrderId ?? null) === purchaseOrderId && near(prev.subtotal, doc.subtotal) && near(prev.taxAmount, doc.taxAmount) && near(prev.total, doc.total);
  const ours = prev.source === "tally" && link?.tallyGuid === guid120(v.guid) && link.entityId === prev.id;

  if (headerSame && linesSame && prev.status === "posted") {
    if (ours) {
      if (!ctx.dryRun && link && link.alterId !== String(v.alterId)) await savePulledLink(ctx.db, { ...linkValues, entityId: prev.id });
      bump(ctx, K, "unchanged");
      return;
    }
    // the same bill was entered in the CRM too: link it and make it read-only, its posting effects are already right
    if (ctx.dryRun) {
      planned(ctx, { entityType: "purchase_invoice", entityId: prev.id, label, action: "pull_update", amount: doc.total, detail: "Also entered in the CRM; it would be linked to Tally and become read-only" });
      bump(ctx, K, "updated");
      return;
    }
    await ctx.db.transaction(async (tx) => {
      await tx.update(purchaseInvoices).set({ source: "tally" }).where(eq(purchaseInvoices.id, prev.id));
      await savePulledLink(asDb(tx), { ...linkValues, entityId: prev.id });
    });
    await audit(ctx.db, null, "update", "purchase_invoice", prev.id, { source: "tally", linked: true, guid: v.guid, voucher: v.number });
    bump(ctx, K, "updated");
    return;
  }

  if (ctx.dryRun) {
    planned(ctx, {
      entityType: "purchase_invoice", entityId: prev.id, label, action: "pull_update", amount: doc.total,
      detail: adopt ? "Also entered in the CRM; it would take Tally's figures and become read-only" : prev.status === "cancelled" ? "Active again in Tally" : "Changed in Tally",
    });
    bump(ctx, K, "updated");
    return;
  }
  await ctx.db.transaction(async (tx) => {
    if (prev.status === "posted") await reverseBillEffects(tx, prev, oldLines);
    const [row] = await tx.update(purchaseInvoices).set({ ...header, status: "posted", source: "tally" }).where(eq(purchaseInvoices.id, prev.id)).returning();
    let lines = oldLines;
    if (!keepLines) {
      await tx.delete(purchaseInvoiceLines).where(eq(purchaseInvoiceLines.invoiceId, prev.id));
      lines = await insertBillLines(tx, prev.id, doc.lines, await mapPoLines(tx, purchaseOrderId, doc.lines));
    }
    await applyBillEffects(tx, row, lines, generalId);
    await savePulledLink(asDb(tx), { ...linkValues, entityId: prev.id });
  });
  await audit(ctx.db, null, "update", "purchase_invoice", prev.id, {
    source: "tally", guid: v.guid, voucher: v.number, invoiceNo, total: doc.total, before: { total: prev.total, status: prev.status, invoiceNo: prev.invoiceNo },
    ...(adopt ? { linked: true } : {}),
  });
  bump(ctx, K, "updated");
}

/** Purchase bills from Tally (counts key "purchases"). */
export async function pullPurchases(ctx: PullCtx): Promise<void> {
  const K: PullDocKey = "purchases";
  const list = await readVouchers(ctx, K, PURCHASES_COLLECTION, "purchase", "Purchase bills");
  if (!list) return;
  const { seen, complete } = await eachVoucher(ctx, K, "purchase_invoice", list, billLabel, (v) => processBill(ctx, v));
  if (ctx.scope !== "full" || !complete) return;
  // deleted in Tally: bills brought in from Tally, dated in the window, whose voucher did not come back
  const rows = await ctx.db.select({ bill: purchaseInvoices, guid: tallyLinks.tallyGuid }).from(purchaseInvoices)
    .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "purchase_invoice"), eq(tallyLinks.entityId, purchaseInvoices.id)))
    .where(and(eq(purchaseInvoices.source, "tally"), ne(purchaseInvoices.status, "cancelled"),
      gte(purchaseInvoices.invoiceDate, ctx.cfg.startDate), lte(purchaseInvoices.invoiceDate, ctx.today)))
    .orderBy(asc(purchaseInvoices.id));
  for (const r of rows) {
    if (!r.guid || seen.has(r.guid)) continue;
    if (timeUp(ctx)) break;
    const label = `Bill ${r.bill.invoiceNo}`;
    await guarded(ctx, K, "purchase_invoice", r.bill.id, label, () => cancelBill(ctx, r.bill, label, "deleted in Tally"));
  }
}

// ================================================================ debit notes

const noteLabel = (v: TallyVoucher) => `Debit note ${v.number || "(no number)"} for ${v.party || "unknown party"}`;

async function noteById(db: Exec, id: number): Promise<Note | null> {
  const [n] = await db.select().from(purchaseReturns).where(eq(purchaseReturns.id, id)).limit(1);
  return n ?? null;
}

const noteLinesOf = (db: Exec, id: number) => db.select().from(purchaseReturnLines).where(eq(purchaseReturnLines.returnId, id)).orderBy(asc(purchaseReturnLines.id));

const sameNoteLines = (a: NoteLine[], b: DocLine[]) => a.length === b.length && a.every((x, i) =>
  x.itemId === b[i].itemId && near(x.qty, b[i].qty) && near(x.rate, b[i].rate) && near(x.gstRate, b[i].gstRate) && near(x.amount, b[i].amount));

/** The bill line each debit note line goes back against (same item, first match). */
async function mapBillLines(db: Exec, billId: number | null, lines: DocLine[]): Promise<(number | null)[]> {
  if (!billId) return lines.map(() => null);
  const bl = await billLinesOf(db, billId);
  return lines.map((l) => (l.general || l.itemId == null ? null : bl.find((b) => b.itemId === l.itemId)?.id ?? null));
}

async function insertNoteLines(tx: Tx, returnId: number, lines: DocLine[], billLineIds: (number | null)[]) {
  if (!lines.length) return;
  await tx.insert(purchaseReturnLines).values(lines.map((l, i) => ({
    returnId, itemId: l.itemId as number, purchaseInvoiceLineId: billLineIds[i] ?? null, qty: l.qty, rate: l.rate, gstRate: l.gstRate, amount: l.amount,
  })));
}

/** Rule 14 adjustment: up to the note total and the bill balance; paidAmount and adjustedAmount go up together. */
async function applyNoteAdjust(tx: Tx, noteId: number, billId: number | null, wanted: number, total: number): Promise<{ amount: number; invoiceNo: string | null }> {
  if (!billId || !(wanted > EPS)) return { amount: 0, invoiceNo: null };
  const [pi] = await tx.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, billId)).for("update");
  if (!pi || pi.status !== "posted") return { amount: 0, invoiceNo: null };
  const amount = round2(Math.min(wanted, total, Math.max(0, Number(pi.total) - Number(pi.paidAmount))));
  if (amount <= EPS) return { amount: 0, invoiceNo: pi.invoiceNo };
  await tx.update(purchaseReturns).set({ adjustedAmount: amount }).where(eq(purchaseReturns.id, noteId));
  await tx.update(purchaseInvoices).set({ paidAmount: round2(Number(pi.paidAmount) + amount) }).where(eq(purchaseInvoices.id, billId));
  return { amount, invoiceNo: pi.invoiceNo };
}

/** Undoes a note's adjustment (against its own bill) before it changes or is cancelled. */
async function reverseNoteAdjust(tx: Tx, noteId: number) {
  const [n] = await tx.select().from(purchaseReturns).where(eq(purchaseReturns.id, noteId)).for("update");
  if (!n || !(Number(n.adjustedAmount) > EPS)) return;
  if (n.purchaseInvoiceId) {
    const [pi] = await tx.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, n.purchaseInvoiceId)).for("update");
    if (pi) await tx.update(purchaseInvoices).set({ paidAmount: round2(Math.max(0, Number(pi.paidAmount) - Number(n.adjustedAmount))) }).where(eq(purchaseInvoices.id, pi.id));
  }
  await tx.update(purchaseReturns).set({ adjustedAmount: 0 }).where(eq(purchaseReturns.id, noteId));
}

async function auditAdjust(ctx: PullCtx, noteId: number, number: string, billId: number | null, adj: { amount: number; invoiceNo: string | null }) {
  if (!billId || adj.amount <= EPS) return;
  // the debit note page lists "adjust" entries as its adjustment history
  await audit(ctx.db, null, "adjust", "purchase_return", noteId, { source: "tally", purchaseInvoiceId: billId, invoiceNo: adj.invoiceNo, amount: adj.amount });
  await audit(ctx.db, null, "debit_adjust", "purchase_invoice", billId, { source: "tally", returnId: noteId, number, amount: adj.amount });
}

async function cancelNote(ctx: PullCtx, note: Note, label: string, why: string) {
  const K: PullDocKey = "debitNotes";
  if (ctx.dryRun) {
    planned(ctx, { entityType: "purchase_return", entityId: note.id, label, action: "pull_cancel", amount: Number(note.total), detail: `Debit note ${why}` });
    bump(ctx, K, "cancelled");
    return;
  }
  await ctx.db.transaction(async (tx) => {
    await reverseNoteAdjust(tx, note.id);
    await tx.update(purchaseReturns).set({ status: "cancelled" }).where(eq(purchaseReturns.id, note.id));
  });
  await audit(ctx.db, null, "cancel", "purchase_return", note.id, { source: "tally", reason: why, number: note.number, total: note.total });
  bump(ctx, K, "cancelled");
}

async function processDebitNote(ctx: PullCtx, v: TallyVoucher) {
  const K: PullDocKey = "debitNotes";
  const label = noteLabel(v);
  const link = await linkByGuid(ctx.db, "purchase_return", v.guid);
  let note = link ? await noteById(ctx.db, link.entityId) : null;
  if (v.cancelled) {
    if (note && note.status !== "cancelled") await cancelNote(ctx, note, label, "cancelled in Tally");
    else if (note) bump(ctx, K, "unchanged");
    return;
  }
  if (!v.date) return void pullFail(ctx, K, "purchase_return", note?.id ?? null, label, "This debit note has no date in Tally, so it was not brought in", "warning");
  const vendor = await resolveParty(ctx, "vendor", { name: v.party, gstin: v.partyGstin, state: v.partyState });
  if (!vendor.id && !vendor.created) return void pullFail(ctx, K, "purchase_return", note?.id ?? null, label, "This debit note has no party ledger in Tally, so it was not brought in", "warning");
  const number = (v.number.trim() || `TALLY-DN-${v.masterId || v.alterId || v.guid.slice(-8)}`).slice(0, 40);

  let adopt = false;
  if (!note && vendor.id) {
    const [same] = await ctx.db.select().from(purchaseReturns).where(eq(purchaseReturns.number, number)).limit(1);
    if (same) {
      const other = await linkOf(ctx.db, "purchase_return", same.id);
      if (same.vendorId !== vendor.id || (other?.tallyGuid && other.tallyGuid !== guid120(v.guid) && same.status !== "cancelled")) {
        return void pullFail(ctx, K, "purchase_return", same.id, label,
          `Debit note number ${number} is already used in the CRM by another debit note, so this one was not brought in. Give it a different number in Tally`, "warning");
      }
      note = same;
      adopt = true;
    }
  }

  const doc = await buildDoc(ctx, v, 1);
  if (!doc) return void pullFail(ctx, K, "purchase_return", note?.id ?? null, label, "This debit note has no lines or amounts in Tally, so it was not brought in", "warning");
  if (!vendor.id) {
    planned(ctx, { entityType: "purchase_return", entityId: note?.id ?? null, label, action: note ? "pull_update" : "pull_create", amount: doc.total, detail: "A vendor new to the CRM would be added first" });
    bump(ctx, K, note ? "updated" : "created");
    return;
  }
  if (!ctx.dryRun && doc.lines.some((l) => l.itemId == null)) {
    return void pullFail(ctx, K, "purchase_return", note?.id ?? null, label, "A stock item on this debit note could not be found or added in the CRM", "warning");
  }
  const vendorId = vendor.id;

  // which bill it is against: bill-wise Agst Ref (adjusted), else a bill named in the reference (linked only, "on account")
  let billId: number | null = null, wanted = 0;
  const otherBills: string[] = [];
  for (const ref of agstRefs(partyLineOf(v))) {
    const b = await findVendorBill(ctx.db, vendorId, ref.name);
    if (!b) continue;
    if (billId == null) billId = b.id;
    if (b.id === billId) wanted = round2(wanted + ref.amount);
    else otherBills.push(b.invoiceNo);
  }
  if (billId == null && v.reference) billId = (await findVendorBill(ctx.db, vendorId, v.reference))?.id ?? null;
  const reason = (v.narration || "Debit note entered in Tally").slice(0, 1000);
  const head = { vendorId, number, purchaseInvoiceId: billId, date: v.date, reason, subtotal: doc.subtotal, taxAmount: doc.taxAmount, total: doc.total };
  const linkValues = { entityType: "purchase_return", tallyName: v.party, tallyGuid: v.guid, tallyVoucherNo: v.number, alterId: v.alterId };
  const warnOthers = () => {
    if (otherBills.length) pullFail(ctx, K, "purchase_return", null, label, `Only the first bill is adjusted in the CRM; the part against ${otherBills.join(", ")} stays on the vendor's account`, "warning");
  };

  if (!note) {
    if (ctx.dryRun) {
      planned(ctx, { entityType: "purchase_return", entityId: null, label, action: "pull_create", amount: doc.total, detail: billId ? "New debit note in Tally, against a vendor bill" : "New debit note in Tally" });
      bump(ctx, K, "created");
      if (!billId) bump(ctx, K, "unlinked");
      return;
    }
    const res = await ctx.db.transaction(async (tx) => {
      const [row] = await tx.insert(purchaseReturns).values({ ...head, status: "posted", source: "tally", adjustedAmount: 0 }).returning({ id: purchaseReturns.id });
      await insertNoteLines(tx, row.id, doc.lines, await mapBillLines(tx, billId, doc.lines));
      const adj = await applyNoteAdjust(tx, row.id, billId, wanted, doc.total);
      await savePulledLink(asDb(tx), { ...linkValues, entityId: row.id });
      return { id: row.id, adj };
    });
    await audit(ctx.db, null, "create", "purchase_return", res.id, { source: "tally", guid: v.guid, voucher: v.number, total: doc.total, purchaseInvoiceId: billId });
    await auditAdjust(ctx, res.id, number, billId, res.adj);
    bump(ctx, K, "created");
    if (!billId) bump(ctx, K, "unlinked");
    warnOthers();
    return;
  }

  const prev: Note = note;
  const oldLines = await noteLinesOf(ctx.db, prev.id);
  const keepLines = v.items.length === 0 && oldLines.length > 0 && Math.abs(round2(oldLines.reduce((s, l) => s + Number(l.amount), 0)) - doc.subtotal) <= 1;
  const linesSame = keepLines || sameNoteLines(oldLines, doc.lines);
  // what the adjustment would be after undoing the current one
  let wantAdj = 0;
  if (billId && wanted > EPS) {
    const b = await billById(ctx.db, billId);
    if (b?.status === "posted") {
      const room = Math.max(0, Number(b.total) - Number(b.paidAmount) + (prev.purchaseInvoiceId === billId ? Number(prev.adjustedAmount) : 0));
      wantAdj = round2(Math.min(wanted, doc.total, room));
    }
  }
  const headSame = prev.vendorId === vendorId && prev.number === number && (prev.purchaseInvoiceId ?? null) === billId && prev.date === v.date
    && (prev.reason ?? null) === reason && near(prev.subtotal, doc.subtotal) && near(prev.taxAmount, doc.taxAmount) && near(prev.total, doc.total)
    && near(prev.adjustedAmount, wantAdj) && prev.status === "posted";
  const ours = prev.source === "tally" && link?.tallyGuid === guid120(v.guid) && link.entityId === prev.id;
  if (headSame && linesSame && ours) {
    if (!ctx.dryRun && link && link.alterId !== String(v.alterId)) await savePulledLink(ctx.db, { ...linkValues, entityId: prev.id });
    bump(ctx, K, "unchanged");
    return;
  }
  if (ctx.dryRun) {
    planned(ctx, { entityType: "purchase_return", entityId: prev.id, label, action: "pull_update", amount: doc.total, detail: adopt ? "Also entered in the CRM; it would take Tally's figures and become read-only" : "Changed in Tally" });
    bump(ctx, K, "updated");
    return;
  }
  const adj = await ctx.db.transaction(async (tx) => {
    await reverseNoteAdjust(tx, prev.id);
    await tx.update(purchaseReturns).set({ ...head, status: "posted", source: "tally" }).where(eq(purchaseReturns.id, prev.id));
    if (!keepLines) {
      await tx.delete(purchaseReturnLines).where(eq(purchaseReturnLines.returnId, prev.id));
      await insertNoteLines(tx, prev.id, doc.lines, await mapBillLines(tx, billId, doc.lines));
    }
    const a = await applyNoteAdjust(tx, prev.id, billId, wanted, doc.total);
    await savePulledLink(asDb(tx), { ...linkValues, entityId: prev.id });
    return a;
  });
  await audit(ctx.db, null, "update", "purchase_return", prev.id, {
    source: "tally", guid: v.guid, voucher: v.number, total: doc.total, before: { total: prev.total, adjustedAmount: prev.adjustedAmount, status: prev.status },
    ...(adopt ? { linked: true } : {}),
  });
  if (!near(adj.amount, prev.purchaseInvoiceId === billId ? prev.adjustedAmount : 0)) await auditAdjust(ctx, prev.id, number, billId, adj);
  bump(ctx, K, "updated");
  warnOthers();
}

/** Debit notes (returns to vendors) from Tally (counts key "debitNotes"). */
export async function pullDebitNotes(ctx: PullCtx): Promise<void> {
  const K: PullDocKey = "debitNotes";
  const list = await readVouchers(ctx, K, DEBIT_NOTES_COLLECTION, "debit_note", "Debit notes");
  if (!list) return;
  const { seen, complete } = await eachVoucher(ctx, K, "purchase_return", list, noteLabel, (v) => processDebitNote(ctx, v));
  if (ctx.scope !== "full" || !complete) return;
  const rows = await ctx.db.select({ note: purchaseReturns, guid: tallyLinks.tallyGuid }).from(purchaseReturns)
    .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "purchase_return"), eq(tallyLinks.entityId, purchaseReturns.id)))
    .where(and(eq(purchaseReturns.source, "tally"), ne(purchaseReturns.status, "cancelled"),
      gte(purchaseReturns.date, ctx.cfg.startDate), lte(purchaseReturns.date, ctx.today)))
    .orderBy(asc(purchaseReturns.id));
  for (const r of rows) {
    if (!r.guid || seen.has(r.guid)) continue;
    if (timeUp(ctx)) break;
    const label = `Debit note ${r.note.number}`;
    await guarded(ctx, K, "purchase_return", r.note.id, label, () => cancelNote(ctx, r.note, label, "deleted in Tally"));
  }
}

// ================================================================ vendor payments

type PayRow = { vendorId: number; purchaseInvoiceId: number | null; amount: number; date: string; mode: string; reference: string; notes: string; ledger: string };
type Existing = { p: Payment; alterId: string | null };

/** CRM rows of one Tally payment voucher (vendor payments only; receipts share the "payment" link type). */
const existingPayments = (db: Exec, guid: string): Promise<Existing[]> =>
  db.select({ p: payments, alterId: tallyLinks.alterId }).from(tallyLinks).innerJoin(payments, eq(payments.id, tallyLinks.entityId))
    .where(and(eq(tallyLinks.entityType, "payment"), eq(tallyLinks.tallyGuid, guid120(guid)), eq(payments.direction, "out")))
    .orderBy(asc(payments.id));

const payKey = (r: { vendorId: number | null; purchaseInvoiceId: number | null; amount: number; date: string; mode: string; reference: string | null }) =>
  `${r.vendorId ?? 0}|${r.purchaseInvoiceId ?? 0}|${round2(Number(r.amount)).toFixed(2)}|${r.date}|${r.mode}|${r.reference ?? ""}`;

/**
 * The vendor a debited ledger stands for, or null when it is not a vendor. A known vendor (link, GSTIN, name) counts;
 * an unknown ledger kept bill by bill that is not a customer is a Sundry Creditor the masters pull has not brought in
 * yet, so it is added like resolveParty does. Anything else (expenses, salaries, taxes, bank charges) is not a vendor.
 */
async function vendorForLedger(ctx: PullCtx, v: TallyVoucher, l: VoucherLedgerLine): Promise<{ id: number | null } | null> {
  const isParty = lc(l.ledger) === lc(v.party);
  const p = { name: l.ledger, gstin: isParty ? v.partyGstin : null, state: isParty ? v.partyState : null };
  const known = await resolveParty(ctx, "vendor", p, { create: false });
  if (known.id) return { id: known.id };
  if (!l.bills.length || (await isCustomerLedger(ctx, l.ledger))) return null;
  const made = await resolveParty(ctx, "vendor", p);
  return made.id || made.created ? { id: made.id } : null;
}

/** Takes the rows of a payment out again: bill paidAmount down, links and rows deleted. */
async function reversePayments(tx: Tx, rows: Payment[]) {
  for (const p of rows) {
    if (p.purchaseInvoiceId) {
      const [pi] = await tx.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, p.purchaseInvoiceId)).for("update");
      if (pi) await tx.update(purchaseInvoices).set({ paidAmount: round2(Math.max(0, Number(pi.paidAmount) - Number(p.amount))) }).where(eq(purchaseInvoices.id, pi.id));
    }
    await tx.delete(tallyLinks).where(and(eq(tallyLinks.entityType, "payment"), eq(tallyLinks.entityId, p.id)));
    await tx.delete(payments).where(eq(payments.id, p.id));
  }
}

async function cancelPayments(ctx: PullCtx, rows: Existing[], label: string, why: string) {
  const K: PullDocKey = "payments";
  const total = round2(rows.reduce((s, r) => s + Number(r.p.amount), 0));
  if (ctx.dryRun) {
    planned(ctx, { entityType: "payment", entityId: rows[0]?.p.id ?? null, label, action: "pull_cancel", amount: total, detail: `Payment ${why}` });
    bump(ctx, K, "cancelled");
    return;
  }
  await ctx.db.transaction((tx) => reversePayments(tx, rows.map((r) => r.p)));
  for (const r of rows) {
    await audit(ctx.db, null, "cancel", "payment", r.p.id, { source: "tally", reason: why, direction: "out", amount: r.p.amount, purchaseInvoiceId: r.p.purchaseInvoiceId, reference: r.p.reference });
  }
  bump(ctx, K, "cancelled");
}

async function processPayment(ctx: PullCtx, v: TallyVoucher) {
  const K: PullDocKey = "payments";
  const existing = await existingPayments(ctx.db, v.guid);
  const label = `Payment ${v.number || "(no number)"}${v.party ? ` (${v.party})` : ""}`;
  if (v.cancelled) {
    if (existing.length) await cancelPayments(ctx, existing, label, "cancelled in Tally");
    return;
  }
  // the paid party is debited (Tally sign: negative)
  const parts: { line: VoucherLedgerLine; vendorId: number | null }[] = [];
  for (const l of v.ledgers) {
    if (!(l.amount < 0)) continue;
    const r = await vendorForLedger(ctx, v, l);
    if (r) parts.push({ line: l, vendorId: r.id });
  }
  if (!parts.length) {
    // not a vendor payment (expense, salary, tax, transfer): skipped without a message
    if (existing.length) await cancelPayments(ctx, existing, label, "changed in Tally to a payment that is not to a vendor");
    return;
  }
  const vLabel = `Payment ${v.number || "(no number)"} to ${parts.map((x) => x.line.ledger).join(", ")}`;
  if (!v.date) return void pullFail(ctx, K, "payment", null, vLabel, "This payment has no date in Tally, so it was not brought in", "warning");
  const total = round2(parts.reduce((s, x) => s - x.line.amount, 0));
  if (parts.some((x) => x.vendorId == null)) {
    // dry run with a vendor that a real run would add first
    planned(ctx, { entityType: "payment", entityId: null, label: vLabel, action: "pull_create", amount: total, detail: "New vendor payment in Tally (new vendor)" });
    bump(ctx, K, "created");
    return;
  }

  const mode = v.ledgers.some((l) => l.amount > 0 && /\bcash\b/i.test(l.ledger)) ? "cash" : "bank";
  const reference = (v.number ? `Tally ${v.number}` : "Tally payment").slice(0, 80);
  const notes = `Entered in Tally${v.narration ? `: ${v.narration}` : ""}`.slice(0, 1000);
  // balance available per bill as if this voucher's current CRM rows were taken out first
  const before = new Map<number, number>();
  for (const e of existing) if (e.p.purchaseInvoiceId) before.set(e.p.purchaseInvoiceId, round2((before.get(e.p.purchaseInvoiceId) ?? 0) + Number(e.p.amount)));
  const room = new Map<number, number>();
  const rows: PayRow[] = [];
  const notesForUser: string[] = [];
  for (const part of parts) {
    const vendorId = part.vendorId as number;
    let left = round2(-part.line.amount);
    const perBill = new Map<number, number>();
    for (const ref of agstRefs(part.line)) {
      if (left <= EPS) break;
      const b = await findVendorBill(ctx.db, vendorId, ref.name);
      if (!b || b.status !== "posted") { notesForUser.push(`${money(ref.amount)} against ${ref.name}, which is not a posted bill of this vendor in the CRM, is kept on account`); continue; }
      if (!room.has(b.id)) room.set(b.id, Math.max(0, round2(Number(b.total) - Number(b.paidAmount) + (before.get(b.id) ?? 0))));
      const amt = round2(Math.min(ref.amount, left, room.get(b.id) ?? 0));
      if (amt < ref.amount - EPS && amt < left - EPS) notesForUser.push(`${money(round2(ref.amount - amt))} against ${b.invoiceNo} is more than its balance and is kept on account`);
      if (amt <= EPS) continue;
      room.set(b.id, round2((room.get(b.id) ?? 0) - amt));
      perBill.set(b.id, round2((perBill.get(b.id) ?? 0) + amt));
      left = round2(left - amt);
    }
    for (const [billId, amount] of perBill) rows.push({ vendorId, purchaseInvoiceId: billId, amount, date: v.date, mode, reference, notes, ledger: part.line.ledger });
    if (left > EPS) rows.push({ vendorId, purchaseInvoiceId: null, amount: left, date: v.date, mode, reference, notes, ledger: part.line.ledger });
  }

  const a = existing.map((e) => payKey(e.p)).sort(), b = rows.map(payKey).sort();
  if (existing.length && a.length === b.length && a.every((x, i) => x === b[i])) {
    if (!ctx.dryRun) {
      for (const e of existing) if (e.alterId !== String(v.alterId)) {
        await savePulledLink(ctx.db, { entityType: "payment", entityId: e.p.id, tallyGuid: v.guid, tallyVoucherNo: v.number, tallyName: parts[0].line.ledger, alterId: v.alterId });
      }
    }
    bump(ctx, K, "unchanged");
    return;
  }
  const onAccountOnly = rows.every((r) => r.purchaseInvoiceId == null);
  if (ctx.dryRun) {
    planned(ctx, {
      entityType: "payment", entityId: existing[0]?.p.id ?? null, label: vLabel, action: existing.length ? "pull_update" : "pull_create", amount: total,
      detail: existing.length ? "Changed in Tally" : onAccountOnly ? "New vendor payment in Tally, on account" : "New vendor payment in Tally, against vendor bills",
    });
    bump(ctx, K, existing.length ? "updated" : "created");
    if (onAccountOnly) bump(ctx, K, "unlinked");
    return;
  }
  const ids = await ctx.db.transaction(async (tx) => {
    await reversePayments(tx, existing.map((e) => e.p));
    const out: number[] = [];
    for (const r of rows) {
      const [p] = await tx.insert(payments).values({
        direction: "out", vendorId: r.vendorId, purchaseInvoiceId: r.purchaseInvoiceId, amount: r.amount, date: r.date, mode: r.mode,
        reference: r.reference, notes: r.notes, source: "tally",
      }).returning({ id: payments.id });
      if (r.purchaseInvoiceId) {
        const [pi] = await tx.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, r.purchaseInvoiceId)).for("update");
        if (pi) await tx.update(purchaseInvoices).set({ paidAmount: round2(Number(pi.paidAmount) + r.amount) }).where(eq(purchaseInvoices.id, pi.id));
      }
      await savePulledLink(asDb(tx), { entityType: "payment", entityId: p.id, tallyGuid: v.guid, tallyVoucherNo: v.number, tallyName: r.ledger, alterId: v.alterId });
      out.push(p.id);
    }
    return out;
  });
  for (const e of existing) await audit(ctx.db, null, "cancel", "payment", e.p.id, { source: "tally", reason: "changed in Tally", amount: e.p.amount, purchaseInvoiceId: e.p.purchaseInvoiceId });
  for (const [i, id] of ids.entries()) {
    await audit(ctx.db, null, "create", "payment", id, { source: "tally", direction: "out", guid: v.guid, voucher: v.number, amount: rows[i].amount, purchaseInvoiceId: rows[i].purchaseInvoiceId, mode });
  }
  bump(ctx, K, existing.length ? "updated" : "created");
  if (onAccountOnly) bump(ctx, K, "unlinked");
  for (const n of [...new Set(notesForUser)]) pullFail(ctx, K, "payment", ids[0] ?? null, vLabel, n, "warning");
}

/** Vendor payments from Tally (counts key "payments"). Payments to ledgers that are not vendors are skipped. */
export async function pullVendorPayments(ctx: PullCtx): Promise<void> {
  const K: PullDocKey = "payments";
  const list = await readVouchers(ctx, K, VENDOR_PAYMENTS_COLLECTION, "payment", "Vendor payments");
  if (!list) return;
  const label = (v: TallyVoucher) => `Payment ${v.number || "(no number)"}${v.party ? ` (${v.party})` : ""}`;
  const { seen, complete } = await eachVoucher(ctx, K, "payment", list, label, (v) => processPayment(ctx, v));
  if (ctx.scope !== "full" || !complete) return;
  const rows = await ctx.db.select({ p: payments, guid: tallyLinks.tallyGuid, alterId: tallyLinks.alterId }).from(payments)
    .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "payment"), eq(tallyLinks.entityId, payments.id)))
    .where(and(eq(payments.source, "tally"), eq(payments.direction, "out"), gte(payments.date, ctx.cfg.startDate), lte(payments.date, ctx.today)))
    .orderBy(asc(payments.id));
  const gone = new Map<string, Existing[]>();
  for (const r of rows) {
    if (!r.guid || seen.has(r.guid)) continue;
    gone.set(r.guid, [...(gone.get(r.guid) ?? []), { p: r.p, alterId: r.alterId }]);
  }
  for (const group of gone.values()) {
    if (timeUp(ctx)) break;
    const l = `Payment ${group[0].p.reference ?? ""}`.trim();
    await guarded(ctx, K, "payment", group[0].p.id, l, () => cancelPayments(ctx, group, l, "deleted in Tally"));
  }
}
