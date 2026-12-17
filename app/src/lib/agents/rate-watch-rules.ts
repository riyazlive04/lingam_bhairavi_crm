/**
 * Rate Watch rules (16 Dec meeting: staff once lowered corporate clients' rates to skim money). Pure functions, unit-tested.
 * A line is flagged when its rate is well below the usual rate for that item and customer (the customer's last sold rate,
 * else the item's list price), and an invoice line when its rate differs from the order line it bills.
 * Maintainer: Sirah Digital.
 */
import { fmtDate, money } from "@/lib/format";
import type { AlertDraft, Severity } from "./types";

export type SalePoint = { customerId: number; itemId: number; rate: number; date: string; refType: string | null; refId: number | null; id: number };
export type UsualRate = { rate: number; source: "customer" | "list"; date?: string };
/** `rate` is compared with the customer's sold rate; `listRate` (default `rate`) with the list price, e.g. supply only. */
export type RateLine = { itemId: number | null; description: string; rate: number; listRate?: number };
export type LowRate = { description: string; rate: number; usual: UsualRate; dropPct: number };
export type RateMismatch = { description: string; rate: number; orderRate: number; diffPct: number };

const round1 = (v: number) => Math.round(v * 10) / 10;

/** How far below the reference a rate is, in % of the reference (negative when above). */
export function dropPct(rate: number, ref: number): number {
  if (!(ref > 0)) return 0;
  return ((ref - rate) / ref) * 100;
}

/**
 * The customer's last sold rate for the item before (or on) the document date, leaving out the document itself.
 * `history` must be sorted newest first (date desc, id desc).
 */
export function lastSaleBefore(history: SalePoint[], customerId: number, itemId: number, date: string, self?: { refType: string; refId: number }): SalePoint | null {
  for (const h of history) {
    if (h.customerId !== customerId || h.itemId !== itemId || h.date > date || !(h.rate > 0)) continue;
    if (self && h.refType === self.refType && h.refId === self.refId) continue;
    return h;
  }
  return null;
}

/** The usual rate: the customer's last sold rate when there is one, else the item's list price. */
export function usualRate(lastSale: SalePoint | null, listPrice: number | null | undefined): UsualRate | null {
  if (lastSale && lastSale.rate > 0) return { rate: lastSale.rate, source: "customer", date: lastSale.date };
  if (listPrice != null && listPrice > 0) return { rate: listPrice, source: "list" };
  return null;
}

/** Lines whose rate is more than `thresholdPct` below their usual rate. Lines without an item or a rate are skipped. */
export function lowRateLines(lines: RateLine[], usualOf: (itemId: number) => UsualRate | null, thresholdPct: number): LowRate[] {
  const out: LowRate[] = [];
  for (const l of lines) {
    if (l.itemId == null || !(l.rate > 0)) continue;
    const usual = usualOf(l.itemId);
    if (!usual) continue;
    const rate = usual.source === "list" ? (l.listRate ?? l.rate) : l.rate;
    if (!(rate > 0)) continue;
    const d = dropPct(rate, usual.rate);
    if (d > thresholdPct + 1e-9) out.push({ description: l.description, rate: Math.round(rate * 100) / 100, usual, dropPct: round1(d) });
  }
  return out;
}

/** Invoice lines whose rate differs from their order rate by more than `tolerancePct` (either way). */
export function orderRateMismatches(lines: { description: string; rate: number; orderRate: number | null }[], tolerancePct: number): RateMismatch[] {
  const out: RateMismatch[] = [];
  for (const l of lines) {
    if (l.orderRate == null || !(l.orderRate > 0)) continue;
    const diff = ((l.rate - l.orderRate) / l.orderRate) * 100;
    if (Math.abs(diff) > tolerancePct + 1e-9) out.push({ description: l.description, rate: l.rate, orderRate: l.orderRate, diffPct: round1(diff) });
  }
  return out;
}

export type RateDoc = {
  kind: "quotation" | "invoice";
  id: number;
  number: string;
  customer: string;
  enteredBy: string | null;
  date: string;
};

const short = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
export const rateWatchKey = (kind: RateDoc["kind"], id: number) => `rate:${kind === "quotation" ? "quote" : "inv"}:${id}`;

/** One alert per document for the admin, or null when nothing is flagged. */
export function rateWatchAlert(doc: RateDoc, low: LowRate[], mismatch: RateMismatch[], thresholdPct: number): AlertDraft | null {
  if (!low.length && !mismatch.length) return null;
  const parts: string[] = [];
  if (low.length) parts.push(`${low.length} line${low.length === 1 ? "" : "s"} well below the usual rate`);
  if (mismatch.length) parts.push(`${mismatch.length} line${mismatch.length === 1 ? "" : "s"} not at the order rate`);
  const lines: string[] = [
    ...low.slice(0, 4).map((l) => `${short(l.description)}: ${money(l.rate)} against ${money(l.usual.rate)} (${l.usual.source === "customer" ? `last sold to this customer${l.usual.date ? ` on ${fmtDate(l.usual.date)}` : ""}` : "list price"}), ${l.dropPct}% lower`),
    ...mismatch.slice(0, 4).map((m) => `${short(m.description)}: invoiced at ${money(m.rate)}, order rate ${money(m.orderRate)} (${m.diffPct > 0 ? "+" : ""}${m.diffPct}%)`),
  ];
  const more = low.length + mismatch.length - lines.length;
  const worstDrop = Math.max(0, ...low.map((l) => l.dropPct), ...mismatch.map((m) => -m.diffPct));
  const severity: Severity = worstDrop >= thresholdPct * 2 || mismatch.some((m) => m.diffPct < 0) ? "critical" : "warning";
  const label = doc.kind === "quotation" ? "Quotation" : "Invoice";
  return {
    dedupeKey: rateWatchKey(doc.kind, doc.id),
    severity,
    title: `Unusual rates on ${label.toLowerCase()} ${doc.number} · ${doc.customer}: ${parts.join(", ")}`.slice(0, 200),
    message: `${lines.join(". ")}${more > 0 ? `. And ${more} more` : ""}. Entered by ${doc.enteredBy ?? "someone not recorded"}. Check the reason with them before it goes further. This is a prompt to look, not proof of misconduct.`,
    link: doc.kind === "quotation" ? `/quotations/${doc.id}` : `/billing/invoices/${doc.id}`,
    entityType: doc.kind === "quotation" ? "quotation" : "sales_invoice",
    entityId: doc.id,
    assignedRole: "admin",
    dueDate: doc.date,
  };
}
