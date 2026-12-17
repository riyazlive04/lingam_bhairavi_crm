/**
 * Proforma invoice: pure pricing and wording (no database), shared by the form action, the pages and the print.
 * A proforma is raised after order acceptance, usually to collect an advance. It always lists the full order lines and
 * totals; an advance percentage fills the Description and the amount "Record advance received" asks for. It is not a tax invoice, so it lives in
 * its own table and never reaches receivables, GST reports, P&L, reminders or Tally. Maintainer: Sirah Digital.
 */
import { round2 } from "./format";
import { gstState } from "./print-company";

export const PROFORMA_STATUSES = ["issued", "converted", "cancelled"] as const;
export type ProformaStatus = (typeof PROFORMA_STATUSES)[number];
export const PROFORMA_STATUS_LABEL: Record<ProformaStatus, string> = { issued: "Issued", converted: "Converted", cancelled: "Cancelled" };
export const BILL_MODES = ["full", "percent"] as const;
export type BillMode = (typeof BILL_MODES)[number];

export const PROFORMA_DISCLAIMER = "This is a proforma invoice, not a tax invoice. A tax invoice will be issued on supply.";

export type ProformaLineInput = { qty: number; rate: number; gstRate: number; hsn?: string | null };

export type ProformaTaxGroup = {
  hsn: string;
  rate: number;
  /** value before GST at this HSN and rate */
  taxable: number;
  tax: number;
};

export type ProformaPricing<L> = {
  lines: (L & { amount: number })[];
  /** lines' value before GST (the sub total) */
  subtotal: number;
  taxAmount: number;
  total: number;
  /** value and GST by HSN and rate; the last group takes any rounding so sums match */
  groups: ProformaTaxGroup[];
};

/**
 * Prices a proforma: each line qty x rate, GST per line rate, rounded on the total like the tax invoice.
 * A proforma always shows the full lines and totals; an advance percentage only sets the amount asked for.
 * @example priceProforma([{ qty: 10, rate: 1000, gstRate: 18 }]).total // 11800
 */
export function priceProforma<L extends ProformaLineInput>(lines: L[]): ProformaPricing<L> {
  const priced = lines.map((l) => ({ ...l, amount: round2(Number(l.qty) * Number(l.rate)) }));
  const subtotal = round2(priced.reduce((s, l) => s + l.amount, 0));
  const byKey = new Map<string, { hsn: string; rate: number; value: number }>();
  for (const l of priced) {
    const hsn = String(l.hsn ?? "").trim(), rate = Number(l.gstRate) || 0;
    const k = `${hsn}|${rate}`;
    const cur = byKey.get(k) ?? { hsn, rate, value: 0 };
    cur.value += l.amount;
    byKey.set(k, cur);
  }
  const raw = [...byKey.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate)
    .map((g) => ({ hsn: g.hsn, rate: g.rate, taxable: round2(g.value) }));
  const taxAmount = round2(raw.reduce((s, g) => s + (g.taxable * g.rate) / 100, 0));
  const groups = raw.map((g) => ({ ...g, tax: round2((g.taxable * g.rate) / 100) }));
  if (groups.length) groups[groups.length - 1].tax = round2(groups[groups.length - 1].tax + taxAmount - groups.reduce((s, g) => s + g.tax, 0));
  return { lines: priced, subtotal, taxAmount, total: round2(subtotal + taxAmount), groups };
}

/** Value and GST by GST rate (the Amounts and Tax type boxes); the last rate takes any rounding so the GST matches. */
export function taxByRate(groups: ProformaTaxGroup[], taxTotal: number): { rate: number; taxable: number; tax: number }[] {
  const by = new Map<number, { taxable: number; tax: number }>();
  for (const g of groups) {
    const cur = by.get(g.rate) ?? { taxable: 0, tax: 0 };
    cur.taxable += g.taxable; cur.tax += g.tax;
    by.set(g.rate, cur);
  }
  const rows = [...by.entries()].filter(([r]) => r > 0).sort((a, b) => a[0] - b[0]).map(([rate, v]) => ({ rate, taxable: round2(v.taxable), tax: round2(v.tax) }));
  if (rows.length) rows[rows.length - 1].tax = round2(rows[rows.length - 1].tax + taxTotal - rows.reduce((s, r) => s + r.tax, 0));
  return rows;
}

/**
 * The advance asked for: pct % of the sub total before GST, plus the same share of the GST when withGst.
 * @example advanceAmount({ subtotal: 1089950, taxAmount: 196191 }, 30, false) // 326985
 */
export function advanceAmount(p: { subtotal: number; taxAmount: number }, pct: number, withGst: boolean): number {
  const f = Math.min(100, Math.max(0, Number(pct) || 0)) / 100;
  return round2(round2(Number(p.subtotal) * f) + (withGst ? round2(Number(p.taxAmount) * f) : 0));
}

const inr0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** "3,26,985" (paise only when there are any: "3,26,985.50"). */
export const rupeesPlain = (v: number) => (Math.abs(round2(v) - Math.round(v)) < 0.005 ? inr0.format(Math.round(v)) : inr2.format(round2(v)));

/** Default Description of an advance proforma, as on the client's form: "Advance payment as per the PO, 30% of payment: Rs 3,26,985". */
export function advanceDescription(pct: number, amount: number, withGst: boolean): string {
  const p = `${Number.isInteger(pct) ? pct : round2(pct)}%`;
  return `Advance payment as per the PO, ${p} of payment${withGst ? " with GST" : ""}: Rs ${rupeesPlain(amount)}`;
}

/** Amount to ask for: the advance in percent mode (older rows without it billed the share as the total), else the total. */
export const requestedAmount = (p: { billMode: string; advanceAmount: number | null; total: number }) =>
  p.billMode === "percent" && p.advanceAmount != null ? Number(p.advanceAmount) : Number(p.total);

/** Terms and Conditions box: "Customer po no : 4500012345" then the typed terms. */
export function proformaTerms(poNumber: string | null | undefined, terms: string | null | undefined): string[] {
  const out: string[] = [];
  if (poNumber) out.push(`Customer po no : ${poNumber}`);
  for (const t of String(terms ?? "").split(/\r?\n/)) if (t.trim()) out.push(t.trim());
  return out;
}

/** CGST and SGST (half each, the cent on SGST) inside the state, IGST otherwise. */
export function splitTax(tax: number, intra: boolean): { cgst: number; sgst: number; igst: number } {
  if (!intra) return { cgst: 0, sgst: 0, igst: round2(tax) };
  const cgst = round2(tax / 2);
  return { cgst, sgst: round2(tax - cgst), igst: 0 };
}

/** Same rule as the tax invoice print: buyer's GSTIN state (else typed state) against the company's state. */
export function isIntraState(company: { stateCode: string; state: string }, buyerGstin: string | null | undefined, buyerState: string | null | undefined): boolean {
  const b = gstState(buyerGstin, buyerState || "Tamil Nadu");
  return company.stateCode && b.code ? company.stateCode === b.code : b.name.toLowerCase() === company.state.toLowerCase();
}

/** Link to the advance form, filled in from the proforma (customer and order come from the order). */
export function advanceHrefFor(p: { orderId: number; amount: number; number: string }): string {
  const q = new URLSearchParams({ orderId: String(p.orderId), amount: round2(p.amount).toFixed(2), notes: `Advance against proforma ${p.number}` });
  return `/billing/advances?${q.toString()}`;
}
