/**
 * Proforma invoice: pure pricing and wording (no database), shared by the form action, the pages and the print.
 * A proforma is raised after order acceptance, usually to collect an advance. It is not a tax invoice, so it lives in
 * its own table and never reaches receivables, GST reports, P&L, reminders or Tally. Maintainer: Sirah Digital.
 */
import { fmtDate, round2 } from "./format";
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
  /** billed value before GST (the advance share in percent mode) */
  taxable: number;
  tax: number;
};

export type ProformaPricing<L> = {
  lines: (L & { amount: number })[];
  /** lines' value before GST (the whole order when every line is taken) */
  orderValue: number;
  /** billed value before GST: orderValue, or the percentage of it */
  subtotal: number;
  taxAmount: number;
  total: number;
  /** billed value and GST by HSN and rate (the tax summary); the last group takes any rounding so sums match */
  groups: ProformaTaxGroup[];
};

/**
 * Prices a proforma. Full: each line qty x rate, GST per line rate. Percent: the same lines, then pct % of the value
 * at each HSN and GST rate is billed, with GST on that share. GST is worked like the tax invoice: rounded on the total.
 * @example priceProforma([{ qty: 10, rate: 1000, gstRate: 18 }], "percent", 30).total // 3540
 */
export function priceProforma<L extends ProformaLineInput>(lines: L[], mode: BillMode, pct?: number | null): ProformaPricing<L> {
  const factor = mode === "percent" ? Math.min(100, Math.max(0, Number(pct ?? 0))) / 100 : 1;
  const priced = lines.map((l) => ({ ...l, amount: round2(Number(l.qty) * Number(l.rate)) }));
  const orderValue = round2(priced.reduce((s, l) => s + l.amount, 0));
  const byKey = new Map<string, { hsn: string; rate: number; value: number }>();
  for (const l of priced) {
    const hsn = String(l.hsn ?? "").trim(), rate = Number(l.gstRate) || 0;
    const k = `${hsn}|${rate}`;
    const cur = byKey.get(k) ?? { hsn, rate, value: 0 };
    cur.value += l.amount;
    byKey.set(k, cur);
  }
  const raw = [...byKey.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate)
    .map((g) => ({ hsn: g.hsn, rate: g.rate, taxable: round2(g.value * factor) }));
  const subtotal = mode === "percent" ? round2(orderValue * factor) : orderValue;
  // the percentage share is rounded per group; put the cent difference on the last group so the groups add up
  if (raw.length) raw[raw.length - 1].taxable = round2(raw[raw.length - 1].taxable + subtotal - raw.reduce((s, g) => s + g.taxable, 0));
  const taxAmount = round2(raw.reduce((s, g) => s + (g.taxable * g.rate) / 100, 0));
  const groups = raw.map((g) => ({ ...g, tax: round2((g.taxable * g.rate) / 100) }));
  if (groups.length) groups[groups.length - 1].tax = round2(groups[groups.length - 1].tax + taxAmount - groups.reduce((s, g) => s + g.tax, 0));
  return { lines: priced, orderValue, subtotal, taxAmount, total: round2(subtotal + taxAmount), groups };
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

/** "Advance 30% against PO 4500012345 dated 12 Dec 2026" (the order number when there is no customer PO). */
export function advanceLabel(pct: number, po: { poNumber?: string | null; poDate?: string | null; orderNumber: string }): string {
  const p = `${Number.isInteger(pct) ? pct : round2(pct)}%`;
  if (po.poNumber) return `Advance ${p} against PO ${po.poNumber}${po.poDate ? ` dated ${fmtDate(po.poDate)}` : ""}`;
  return `Advance ${p} against order ${po.orderNumber}`;
}

/** Advance rows for the print in percent mode: one per GST rate (with its HSN when every line at that rate has the same one). */
export function advanceRows(groups: ProformaTaxGroup[], label: string): { description: string; hsn: string; gstRate: number; amount: number }[] {
  const byRate = new Map<number, { hsns: Set<string>; amount: number }>();
  for (const g of groups) {
    const cur = byRate.get(g.rate) ?? { hsns: new Set<string>(), amount: 0 };
    cur.hsns.add(g.hsn);
    cur.amount = round2(cur.amount + g.taxable);
    byRate.set(g.rate, cur);
  }
  const many = byRate.size > 1;
  return [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([rate, v]) => ({
    description: many ? `${label} (items at ${rate}% GST)` : label,
    hsn: v.hsns.size === 1 ? [...v.hsns][0] : "",
    gstRate: rate,
    amount: v.amount,
  }));
}

/** Link to the advance form, filled in from the proforma (customer and order come from the order). */
export function advanceHrefFor(p: { orderId: number; total: number; number: string }): string {
  const q = new URLSearchParams({ orderId: String(p.orderId), amount: round2(p.total).toFixed(2), notes: `Advance against proforma ${p.number}` });
  return `/billing/advances?${q.toString()}`;
}
