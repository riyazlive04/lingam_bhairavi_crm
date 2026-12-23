/**
 * v6 GST reports: sales billed With GST (tax invoices) and Without GST (bills of supply), side by side.
 * Four views share one date range: sales register, receivables split, payments received and a monthly summary.
 * The roll-ups are pure functions (tested in tests/unit/gst-reports.test.ts); the loaders only fetch rows.
 * Maintainer: Sirah Digital.
 */
import type { CompanyKey } from "./companies";
import "server-only";
import { and, asc, eq, gte, inArray, lte, ne, type SQL } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, items, payments, salesInvoiceLines, salesInvoices } from "@/db/schema";
import { lineHsn, normalizeHsn } from "./hsn";
import { isInterState } from "./tally/xml";
import { AGEING_LABELS, OPEN_INVOICE_STATUSES, ageingBucket, outstandingOf, type Ageing, type InvoiceDocType } from "./billing";
import { daysBetween, round2 } from "./format";

export type GstSide = "with" | "without";
export const sideOf = (docType: string | null | undefined): GstSide => (docType === "bill_of_supply" ? "without" : "with");
const emptyAgeing = (): Ageing => ({ notDue: 0, d0_30: 0, d31_60: 0, d61_90: 0, d90p: 0 });

// ---------------------------------------------------------------- input rows

export type RegisterInvoice = {
  id: number; number: string; docType: string; invoiceDate: string; dueDate: string; status: string;
  customerId: number; customerName: string | null; gstin: string | null;
  subtotal: number; taxAmount: number; total: number; paidAmount: number;
};
export type ReceiptRow = { id: number; date: string; amount: number; mode: string; isAdvance: boolean; salesInvoiceId: number | null; docType: string | null };

// ---------------------------------------------------------------- 1. sales register

export type SideTotals = { count: number; taxable: number; gst: number; total: number; received: number; outstanding: number };
const zeroSide = (): SideTotals => ({ count: 0, taxable: 0, gst: 0, total: 0, received: 0, outstanding: 0 });

/** Totals by With / Without GST. Cancelled invoices are left out of the values. */
export function registerTotals(rows: RegisterInvoice[]): Record<GstSide | "all", SideTotals> {
  const t = { with: zeroSide(), without: zeroSide(), all: zeroSide() };
  for (const r of rows) {
    if (r.status === "cancelled") continue;
    const out = outstandingOf(r.total, r.paidAmount);
    for (const s of [t[sideOf(r.docType)], t.all]) {
      s.count += 1; s.taxable += Number(r.subtotal); s.gst += Number(r.taxAmount); s.total += Number(r.total);
      s.received += Number(r.paidAmount); s.outstanding += out;
    }
  }
  for (const s of Object.values(t)) for (const k of ["taxable", "gst", "total", "received", "outstanding"] as const) s[k] = round2(s[k]);
  return t;
}

// ---------------------------------------------------------------- 2. receivables split

export type ReceivableSplitRow = {
  customerId: number; name: string; with: number; without: number; total: number; overdue: number; maxDaysOverdue: number; invoices: number;
};
export type ReceivablesSplit = { rows: ReceivableSplitRow[]; ageing: Record<GstSide, Ageing>; totals: { with: number; without: number; total: number; overdue: number } };

/** Open invoices only (issued / part paid). Unapplied credit notes and advances are not netted here: see the Receivables tab for net due. */
export function receivablesSplit(open: RegisterInvoice[], today: string): ReceivablesSplit {
  const by = new Map<number, ReceivableSplitRow>();
  const ageing = { with: emptyAgeing(), without: emptyAgeing() };
  for (const r of open) {
    const out = outstandingOf(r.total, r.paidAmount);
    if (out <= 0) continue;
    const side = sideOf(r.docType);
    const days = daysBetween(r.dueDate, today);
    const row = by.get(r.customerId) ?? { customerId: r.customerId, name: r.customerName ?? "-", with: 0, without: 0, total: 0, overdue: 0, maxDaysOverdue: 0, invoices: 0 };
    row[side] += out; row.total += out; row.invoices += 1;
    if (days > 0) { row.overdue += out; row.maxDaysOverdue = Math.max(row.maxDaysOverdue, days); }
    ageing[side][ageingBucket(days)] += out;
    by.set(r.customerId, row);
  }
  const rows = [...by.values()].map((r) => ({ ...r, with: round2(r.with), without: round2(r.without), total: round2(r.total), overdue: round2(r.overdue) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  for (const a of Object.values(ageing)) for (const [k] of AGEING_LABELS) a[k] = round2(a[k]);
  const sum = (k: "with" | "without" | "total" | "overdue") => round2(rows.reduce((s, r) => s + r[k], 0));
  return { rows, ageing, totals: { with: sum("with"), without: sum("without"), total: sum("total"), overdue: sum("overdue") } };
}

// ---------------------------------------------------------------- 3. payments received

export type ReceiptKind = GstSide | "advance";
export const RECEIPT_KIND_LABEL: Record<ReceiptKind, string> = { with: "Against GST bills", without: "Against bills without GST", advance: "Advances / on account" };
export type PaymentsSplit = { byKind: Record<ReceiptKind, number>; byMode: { mode: string; with: number; without: number; advance: number; total: number }[]; total: number; count: number };

/** Customer receipts in the period. A receipt not tied to an invoice (an advance) is shown on its own line. */
export function paymentsSplit(rows: ReceiptRow[]): PaymentsSplit {
  const byKind: Record<ReceiptKind, number> = { with: 0, without: 0, advance: 0 };
  const modes = new Map<string, { mode: string; with: number; without: number; advance: number; total: number }>();
  for (const r of rows) {
    const kind: ReceiptKind = r.salesInvoiceId ? sideOf(r.docType) : "advance";
    const amt = Number(r.amount);
    byKind[kind] += amt;
    const m = modes.get(r.mode) ?? { mode: r.mode, with: 0, without: 0, advance: 0, total: 0 };
    m[kind] += amt; m.total += amt;
    modes.set(r.mode, m);
  }
  for (const k of Object.keys(byKind) as ReceiptKind[]) byKind[k] = round2(byKind[k]);
  const byMode = [...modes.values()].map((m) => ({ mode: m.mode, with: round2(m.with), without: round2(m.without), advance: round2(m.advance), total: round2(m.total) }))
    .sort((a, b) => b.total - a.total);
  return { byKind, byMode, total: round2(byKind.with + byKind.without + byKind.advance), count: rows.length };
}

// ---------------------------------------------------------------- 4. monthly summary

export type MonthRow = {
  month: string; // YYYY-MM
  gstTaxable: number; gstTax: number; gstTotal: number; noGstTotal: number; salesTotal: number;
  receivedWith: number; receivedWithout: number; receivedAdvance: number;
  /** still due today on the invoices raised in this month */
  outstanding: number;
};

/** Month-wise: sales billed that month (by type), money received that month (by what it was against), and what those invoices still owe today. */
export function monthlySummary(invoices: RegisterInvoice[], receipts: ReceiptRow[]): MonthRow[] {
  const by = new Map<string, MonthRow>();
  const get = (m: string) => {
    let r = by.get(m);
    if (!r) { r = { month: m, gstTaxable: 0, gstTax: 0, gstTotal: 0, noGstTotal: 0, salesTotal: 0, receivedWith: 0, receivedWithout: 0, receivedAdvance: 0, outstanding: 0 }; by.set(m, r); }
    return r;
  };
  for (const i of invoices) {
    if (i.status === "cancelled") continue;
    const r = get(i.invoiceDate.slice(0, 7));
    if (sideOf(i.docType) === "with") { r.gstTaxable += Number(i.subtotal); r.gstTax += Number(i.taxAmount); r.gstTotal += Number(i.total); }
    else r.noGstTotal += Number(i.total);
    r.salesTotal += Number(i.total);
    r.outstanding += outstandingOf(i.total, i.paidAmount);
  }
  for (const p of receipts) {
    const r = get(p.date.slice(0, 7));
    const kind: ReceiptKind = p.salesInvoiceId ? sideOf(p.docType) : "advance";
    if (kind === "with") r.receivedWith += Number(p.amount);
    else if (kind === "without") r.receivedWithout += Number(p.amount);
    else r.receivedAdvance += Number(p.amount);
  }
  const keys = ["gstTaxable", "gstTax", "gstTotal", "noGstTotal", "salesTotal", "receivedWith", "receivedWithout", "receivedAdvance", "outstanding"] as const;
  return [...by.values()].map((r) => { for (const k of keys) r[k] = round2(r[k]); return r; }).sort((a, b) => a.month.localeCompare(b.month));
}

// ---------------------------------------------------------------- loaders

const registerCols = {
  id: salesInvoices.id, number: salesInvoices.number, docType: salesInvoices.docType, invoiceDate: salesInvoices.invoiceDate, dueDate: salesInvoices.dueDate,
  status: salesInvoices.status, customerId: salesInvoices.customerId, customerName: customers.name, gstin: customers.gstin,
  subtotal: salesInvoices.subtotal, taxAmount: salesInvoices.taxAmount, total: salesInvoices.total, paidAmount: salesInvoices.paidAmount,
};

/** v7: `company` limits every list to one company's invoices and receipts. */
export type GstReportFilter = { from?: string; to?: string; docType?: InvoiceDocType; company?: CompanyKey };

/** Invoices dated in the range (all statuses; roll-ups skip cancelled). */
export async function loadRegister(db: DB, f: GstReportFilter): Promise<RegisterInvoice[]> {
  const w: SQL[] = [];
  if (f.from) w.push(gte(salesInvoices.invoiceDate, f.from));
  if (f.to) w.push(lte(salesInvoices.invoiceDate, f.to));
  if (f.docType) w.push(eq(salesInvoices.docType, f.docType));
  if (f.company) w.push(eq(salesInvoices.company, f.company));
  return db.select(registerCols).from(salesInvoices).leftJoin(customers, eq(customers.id, salesInvoices.customerId))
    .where(w.length ? and(...w) : undefined).orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.id));
}

/** Every open invoice today, whatever its date (receivables are as on today). */
export async function loadOpenInvoices(db: DB, docType?: InvoiceDocType, company?: CompanyKey): Promise<RegisterInvoice[]> {
  const w: SQL[] = [inArray(salesInvoices.status, [...OPEN_INVOICE_STATUSES])];
  if (company) w.push(eq(salesInvoices.company, company));
  if (docType) w.push(eq(salesInvoices.docType, docType));
  return db.select(registerCols).from(salesInvoices).leftJoin(customers, eq(customers.id, salesInvoices.customerId))
    .where(and(...w)).orderBy(asc(customers.name), asc(salesInvoices.dueDate));
}

/** Customer receipts (money in) dated in the range, with the type of the invoice each one was against. */
export async function loadReceipts(db: DB, f: GstReportFilter): Promise<ReceiptRow[]> {
  const w: SQL[] = [eq(payments.direction, "in")];
  if (f.company) w.push(eq(payments.company, f.company));
  if (f.from) w.push(gte(payments.date, f.from));
  if (f.to) w.push(lte(payments.date, f.to));
  const rows = await db.select({
    id: payments.id, date: payments.date, amount: payments.amount, mode: payments.mode, isAdvance: payments.isAdvance,
    salesInvoiceId: payments.salesInvoiceId, docType: salesInvoices.docType, invStatus: salesInvoices.status,
  }).from(payments).leftJoin(salesInvoices, eq(salesInvoices.id, payments.salesInvoiceId))
    .where(and(...w, ne(payments.amount, 0))).orderBy(asc(payments.date), asc(payments.id));
  const keep = f.docType ? rows.filter((r) => r.salesInvoiceId && (r.docType ?? "tax_invoice") === f.docType) : rows;
  return keep.map((r) => ({ id: r.id, date: r.date, amount: Number(r.amount), mode: r.mode, isAdvance: !!r.isAdvance, salesInvoiceId: r.salesInvoiceId, docType: r.docType }));
}

// ---------------------------------------------------------------- v9: HSN summary (as in GSTR-1, table 12)

/** One sales line for the HSN summary: the line's HSN, else its item's (lib/hsn lineHsn). */
export type HsnLine = { invoiceId: number; hsn: string | null; qty: number; amount: number; gstRate: number; interState: boolean };
export type HsnSummaryRow = { hsn: string; gstRate: number; invoices: number; lines: number; qty: number; taxable: number; cgst: number; sgst: number; igst: number; tax: number; total: number };
export type HsnSummary = {
  rows: HsnSummaryRow[];
  totals: Omit<HsnSummaryRow, "hsn" | "gstRate">;
  /** lines with no HSN on the line or the item (fix them before filing) */
  noHsn: { lines: number; invoices: number; taxable: number };
};

/**
 * Sales by HSN/SAC and GST rate: taxable value and CGST, SGST and IGST. Lines without an HSN are grouped under ""
 * (shown last) and counted in noHsn. Tax is split per line (inter state: IGST; within the state: CGST and SGST halves).
 */
export function hsnSummary(lines: HsnLine[]): HsnSummary {
  const by = new Map<string, HsnSummaryRow & { inv: Set<number> }>();
  const missing = new Set<number>();
  let missingLines = 0, missingTaxable = 0;
  for (const l of lines) {
    const hsn = normalizeHsn(l.hsn);
    const taxable = Number(l.amount) || 0;
    const tax = (taxable * (Number(l.gstRate) || 0)) / 100;
    const k = `${hsn}|${Number(l.gstRate) || 0}`;
    const cur = by.get(k) ?? { hsn, gstRate: Number(l.gstRate) || 0, invoices: 0, lines: 0, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0, total: 0, inv: new Set<number>() };
    cur.lines++;
    cur.inv.add(l.invoiceId);
    cur.qty += Number(l.qty) || 0;
    cur.taxable += taxable;
    if (l.interState) cur.igst += tax;
    else { cur.cgst += tax / 2; cur.sgst += tax / 2; }
    by.set(k, cur);
    if (!hsn) { missingLines++; missing.add(l.invoiceId); missingTaxable += taxable; }
  }
  const rows: HsnSummaryRow[] = [...by.values()].map(({ inv, ...r }) => {
    const taxable = round2(r.taxable), cgst = round2(r.cgst), igst = round2(r.igst);
    const tax = round2(r.cgst + r.sgst + r.igst);
    const sgst = round2(tax - cgst - igst); // the halves always add up to the tax
    return { ...r, invoices: inv.size, qty: round2(r.qty), taxable, cgst, sgst, igst, tax, total: round2(taxable + tax) };
  }).sort((a, b) => (!a.hsn ? 1 : 0) - (!b.hsn ? 1 : 0) || a.hsn.localeCompare(b.hsn) || a.gstRate - b.gstRate);
  const sum = (k: "qty" | "taxable" | "cgst" | "sgst" | "igst" | "tax" | "total") => round2(rows.reduce((s, r) => s + r[k], 0));
  return {
    rows,
    totals: { invoices: new Set(lines.map((l) => l.invoiceId)).size, lines: lines.length, qty: sum("qty"), taxable: sum("taxable"), cgst: sum("cgst"), sgst: sum("sgst"), igst: sum("igst"), tax: sum("tax"), total: sum("total") },
    noHsn: { lines: missingLines, invoices: missing.size, taxable: round2(missingTaxable) },
  };
}

/** Lines of the bills dated in the range (cancelled bills left out), for hsnSummary. `sellerState` decides IGST. */
export async function loadHsnLines(db: DB, f: GstReportFilter, sellerState: string): Promise<HsnLine[]> {
  const w: SQL[] = [ne(salesInvoices.status, "cancelled")];
  if (f.from) w.push(gte(salesInvoices.invoiceDate, f.from));
  if (f.to) w.push(lte(salesInvoices.invoiceDate, f.to));
  if (f.docType) w.push(eq(salesInvoices.docType, f.docType));
  if (f.company) w.push(eq(salesInvoices.company, f.company));
  const rows = await db.select({
    invoiceId: salesInvoiceLines.invoiceId, lineHsn: salesInvoiceLines.hsn, itemHsn: items.hsn, qty: salesInvoiceLines.qty, amount: salesInvoiceLines.amount,
    gstRate: salesInvoiceLines.gstRate, gstin: customers.gstin, state: customers.state,
  }).from(salesInvoiceLines)
    .innerJoin(salesInvoices, eq(salesInvoices.id, salesInvoiceLines.invoiceId))
    .leftJoin(items, eq(items.id, salesInvoiceLines.itemId))
    .leftJoin(customers, eq(customers.id, salesInvoices.customerId))
    .where(and(...w)).orderBy(asc(salesInvoiceLines.invoiceId), asc(salesInvoiceLines.id));
  return rows.map((r) => ({
    invoiceId: r.invoiceId, hsn: lineHsn(r.lineHsn, r.itemHsn) || null, qty: Number(r.qty), amount: Number(r.amount), gstRate: Number(r.gstRate),
    interState: isInterState(sellerState, { gstin: r.gstin, state: r.state }),
  }));
}
