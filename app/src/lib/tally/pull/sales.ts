/**
 * Pull sales invoices and credit notes from Tally (v6 one-way sync, decided 16 Dec 2026). Maintainer: Sirah Digital.
 *
 * Invoices are made in Tally. Each sales voucher becomes (or updates) a CRM sales invoice with source "tally":
 *   - found by its Tally GUID (tally_links), else by the same invoice number (the same invoice typed in the CRM before
 *     the switch: it is linked and Tally owns it from then on), else created. A number already used by an unrelated
 *     CRM invoice is skipped with a warning (invoice numbers are unique).
 *   - header: number, dates (due = bill-wise credit days, else the customer's credit days), subtotal, GST and total.
 *     paidAmount stays as the CRM has it (receipts own it); the status follows from it (invoiceStatusFor).
 *   - lines: one per stock item (item invoices) or one per sales ledger (accounting invoices).
 *   - linked to a CRM sales order of the same customer when the voucher reference or narration names the order number
 *     or the customer's PO number; else it waits on /integrations/tally/unlinked. AMC invoices are tied to a billing
 *     period when the narration names the contract and that period is not billed yet. A link the CRM already has is
 *     never replaced.
 *   - the side effects of a CRM invoice except stock: price history, items.lastSaleRate/Date and order line invoiced
 *     quantities. Stock levels come from Tally's closing stock (pull/stock.ts), so no stock movement is written here.
 *   - edited in Tally (ALTERID changed): header and lines follow. Cancelled in Tally: cancelled here (a warning when
 *     payments exist). In "full" scope an invoice brought in from Tally that is gone from Tally is cancelled too.
 *
 * Credit notes become posted customer returns (sales_returns, source "tally", restock off because stock comes from
 * Tally). A credit note counts against the customer's outstanding exactly like a posted CRM credit note (lib/billing:
 * net due = invoices - unadjusted credit notes - advances). When its bill-wise "Agst Ref" names a CRM invoice of the
 * same customer, it is tied to that invoice (and its order / project) and adjusted against it up to the invoice's
 * outstanding, the same as Tally's bill-wise allocation and the CRM's own "Adjust against invoice"
 * (sales_returns.adjustedAmount and sales_invoices.paidAmount move together).
 */
import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  amcContracts, customers, items, priceHistory, salesInvoiceLines, salesInvoices, salesOrderLines, salesOrders, salesReturnLines,
  salesReturns, tallyLinks,
} from "@/db/schema";
import { audit } from "@/lib/audit";
import { billingSchedule, parseLegacyAmcChargeLine } from "@/lib/amc";
import { refreshNextBillingDate } from "@/lib/amc-billing";
import { OPEN_INVOICE_STATUSES, invoiceStatusFor } from "@/lib/billing";
import { addDays, money, round2 } from "@/lib/format";
import type { Tx } from "@/lib/orders";
import { resolveItem, resolveParty } from "./resolve";
import {
  TallyConnectionError, bump, exportOrWarn, lc, linkByGuid, linkOf, planned, pullFail, raiseWatermark, savePulledLink, timeUp, watermark,
  type PullCtx, type PullDocKey,
} from "./types";
import { isRoundOffLedger, isTaxLedger, parseVouchers, voucherExportRequest, type TallyVoucher, type VoucherLedgerLine } from "./voucher";

/** Collection ids of the export requests (the demo simulator routes on them, see sim-sales.ts). */
export const SALES_COLLECTION = "LBE Pull Sales";
export const CREDIT_NOTE_COLLECTION = "LBE Pull Credit Notes";

// ================================================================ reading a voucher (pure, unit tested)

export type PulledLine = {
  /** Tally stock item name (item invoices), null for a ledger line */
  item: string | null;
  description: string;
  qty: number;
  uom: string;
  rate: number;
  /** taxable value of the line */
  amount: number;
  gstRate: number;
  hsn: string;
  /** GST rate Tally sent on the line, if any */
  lineRate: number | null;
};

export type PulledDoc = {
  subtotal: number;
  taxAmount: number;
  /** round off ledger (kept inside total; the CRM has no round-off column) */
  roundOff: number;
  total: number;
  lines: PulledLine[];
  /** bill-wise credit period on the party line, in days */
  creditDays: number | null;
  /** bill-wise "Agst Ref" allocations on the party line (credit notes: the invoices they reduce) */
  againstRefs: { name: string; amount: number }[];
  /** true when the voucher has stock item lines */
  itemMode: boolean;
};

export const GST_SLABS = [0, 5, 12, 18, 28] as const;

/** The nearest GST slab (0, 5, 12, 18, 28) to a computed rate. */
export function snapGst(rate: number): number {
  if (!Number.isFinite(rate)) return 18;
  return GST_SLABS.reduce<number>((best, s) => (Math.abs(s - rate) < Math.abs(best - rate) ? s : best), 18);
}

const isSlab = (r: number | null | undefined): r is number => r != null && (GST_SLABS as readonly number[]).includes(r);
const sumOf = <T>(rows: T[], f: (r: T) => number) => round2(rows.reduce((s, r) => s + f(r), 0));

/**
 * True for a GST / tax ledger line. isTaxLedger alone also matches sales ledgers named after their GST rate
 * ("Sales GST 18%", "GST Sales"), so a name with sale / purchase / return in it counts as tax only when it also says
 * output, input, payable, receivable or "tax on" ("Output CGST on Sales").
 */
export function isTaxLine(name: string): boolean {
  if (!isTaxLedger(name)) return false;
  return !/\b(sales?|purchases?|returns?)\b/i.test(name) || /\b(output|input|payable|receivable)\b|\btax on\b/i.test(name);
}

/** The party line of a voucher: the ledger named as party, else the line flagged ISPARTYLEDGER. */
function partyLineOf(v: TallyVoucher): VoucherLedgerLine | null {
  return v.ledgers.find((l) => v.party && lc(l.ledger) === lc(v.party)) ?? v.ledgers.find((l) => l.isParty) ?? null;
}

/**
 * Reads a sales invoice or credit note voucher into CRM figures. Amounts are turned to the party's side: on a sales
 * invoice the party is debited (negative in Tally) and sales / tax lines are credits; on a credit note it is the other
 * way round, so both come out positive here.
 */
export function readTradeVoucher(v: TallyVoucher, kind: "sales" | "credit_note"): PulledDoc {
  const party = partyLineOf(v);
  const s = party && party.amount !== 0 ? (party.amount < 0 ? 1 : -1) : kind === "sales" ? 1 : -1;
  const rest = v.ledgers.filter((l) => l !== party);
  const tax = rest.filter((l) => isTaxLine(l.ledger));
  const round = rest.filter((l) => !isTaxLine(l.ledger) && isRoundOffLedger(l.ledger));
  const other = rest.filter((l) => !isTaxLine(l.ledger) && !isRoundOffLedger(l.ledger));
  const taxAmount = sumOf(tax, (l) => l.amount * s);
  const roundOff = sumOf(round, (l) => l.amount * s);
  let total = round2(v.total);
  const narration = v.narration.replace(/\s+/g, " ").trim();

  const ledgerLine = (l: VoucherLedgerLine, single: boolean): PulledLine => {
    const amount = round2(l.amount * s);
    return { item: null, description: (single && narration ? narration : l.ledger).slice(0, 2000), qty: 1, uom: "Nos", rate: amount, amount, gstRate: 0, hsn: "", lineRate: null };
  };

  const itemMode = v.items.length > 0;
  let lines: PulledLine[];
  if (itemMode) {
    const itemLines: PulledLine[] = v.items.map((i) => {
      const amount = round2(i.amount);
      const qty = i.qty > 0 ? i.qty : 1;
      // keep Tally's rate when it explains the amount; a discounted line gets the effective rate
      const rate = i.qty > 0 && i.rate > 0 && Math.abs(round2(i.qty * i.rate) - amount) <= 0.01 ? i.rate : round2(amount / qty);
      return { item: i.item, description: i.item.slice(0, 2000), qty, uom: i.uom || "Nos", rate, amount, gstRate: 0, hsn: i.hsn, lineRate: i.gstRate };
    });
    const allocLedgers = new Set(v.items.map((i) => lc(i.ledger)).filter(Boolean));
    let extra = other.filter((l) => !allocLedgers.has(lc(l.ledger)));
    const itemsSum = sumOf(itemLines, (l) => l.amount);
    const extraSum = sumOf(extra, (l) => l.amount * s);
    // some exports repeat the sales ledger beside the items: drop the extra lines when only the items add up to the total
    if (total > 0 && extra.length && Math.abs(itemsSum + extraSum + taxAmount + roundOff - total) > 1 && Math.abs(itemsSum + taxAmount + roundOff - total) <= 1) extra = [];
    lines = [...itemLines, ...extra.map((l) => ledgerLine(l, false))];
  } else {
    lines = other.map((l) => ledgerLine(l, other.length === 1));
  }
  if (!lines.length && total > 0) {
    const amount = round2(total - taxAmount - roundOff);
    lines = [{ item: null, description: (narration || (kind === "sales" ? "Sales" : "Sales return")).slice(0, 2000), qty: 1, uom: "Nos", rate: amount, amount, gstRate: 0, hsn: "", lineRate: null }];
  }
  const subtotal = sumOf(lines, (l) => l.amount);
  if (!(total > 0)) total = round2(subtotal + taxAmount + roundOff);
  const derived = subtotal > 0 && taxAmount > 0 ? snapGst((taxAmount / subtotal) * 100) : 0;
  for (const l of lines) l.gstRate = isSlab(l.lineRate) ? l.lineRate : derived;

  const bills = party?.bills ?? [];
  return {
    subtotal, taxAmount, roundOff, total, lines, itemMode,
    creditDays: bills.find((b) => b.creditDays != null)?.creditDays ?? null,
    againstRefs: bills.filter((b) => /agst/i.test(b.type) && b.name.trim()).map((b) => ({ name: b.name.trim(), amount: round2(b.amount) })),
  };
}

/** True when `token` appears in `text` as a whole token (not inside a longer word or number). Case-insensitive. */
export function mentions(text: string, token: string | null | undefined, minLength = 3): boolean {
  const needle = String(token ?? "").trim().toLowerCase();
  if (needle.length < minLength) return false;
  const hay = text.toLowerCase();
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    const before = i === 0 ? "" : hay[i - 1];
    const after = hay[i + needle.length] ?? "";
    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return true;
  }
  return false;
}

/** Notes kept on a pulled document: the Tally reference and narration. */
function notesOf(v: TallyVoucher): string | null {
  const parts = [v.reference.trim() && `Reference: ${v.reference.trim()}`, v.narration.trim()].filter(Boolean);
  return parts.length ? parts.join("\n").slice(0, 4000) : null;
}

// ================================================================ links to orders and AMC periods

type OrderHit = { id: number; number: string; projectId: number | null };

/**
 * The CRM sales order of this customer that the text names: the order number first, else the customer's PO number
 * (at least 4 characters). Cancelled orders are ignored; two different orders with the same PO number link nothing.
 */
export async function findOrderFor(db: Pick<DB, "select">, customerId: number, text: string): Promise<OrderHit | null> {
  if (!text.trim()) return null;
  const orders = await db.select({ id: salesOrders.id, number: salesOrders.number, po: salesOrders.customerPoNumber, projectId: salesOrders.projectId })
    .from(salesOrders).where(and(eq(salesOrders.customerId, customerId), ne(salesOrders.status, "cancelled"))).orderBy(desc(salesOrders.id));
  const byNumber = orders.filter((o) => mentions(text, o.number)).sort((a, b) => b.number.length - a.number.length);
  if (byNumber.length) return byNumber[0];
  const byPo = orders.filter((o) => mentions(text, o.po, 4));
  return byPo.length === 1 ? byPo[0] : null;
}

/**
 * AMC contract and billing period an invoice bills, when the text names exactly one contract of this customer and the
 * period (from an "AMC charges: <number>, <from> to <to>" line, else the period holding the invoice date) has no live
 * invoice yet. Anything less certain links nothing.
 */
export async function findAmcPeriodFor(db: Pick<DB, "select">, customerId: number, text: string, invoiceDate: string, exceptInvoiceId: number | null): Promise<{ contractId: number; periodIndex: number } | null> {
  if (!/amc/i.test(text)) return null;
  const ks = await db.select().from(amcContracts).where(and(eq(amcContracts.customerId, customerId), ne(amcContracts.status, "cancelled")));
  const hits = ks.filter((k) => mentions(text, k.number));
  if (hits.length !== 1) return null;
  const k = hits[0];
  const periods = billingSchedule(k.startDate, k.endDate, Number(k.value), k.billingFrequency);
  const legacy = text.split(/\r?\n/).map((l) => parseLegacyAmcChargeLine(l)).find((x) => x && x.contractNumber === k.number);
  const per = (legacy ? periods.find((p) => p.from === legacy.from && p.to === legacy.to) : undefined)
    ?? periods.find((p) => p.from <= invoiceDate && invoiceDate <= p.to);
  if (!per) return null;
  const [taken] = await db.select({ id: salesInvoices.id }).from(salesInvoices).where(and(
    eq(salesInvoices.amcContractId, k.id), eq(salesInvoices.amcPeriodIndex, per.index), ne(salesInvoices.status, "cancelled"),
    exceptInvoiceId ? ne(salesInvoices.id, exceptInvoiceId) : undefined,
  )).limit(1);
  return taken ? null : { contractId: k.id, periodIndex: per.index };
}

// ================================================================ invoice side effects (no stock)

type InvoiceRow = typeof salesInvoices.$inferSelect;
type InvLine = { id?: number; orderLineId: number | null; itemId: number | null; description: string; qty: number; rate: number; gstRate: number; amount: number };

const lineSig = (lines: Pick<InvLine, "itemId" | "description" | "qty" | "rate" | "gstRate" | "amount">[]) =>
  JSON.stringify(lines.map((l) => [l.itemId ?? null, l.description, round2(Number(l.qty)), round2(Number(l.rate)), round2(Number(l.gstRate)), round2(Number(l.amount))]));

/** Rule 6 without stock: sale price history, items.lastSaleRate/Date and invoiced qty of lines already tied to order lines. */
async function applyLineEffects(tx: Tx, inv: { id: number; customerId: number; invoiceDate: string }, lines: InvLine[]) {
  for (const l of lines) {
    if (l.orderLineId) await tx.update(salesOrderLines).set({ invoicedQty: sql`${salesOrderLines.invoicedQty} + ${Number(l.qty)}` }).where(eq(salesOrderLines.id, l.orderLineId));
    if (!l.itemId) continue;
    await tx.insert(priceHistory).values({
      itemId: l.itemId, kind: "sale", rate: Number(l.rate), date: inv.invoiceDate, customerId: inv.customerId, refType: "sales_invoice", refId: inv.id, qty: Number(l.qty),
    });
    await tx.update(items).set({ lastSaleRate: Number(l.rate), lastSaleDate: inv.invoiceDate })
      .where(and(eq(items.id, l.itemId), sql`(${items.lastSaleDate} is null or ${items.lastSaleDate} <= ${inv.invoiceDate})`));
  }
}

/** Reverses applyLineEffects (the same steps as cancelling an invoice in the CRM). */
async function undoLineEffects(tx: Tx, invoiceId: number, lines: InvLine[], wasLive: boolean) {
  if (wasLive) {
    for (const l of lines) {
      if (l.orderLineId) await tx.update(salesOrderLines).set({ invoicedQty: sql`greatest(0, ${salesOrderLines.invoicedQty} - ${Number(l.qty)})` }).where(eq(salesOrderLines.id, l.orderLineId));
    }
  }
  await tx.delete(priceHistory).where(and(eq(priceHistory.refType, "sales_invoice"), eq(priceHistory.refId, invoiceId)));
  const itemIds = [...new Set(lines.map((l) => l.itemId).filter((v): v is number => v != null))];
  for (const itemId of itemIds) {
    const [last] = await tx.select({ rate: priceHistory.rate, date: priceHistory.date }).from(priceHistory)
      .where(and(eq(priceHistory.itemId, itemId), eq(priceHistory.kind, "sale"))).orderBy(desc(priceHistory.date), desc(priceHistory.id)).limit(1);
    await tx.update(items).set({ lastSaleRate: last?.rate ?? null, lastSaleDate: last?.date ?? null }).where(eq(items.id, itemId));
  }
}

/**
 * Ties an invoice's item lines that are not tied yet to the order's lines with the same item (the first with qty left
 * to invoice, else the first with that item) and raises those order lines' invoiced qty. Returns how many lines were
 * tied. Call inside a transaction, only for a live (not cancelled) invoice.
 */
export async function tieLinesToOrder(tx: Tx, invoiceId: number, orderId: number): Promise<number> {
  const lines = await tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId)).orderBy(asc(salesInvoiceLines.id));
  const open = lines.filter((l) => !l.orderLineId && l.itemId);
  if (!open.length) return 0;
  const ols = await tx.select().from(salesOrderLines)
    .where(and(eq(salesOrderLines.orderId, orderId), ne(salesOrderLines.deliveryStatus, "cancelled"))).orderBy(asc(salesOrderLines.sortOrder), asc(salesOrderLines.id));
  const left = new Map(ols.map((o) => [o.id, round2(Number(o.qty) - Number(o.invoicedQty))]));
  let tied = 0;
  for (const l of open) {
    const same = ols.filter((o) => o.itemId === l.itemId);
    const ol = same.find((o) => (left.get(o.id) ?? 0) > 1e-6) ?? same[0];
    if (!ol) continue;
    await tx.update(salesInvoiceLines).set({ orderLineId: ol.id }).where(eq(salesInvoiceLines.id, l.id));
    await tx.update(salesOrderLines).set({ invoicedQty: sql`${salesOrderLines.invoicedQty} + ${Number(l.qty)}` }).where(eq(salesOrderLines.id, ol.id));
    left.set(ol.id, round2((left.get(ol.id) ?? 0) - Number(l.qty)));
    tied++;
  }
  return tied;
}

// ================================================================ sales invoices

const SI: PullDocKey = "salesInvoices";

/** Sales vouchers from Tally into CRM sales invoices (see the file comment). */
export async function pullSalesInvoices(ctx: PullCtx): Promise<void> {
  if (ctx.cfg.startDate > ctx.today) return;
  const res = await exportOrWarn(ctx, SI, "Sales invoices", voucherExportRequest({
    company: ctx.cfg.company, collectionId: SALES_COLLECTION, family: "sales", fromIso: ctx.cfg.startDate, toIso: ctx.today, alterIdAbove: watermark(ctx, SI),
  }));
  if (!res) return;
  const vouchers = parseVouchers(res.root).sort((a, b) => a.alterId - b.alterId);
  const seen = new Set(vouchers.map((v) => v.guid.slice(0, 120)));
  let stopped = false;
  for (const v of vouchers) {
    if (timeUp(ctx)) { stopped = true; break; }
    bump(ctx, SI, "read");
    try {
      await pullOneInvoice(ctx, v);
    } catch (e) {
      if (e instanceof TallyConnectionError) throw e;
      console.error("[tally] sales invoice failed", e);
      pullFail(ctx, SI, "sales_invoice", null, invoiceLabel(v), "Could not be brought in because of an unexpected error. It is tried again on the next full sync");
    }
    raiseWatermark(ctx, SI, v.alterId);
  }
  if (ctx.scope === "full" && !stopped) await cancelMissingInvoices(ctx, seen, vouchers.length);
}

const invoiceLabel = (v: TallyVoucher) => `Sales invoice ${v.number || "(no number)"}${v.party ? ` for ${v.party}` : ""}`;

async function pullOneInvoice(ctx: PullCtx, v: TallyVoucher): Promise<void> {
  const db = ctx.db;
  const label = invoiceLabel(v);
  let link = await linkByGuid(db, "sales_invoice", v.guid);
  let inv: InvoiceRow | null = null;
  if (link) {
    [inv] = await db.select().from(salesInvoices).where(eq(salesInvoices.id, link.entityId)).limit(1);
    inv ??= null;
    if (!inv) {
      // the CRM copy is gone: forget the link and bring the voucher in again
      if (!ctx.dryRun) await db.delete(tallyLinks).where(eq(tallyLinks.id, link.id));
      link = null;
    }
  }
  // same ALTERID = not edited in Tally (unless the CRM copy was cancelled as deleted and the voucher is back)
  const revived = inv?.status === "cancelled" && !v.cancelled;
  if (inv && link && !revived && v.alterId > 0 && link.alterId === String(v.alterId)) { bump(ctx, SI, "unchanged"); return; }
  if (!v.date) { pullFail(ctx, SI, "sales_invoice", inv?.id ?? null, label, "This voucher has no date in Tally, so it was skipped", "warning"); return; }
  const number = v.number.trim().slice(0, 40);
  if (!number) { pullFail(ctx, SI, "sales_invoice", inv?.id ?? null, label, "This voucher has no number in Tally, so it was skipped. Give it a voucher number in Tally", "warning"); return; }

  // the customer (a cancelled voucher never adds a new customer)
  const party = await resolveParty(ctx, "customer", { name: v.party, gstin: v.partyGstin, state: v.partyState }, { create: !v.cancelled });
  if (!party.id && !party.created && !inv) {
    if (!v.cancelled) pullFail(ctx, SI, "sales_invoice", null, label, "This voucher has no party ledger in Tally, so it was skipped", "warning");
    return;
  }
  const customerId = party.id ?? (party.created ? null : inv?.customerId ?? null);

  // the same invoice typed in the CRM before the switch: link it instead of adding a second copy
  let adopted = false;
  if (!inv) {
    const [same] = await db.select().from(salesInvoices).where(eq(salesInvoices.number, number)).limit(1);
    if (same) {
      const other = await linkOf(db, "sales_invoice", same.id);
      const otherVoucher = other?.hash === "pulled" && !!other.tallyGuid && other.tallyGuid !== v.guid.slice(0, 120);
      if (otherVoucher || customerId == null || same.customerId !== customerId) {
        if (!v.cancelled) {
          pullFail(ctx, SI, "sales_invoice", same.id, label,
            `Invoice number ${number} is already used in the CRM by ${otherVoucher ? "another Tally invoice" : "an invoice of a different customer"}, so this one was skipped. Correct the number in Tally`, "warning");
        }
        return;
      }
      inv = same;
      adopted = true;
    }
  }

  if (v.cancelled) {
    if (!inv) return;
    if (inv.status === "cancelled") {
      if (!ctx.dryRun) await savePulledLink(db, { entityType: "sales_invoice", entityId: inv.id, tallyGuid: v.guid, tallyVoucherNo: number, tallyName: v.party, alterId: v.alterId });
      bump(ctx, SI, "unchanged");
      return;
    }
    await cancelInvoiceCopy(ctx, inv, "Cancelled in Tally", { guid: v.guid, number, party: v.party, alterId: v.alterId });
    return;
  }

  const doc = readTradeVoucher(v, "sales");
  const [cust] = customerId ? await db.select({ terms: customers.paymentTermsDays }).from(customers).where(eq(customers.id, customerId)) : [];
  const dueDate = doc.creditDays != null ? addDays(v.date, doc.creditDays)
    : inv && inv.invoiceDate === v.date ? inv.dueDate : addDays(v.date, Number(cust?.terms ?? 30));

  const newLines: InvLine[] = [];
  for (const l of doc.lines) {
    const itemId = l.item ? (await resolveItem(ctx, { name: l.item, hsn: l.hsn, gstRate: l.lineRate, uom: l.uom })).id : null;
    newLines.push({ orderLineId: null, itemId, description: l.description || "Item", qty: l.qty, rate: l.rate, gstRate: l.gstRate, amount: l.amount });
  }

  // order / AMC link: keep the one the CRM has (unless the customer changed), else look in the reference and narration
  const sameCustomer = !inv || inv.customerId === customerId;
  let orderId = sameCustomer ? inv?.orderId ?? null : null;
  let projectId = sameCustomer ? inv?.projectId ?? null : null;
  let amcContractId = sameCustomer ? inv?.amcContractId ?? null : null;
  let amcPeriodIndex = sameCustomer ? inv?.amcPeriodIndex ?? null : null;
  const text = [v.reference, v.narration].filter(Boolean).join("\n");
  if (!orderId && !amcContractId && customerId) {
    const o = await findOrderFor(db, customerId, text);
    if (o) { orderId = o.id; projectId = projectId ?? o.projectId; }
    else {
      const a = await findAmcPeriodFor(db, customerId, text, v.date, inv?.id ?? null);
      if (a) { amcContractId = a.contractId; amcPeriodIndex = a.periodIndex; }
    }
  }
  const unlinked = !orderId && !amcContractId;

  let finalNumber = number;
  if (inv && inv.number !== number) {
    const [clash] = await db.select({ id: salesInvoices.id }).from(salesInvoices).where(and(eq(salesInvoices.number, number), ne(salesInvoices.id, inv.id))).limit(1);
    if (clash) {
      finalNumber = inv.number;
      pullFail(ctx, SI, "sales_invoice", inv.id, label, `The number was changed in Tally to ${number}, which another CRM invoice already uses. The CRM copy keeps ${inv.number}`, "warning");
    }
  }

  const paid = Number(inv?.paidAmount ?? 0);
  const header = {
    number: finalNumber, customerId: customerId ?? 0, orderId, projectId, invoiceDate: v.date, dueDate,
    subtotal: doc.subtotal, taxAmount: doc.taxAmount, total: doc.total, status: invoiceStatusFor(doc.total, paid, "issued"),
    notes: notesOf(v) ?? inv?.notes ?? null, amcContractId, amcPeriodIndex: amcContractId ? amcPeriodIndex : null, source: "tally" as const,
  };

  // ---------------------------------------------------------- new invoice
  if (!inv) {
    if (ctx.dryRun) {
      planned(ctx, { entityType: "sales_invoice", entityId: null, label, action: "pull_create", amount: doc.total, detail: unlinked ? "New in Tally, not linked to an order" : "New in Tally" });
      bump(ctx, SI, "created");
      if (unlinked) bump(ctx, SI, "unlinked");
      return;
    }
    if (!customerId) { pullFail(ctx, SI, "sales_invoice", null, label, "The customer could not be found or added", "error"); return; }
    const id = await db.transaction(async (tx) => {
      const [row] = await tx.insert(salesInvoices).values({ ...header, customerId, paidAmount: 0 }).returning({ id: salesInvoices.id });
      const inserted = newLines.length ? await tx.insert(salesInvoiceLines).values(newLines.map((l) => ({ ...l, invoiceId: row.id }))).returning() : [];
      await applyLineEffects(tx, { id: row.id, customerId, invoiceDate: v.date! }, inserted);
      if (orderId) await tieLinesToOrder(tx, row.id, orderId);
      if (amcContractId) await refreshNextBillingDate(tx, amcContractId);
      await savePulledLink(tx as unknown as DB, { entityType: "sales_invoice", entityId: row.id, tallyGuid: v.guid, tallyVoucherNo: number, tallyName: v.party, alterId: v.alterId });
      return row.id;
    });
    await audit(db, null, "create", "sales_invoice", id, { source: "tally", number, total: doc.total, guid: v.guid, orderId, amcContractId, lines: newLines.length });
    bump(ctx, SI, "created");
    if (unlinked) bump(ctx, SI, "unlinked");
    return;
  }

  // ---------------------------------------------------------- existing CRM copy: compare
  const oldLines = await db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, inv.id)).orderBy(asc(salesInvoiceLines.id));
  // an accounting invoice in Tally has only ledger lines: keep the CRM's item lines when they add up to the same value
  const keepCrmLines = !doc.itemMode && oldLines.some((l) => l.itemId != null) && Math.abs(sumOf(oldLines, (l) => Number(l.amount)) - doc.subtotal) <= 1;
  const replaceLines = !keepCrmLines && lineSig(oldLines) !== lineSig(newLines);
  const changed: string[] = [];
  const cmp = (field: keyof typeof header, a: unknown, b: unknown) => {
    const same = typeof a === "number" || typeof b === "number" ? Math.abs(Number(a ?? 0) - Number(b ?? 0)) < 0.005 : (a ?? null) === (b ?? null);
    if (!same) changed.push(field);
  };
  for (const f of Object.keys(header) as (keyof typeof header)[]) cmp(f, inv[f], header[f]);
  if (replaceLines) changed.push("lines");
  if (!changed.length) {
    if (!ctx.dryRun) await savePulledLink(db, { entityType: "sales_invoice", entityId: inv.id, tallyGuid: v.guid, tallyVoucherNo: number, tallyName: v.party, alterId: v.alterId });
    bump(ctx, SI, "unchanged");
    return;
  }
  if (ctx.dryRun) {
    planned(ctx, {
      entityType: "sales_invoice", entityId: inv.id, label, action: "pull_update", amount: doc.total,
      detail: adopted ? "Already typed in the CRM with the same number: it would be linked to Tally" : `Changed in Tally: ${changed.join(", ")}`,
    });
    bump(ctx, SI, "updated");
    if (unlinked) bump(ctx, SI, "unlinked");
    return;
  }
  const invId = inv.id;
  const before = inv;
  await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, invId)).for("update");
    const curLines = await tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invId));
    const wasLive = cur.status !== "cancelled";
    const custId = customerId ?? cur.customerId;
    const orderChanged = (cur.orderId ?? null) !== (orderId ?? null);
    const status = invoiceStatusFor(doc.total, Number(cur.paidAmount), "issued");
    if (replaceLines || orderChanged || !wasLive || cur.customerId !== custId || cur.invoiceDate !== v.date) {
      // redo the side effects from scratch: simplest way to stay right when lines, order, customer or date change
      await undoLineEffects(tx, invId, curLines, wasLive);
      let lines: InvLine[] = curLines;
      if (replaceLines) {
        await tx.delete(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invId));
        lines = newLines.length ? await tx.insert(salesInvoiceLines).values(newLines.map((l) => ({ ...l, invoiceId: invId }))).returning() : [];
      } else if (orderChanged) {
        // lines tied to the old order's lines are untied (their invoiced qty was given back above)
        await tx.update(salesInvoiceLines).set({ orderLineId: null }).where(eq(salesInvoiceLines.invoiceId, invId));
        lines = curLines.map((l) => ({ ...l, orderLineId: null }));
      }
      await applyLineEffects(tx, { id: invId, customerId: custId, invoiceDate: v.date! }, lines);
      if (orderId) await tieLinesToOrder(tx, invId, orderId);
    }
    await tx.update(salesInvoices).set({ ...header, customerId: custId, status }).where(eq(salesInvoices.id, invId));
    for (const k of new Set([cur.amcContractId, amcContractId].filter((x): x is number => x != null))) await refreshNextBillingDate(tx, k);
    await savePulledLink(tx as unknown as DB, { entityType: "sales_invoice", entityId: invId, tallyGuid: v.guid, tallyVoucherNo: number, tallyName: v.party, alterId: v.alterId });
  });
  await audit(db, null, "update", "sales_invoice", invId, {
    source: "tally", number: header.number, guid: v.guid, changed, adopted, total: [Number(before.total), doc.total],
  });
  if (adopted && Math.abs(Number(before.total) - doc.total) > 1) {
    pullFail(ctx, SI, "sales_invoice", invId, label, `This invoice was also typed in the CRM with a different total (${money(Number(before.total))}). It now follows Tally (${money(doc.total)})`, "warning");
  }
  bump(ctx, SI, "updated");
  if (unlinked) bump(ctx, SI, "unlinked");
}

/** Cancels the CRM copy of a Tally invoice (cancelled or deleted in Tally). Payments stay; a warning says so. */
async function cancelInvoiceCopy(ctx: PullCtx, inv: InvoiceRow, why: string, v: { guid: string; number: string; party: string; alterId: number } | null) {
  const label = `Sales invoice ${inv.number}`;
  if (ctx.dryRun) {
    planned(ctx, { entityType: "sales_invoice", entityId: inv.id, label, action: "pull_cancel", amount: Number(inv.total), detail: why });
    bump(ctx, SI, "cancelled");
    return;
  }
  await ctx.db.transaction(async (tx) => {
    const [cur] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, inv.id)).for("update");
    const lines = await tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, inv.id));
    await undoLineEffects(tx, inv.id, lines, cur.status !== "cancelled");
    await tx.update(salesInvoices).set({ status: "cancelled", source: "tally" }).where(eq(salesInvoices.id, inv.id));
    if (cur.amcContractId) await refreshNextBillingDate(tx, cur.amcContractId);
    if (v) await savePulledLink(tx as unknown as DB, { entityType: "sales_invoice", entityId: inv.id, tallyGuid: v.guid, tallyVoucherNo: v.number, tallyName: v.party, alterId: v.alterId });
  });
  await audit(ctx.db, null, "cancel", "sales_invoice", inv.id, { source: "tally", number: inv.number, reason: why });
  if (Number(inv.paidAmount) > 0.005) {
    pullFail(ctx, SI, "sales_invoice", inv.id, label, `${why}, but ${money(Number(inv.paidAmount))} was already received against it in the CRM. Check where that money belongs`, "warning");
  }
  bump(ctx, SI, "cancelled");
}

/** "full" scope: Tally invoices in the window whose voucher did not come back (deleted in Tally) are cancelled. */
async function cancelMissingInvoices(ctx: PullCtx, seen: Set<string>, returned: number) {
  const rows = await ctx.db.select({ inv: salesInvoices, guid: tallyLinks.tallyGuid }).from(salesInvoices)
    .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "sales_invoice"), eq(tallyLinks.entityId, salesInvoices.id)))
    .where(and(eq(salesInvoices.source, "tally"), ne(salesInvoices.status, "cancelled"), gte(salesInvoices.invoiceDate, ctx.cfg.startDate), lte(salesInvoices.invoiceDate, ctx.today)));
  const gone = rows.filter((r) => r.guid && !seen.has(r.guid));
  if (!gone.length) return;
  if (!returned) {
    // an empty answer is more likely the wrong company or period than every invoice deleted: never cancel on it
    pullFail(ctx, SI, "sales_invoice", null, "Sales invoices", "Tally returned no sales invoices for the period, so the check for invoices deleted in Tally was skipped. Check the company name and start date", "warning");
    return;
  }
  for (const r of gone) {
    if (timeUp(ctx)) return;
    await cancelInvoiceCopy(ctx, r.inv, "Deleted in Tally", null);
  }
}

// ================================================================ credit notes

const CN: PullDocKey = "creditNotes";
type NoteRow = typeof salesReturns.$inferSelect;

/** Credit note vouchers from Tally into posted CRM customer returns (see the file comment). */
export async function pullCreditNotes(ctx: PullCtx): Promise<void> {
  if (ctx.cfg.startDate > ctx.today) return;
  const res = await exportOrWarn(ctx, CN, "Credit notes", voucherExportRequest({
    company: ctx.cfg.company, collectionId: CREDIT_NOTE_COLLECTION, family: "credit_note", fromIso: ctx.cfg.startDate, toIso: ctx.today, alterIdAbove: watermark(ctx, CN),
  }));
  if (!res) return;
  const vouchers = parseVouchers(res.root).sort((a, b) => a.alterId - b.alterId);
  const seen = new Set(vouchers.map((v) => v.guid.slice(0, 120)));
  let stopped = false;
  for (const v of vouchers) {
    if (timeUp(ctx)) { stopped = true; break; }
    bump(ctx, CN, "read");
    try {
      await pullOneNote(ctx, v);
    } catch (e) {
      if (e instanceof TallyConnectionError) throw e;
      console.error("[tally] credit note failed", e);
      pullFail(ctx, CN, "sales_return", null, noteLabel(v), "Could not be brought in because of an unexpected error. It is tried again on the next full sync");
    }
    raiseWatermark(ctx, CN, v.alterId);
  }
  if (ctx.scope === "full" && !stopped) await cancelMissingNotes(ctx, seen, vouchers.length);
}

const noteLabel = (v: TallyVoucher) => `Credit note ${v.number || "(no number)"}${v.party ? ` for ${v.party}` : ""}`;

type AdjustEvent = { invoiceId: number; invoiceNumber: string; amount: number; status: string };

/**
 * Keeps the credit note's adjustment against its invoice equal to what Tally allocates (`want`), capped by the note
 * total and the invoice outstanding. Moves sales_invoices.paidAmount by the difference (reversing an adjustment on an
 * invoice the note no longer names) and returns the note's new adjustedAmount. Call inside a transaction.
 */
async function syncAdjustment(tx: Tx, note: { total: number; adjustedAmount: number; invoiceId: number | null }, target: { invoiceId: number | null; want: number }): Promise<{ adjusted: number; events: AdjustEvent[]; stuck: boolean }> {
  const events: AdjustEvent[] = [];
  let adjusted = round2(note.adjustedAmount);
  const lock = async (id: number) => (await tx.select().from(salesInvoices).where(eq(salesInvoices.id, id)).for("update"))[0];
  const move = async (inv: InvoiceRow, delta: number) => {
    const paid = round2(Math.max(0, Number(inv.paidAmount) + delta));
    const status = invoiceStatusFor(Number(inv.total), paid, inv.status);
    await tx.update(salesInvoices).set({ paidAmount: paid, status }).where(eq(salesInvoices.id, inv.id));
    events.push({ invoiceId: inv.id, invoiceNumber: inv.number, amount: round2(delta), status });
  };
  const live = (inv: InvoiceRow) => (OPEN_INVOICE_STATUSES as readonly string[]).includes(inv.status) || inv.status === "paid";

  if (note.invoiceId && note.invoiceId === target.invoiceId) {
    const inv = await lock(note.invoiceId);
    if (!inv) return { adjusted, events, stuck: false };
    const room = Math.max(0, round2(Number(inv.total) - (Number(inv.paidAmount) - adjusted)));
    let desired = round2(Math.max(0, Math.min(target.want, note.total, room)));
    if (!live(inv)) desired = Math.min(desired, adjusted);
    const delta = round2(desired - adjusted);
    if (Math.abs(delta) >= 0.005) { await move(inv, delta); adjusted = desired; }
    return { adjusted, events, stuck: false };
  }
  if (adjusted >= 0.005) {
    // adjusted in the CRM before Tally owned this note, against invoices we cannot tell: leave it for a person
    if (!note.invoiceId) return { adjusted, events, stuck: true };
    const old = await lock(note.invoiceId);
    if (old) await move(old, -Math.min(adjusted, Number(old.paidAmount)));
    adjusted = 0;
  }
  if (target.invoiceId && target.want > 0.005) {
    const inv = await lock(target.invoiceId);
    if (inv && (OPEN_INVOICE_STATUSES as readonly string[]).includes(inv.status)) {
      const amt = round2(Math.max(0, Math.min(target.want, note.total, Number(inv.total) - Number(inv.paidAmount))));
      if (amt >= 0.005) { await move(inv, amt); adjusted = amt; }
    }
  }
  return { adjusted, events, stuck: false };
}

async function pullOneNote(ctx: PullCtx, v: TallyVoucher): Promise<void> {
  const db = ctx.db;
  const label = noteLabel(v);
  let link = await linkByGuid(db, "sales_return", v.guid);
  let note: NoteRow | null = null;
  if (link) {
    [note] = await db.select().from(salesReturns).where(eq(salesReturns.id, link.entityId)).limit(1);
    note ??= null;
    if (!note) {
      if (!ctx.dryRun) await db.delete(tallyLinks).where(eq(tallyLinks.id, link.id));
      link = null;
    }
  }
  const revived = note?.status === "cancelled" && !v.cancelled;
  if (note && link && !revived && v.alterId > 0 && link.alterId === String(v.alterId)) { bump(ctx, CN, "unchanged"); return; }
  if (!v.date) { pullFail(ctx, CN, "sales_return", note?.id ?? null, label, "This voucher has no date in Tally, so it was skipped", "warning"); return; }
  const number = v.number.trim().slice(0, 40);
  if (!number) { pullFail(ctx, CN, "sales_return", note?.id ?? null, label, "This voucher has no number in Tally, so it was skipped. Give it a voucher number in Tally", "warning"); return; }

  const party = await resolveParty(ctx, "customer", { name: v.party, gstin: v.partyGstin, state: v.partyState }, { create: !v.cancelled });
  if (!party.id && !party.created && !note) {
    if (!v.cancelled) pullFail(ctx, CN, "sales_return", null, label, "This voucher has no party ledger in Tally, so it was skipped", "warning");
    return;
  }
  const customerId = party.id ?? (party.created ? null : note?.customerId ?? null);

  let adopted = false;
  if (!note) {
    const [same] = await db.select().from(salesReturns).where(eq(salesReturns.number, number)).limit(1);
    if (same) {
      const other = await linkOf(db, "sales_return", same.id);
      const otherVoucher = other?.hash === "pulled" && !!other.tallyGuid && other.tallyGuid !== v.guid.slice(0, 120);
      if (otherVoucher || customerId == null || same.customerId !== customerId) {
        if (!v.cancelled) {
          pullFail(ctx, CN, "sales_return", same.id, label,
            `Credit note number ${number} is already used in the CRM by ${otherVoucher ? "another Tally credit note" : "a credit note of a different customer"}, so this one was skipped. Correct the number in Tally`, "warning");
        }
        return;
      }
      note = same;
      adopted = true;
    }
  }

  if (v.cancelled) {
    if (!note) return;
    if (note.status === "cancelled") {
      if (!ctx.dryRun) await savePulledLink(db, { entityType: "sales_return", entityId: note.id, tallyGuid: v.guid, tallyVoucherNo: number, tallyName: v.party, alterId: v.alterId });
      bump(ctx, CN, "unchanged");
      return;
    }
    await cancelNoteCopy(ctx, note, "Cancelled in Tally", { guid: v.guid, number, party: v.party, alterId: v.alterId });
    return;
  }

  const doc = readTradeVoucher(v, "credit_note");
  // the invoice this note reduces: a bill-wise "Agst Ref" (else the reference) naming a CRM invoice of the customer
  const refs = [...doc.againstRefs.map((r) => r.name), v.reference.trim()].filter(Boolean);
  let invoice: { id: number; number: string; orderId: number | null; projectId: number | null } | null = null;
  if (customerId && refs.length) {
    const found = await db.select({ id: salesInvoices.id, number: salesInvoices.number, orderId: salesInvoices.orderId, projectId: salesInvoices.projectId }).from(salesInvoices)
      .where(and(eq(salesInvoices.customerId, customerId), inArray(sql`lower(${salesInvoices.number})`, refs.map(lc)), ne(salesInvoices.status, "cancelled")));
    invoice = refs.map((r) => found.find((f) => lc(f.number) === lc(r))).find((x) => !!x) ?? null;
  }
  const agst = invoice ? doc.againstRefs.filter((r) => lc(r.name) === lc(invoice.number)).reduce((s, r) => s + r.amount, 0) : 0;
  const want = invoice ? round2(Math.min(doc.total, agst > 0 ? agst : doc.total)) : 0;
  const unlinked = !invoice;

  const header = {
    number, customerId: customerId ?? note?.customerId ?? 0, date: v.date,
    salesInvoiceId: invoice?.id ?? null, orderId: invoice ? invoice.orderId : note?.orderId ?? null, projectId: invoice ? invoice.projectId : note?.projectId ?? null,
    subtotal: doc.subtotal, taxAmount: doc.taxAmount, total: doc.total, status: "posted",
    notes: notesOf(v) ?? note?.notes ?? null, source: "tally" as const,
  };
  const newLines: { itemId: number | null; description: string; qty: number; rate: number; gstRate: number; amount: number }[] = [];
  for (const l of doc.lines) {
    const itemId = l.item ? (await resolveItem(ctx, { name: l.item, hsn: l.hsn, gstRate: l.lineRate, uom: l.uom })).id : null;
    newLines.push({ itemId, description: l.description || "Item", qty: l.qty, rate: l.rate, gstRate: l.gstRate, amount: l.amount });
  }
  // stock comes from Tally's closing stock, so a pulled credit note never puts goods back into CRM stock
  const lineRows = (returnId: number) => newLines.map((l) => ({ ...l, returnId, restock: false, costRate: 0 }));

  if (!note) {
    if (ctx.dryRun) {
      planned(ctx, { entityType: "sales_return", entityId: null, label, action: "pull_create", amount: doc.total,
        detail: invoice ? `New in Tally, against invoice ${invoice.number}` : "New in Tally, not tied to an invoice" });
      bump(ctx, CN, "created");
      if (unlinked) bump(ctx, CN, "unlinked");
      return;
    }
    if (!customerId) { pullFail(ctx, CN, "sales_return", null, label, "The customer could not be found or added", "error"); return; }
    const out = await db.transaction(async (tx) => {
      const [row] = await tx.insert(salesReturns).values({ ...header, customerId, reason: "other", adjustedAmount: 0 }).returning({ id: salesReturns.id });
      if (newLines.length) await tx.insert(salesReturnLines).values(lineRows(row.id));
      const adj = await syncAdjustment(tx, { total: doc.total, adjustedAmount: 0, invoiceId: null }, { invoiceId: invoice?.id ?? null, want });
      if (adj.adjusted) await tx.update(salesReturns).set({ adjustedAmount: adj.adjusted }).where(eq(salesReturns.id, row.id));
      await savePulledLink(tx as unknown as DB, { entityType: "sales_return", entityId: row.id, tallyGuid: v.guid, tallyVoucherNo: number, tallyName: v.party, alterId: v.alterId });
      return { id: row.id, events: adj.events };
    });
    await audit(db, null, "create", "sales_return", out.id, { source: "tally", number, total: doc.total, guid: v.guid, invoiceId: invoice?.id ?? null });
    await auditAdjustments(db, out.id, number, out.events);
    bump(ctx, CN, "created");
    if (unlinked) bump(ctx, CN, "unlinked");
    return;
  }

  const oldLines = await db.select().from(salesReturnLines).where(eq(salesReturnLines.returnId, note.id)).orderBy(asc(salesReturnLines.id));
  const keepCrmLines = !doc.itemMode && oldLines.some((l) => l.itemId != null) && Math.abs(sumOf(oldLines, (l) => Number(l.amount)) - doc.subtotal) <= 1;
  const replaceLines = !keepCrmLines && lineSig(oldLines) !== lineSig(newLines);
  const changed: string[] = [];
  for (const f of Object.keys(header) as (keyof typeof header)[]) {
    const a = note[f], b = header[f];
    const same = typeof a === "number" || typeof b === "number" ? Math.abs(Number(a ?? 0) - Number(b ?? 0)) < 0.005 : (a ?? null) === (b ?? null);
    if (!same) changed.push(f);
  }
  if (replaceLines) changed.push("lines");
  if (!changed.length) {
    if (!ctx.dryRun) await savePulledLink(db, { entityType: "sales_return", entityId: note.id, tallyGuid: v.guid, tallyVoucherNo: number, tallyName: v.party, alterId: v.alterId });
    bump(ctx, CN, "unchanged");
    return;
  }
  if (ctx.dryRun) {
    planned(ctx, {
      entityType: "sales_return", entityId: note.id, label, action: "pull_update", amount: doc.total,
      detail: adopted ? "Already typed in the CRM with the same number: it would be linked to Tally" : `Changed in Tally: ${changed.join(", ")}`,
    });
    bump(ctx, CN, "updated");
    if (unlinked) bump(ctx, CN, "unlinked");
    return;
  }
  const noteId = note.id;
  // a CRM credit note adjusted by hand before Tally owned it: its adjustments may be against other invoices, leave them
  const handAdjusted = adopted && Number(note.adjustedAmount) >= 0.005;
  const out = await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(salesReturns).where(eq(salesReturns.id, noteId)).for("update");
    if (replaceLines) {
      await tx.delete(salesReturnLines).where(eq(salesReturnLines.returnId, noteId));
      if (newLines.length) await tx.insert(salesReturnLines).values(lineRows(noteId));
    }
    const adj = handAdjusted
      ? { adjusted: Number(cur.adjustedAmount), events: [] as AdjustEvent[], stuck: true }
      : await syncAdjustment(tx, { total: doc.total, adjustedAmount: Number(cur.adjustedAmount), invoiceId: cur.salesInvoiceId }, { invoiceId: invoice?.id ?? null, want });
    await tx.update(salesReturns).set({ ...header, customerId: customerId ?? cur.customerId, adjustedAmount: adj.adjusted }).where(eq(salesReturns.id, noteId));
    await savePulledLink(tx as unknown as DB, { entityType: "sales_return", entityId: noteId, tallyGuid: v.guid, tallyVoucherNo: number, tallyName: v.party, alterId: v.alterId });
    return adj;
  });
  await audit(db, null, "update", "sales_return", noteId, { source: "tally", number, guid: v.guid, changed, adopted });
  await auditAdjustments(db, noteId, number, out.events);
  if (out.stuck) pullFail(ctx, CN, "sales_return", noteId, label, "This credit note was adjusted against invoices by hand in the CRM before Tally owned it. Check those adjustments", "warning");
  bump(ctx, CN, "updated");
  if (unlinked) bump(ctx, CN, "unlinked");
}

/** Cancels the CRM copy of a Tally credit note and takes its adjustment off the invoice again. */
async function cancelNoteCopy(ctx: PullCtx, note: NoteRow, why: string, v: { guid: string; number: string; party: string; alterId: number } | null) {
  const label = `Credit note ${note.number}`;
  if (ctx.dryRun) {
    planned(ctx, { entityType: "sales_return", entityId: note.id, label, action: "pull_cancel", amount: Number(note.total), detail: why });
    bump(ctx, CN, "cancelled");
    return;
  }
  const adj = await ctx.db.transaction(async (tx) => {
    const [cur] = await tx.select().from(salesReturns).where(eq(salesReturns.id, note.id)).for("update");
    const a = await syncAdjustment(tx, { total: Number(cur.total), adjustedAmount: Number(cur.adjustedAmount), invoiceId: cur.salesInvoiceId }, { invoiceId: cur.salesInvoiceId, want: 0 });
    await tx.update(salesReturns).set({ status: "cancelled", source: "tally", adjustedAmount: a.adjusted }).where(eq(salesReturns.id, note.id));
    if (v) await savePulledLink(tx as unknown as DB, { entityType: "sales_return", entityId: note.id, tallyGuid: v.guid, tallyVoucherNo: v.number, tallyName: v.party, alterId: v.alterId });
    return a;
  });
  await audit(ctx.db, null, "cancel", "sales_return", note.id, { source: "tally", number: note.number, reason: why });
  await auditAdjustments(ctx.db, note.id, note.number, adj.events);
  if (adj.stuck) pullFail(ctx, CN, "sales_return", note.id, label, `${why}. It was adjusted against invoices by hand in the CRM; check those invoices`, "warning");
  bump(ctx, CN, "cancelled");
}

/** The same audit rows the CRM's "Adjust against invoice" writes (the invoice page lists credit_adjust rows as credits). */
async function auditAdjustments(db: DB, returnId: number, number: string, events: AdjustEvent[]) {
  for (const e of events) {
    await audit(db, null, "adjust", "sales_return", returnId, { source: "tally", invoiceId: e.invoiceId, invoiceNumber: e.invoiceNumber, amount: e.amount });
    await audit(db, null, "credit_adjust", "sales_invoice", e.invoiceId, { source: "tally", returnId, number, amount: e.amount, status: e.status });
  }
}

/** "full" scope: Tally credit notes in the window whose voucher did not come back (deleted in Tally) are cancelled. */
async function cancelMissingNotes(ctx: PullCtx, seen: Set<string>, returned: number) {
  const rows = await ctx.db.select({ note: salesReturns, guid: tallyLinks.tallyGuid }).from(salesReturns)
    .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "sales_return"), eq(tallyLinks.entityId, salesReturns.id)))
    .where(and(eq(salesReturns.source, "tally"), ne(salesReturns.status, "cancelled"), gte(salesReturns.date, ctx.cfg.startDate), lte(salesReturns.date, ctx.today)));
  const gone = rows.filter((r) => r.guid && !seen.has(r.guid));
  if (!gone.length) return;
  if (!returned) {
    pullFail(ctx, CN, "sales_return", null, "Credit notes", "Tally returned no credit notes for the period, so the check for credit notes deleted in Tally was skipped. Check the company name and start date", "warning");
    return;
  }
  for (const { note } of gone) {
    if (timeUp(ctx)) return;
    await cancelNoteCopy(ctx, note, "Deleted in Tally", null);
  }
}
