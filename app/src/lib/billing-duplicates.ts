/**
 * Repeat-invoice guard (meeting 31 Dec 2026). Maintainer: Sirah Digital.
 *
 * On production the same customer was billed three times on the same day for the same ₹4,159.50, and an invoice
 * raised on the wrong customer was "fixed" by raising a second one on the right customer while the first stayed
 * issued. Before a sales invoice is saved, createInvoice looks for:
 *
 * - same customer or same order: a not-cancelled invoice of the same customer with a total within ₹1 and an invoice
 *   date within 7 days of this one, or (an order invoice) any invoice on the same order with a total within ₹1;
 * - wrong customer: an invoice the same user raised in the last 60 minutes on a DIFFERENT customer, total within ₹1
 *   (the "Change customer" action on that invoice is the right fix).
 *
 * The save is refused until the user ticks "This is a separate invoice" (form field confirmDuplicate=1); the
 * confirmation is kept in the audit entry. Invoices brought in from Tally are left to the Tally check
 * (lib/tally-duplicates.ts), and other billing periods of the same AMC contract are never a repeat.
 */
import { and, eq, gte, lte, ne, or, sql } from "drizzle-orm";
import { customers, salesInvoices, tallyLinks } from "@/db/schema";
import { addDays, fmtDate, money } from "@/lib/format";
import type { Executor } from "@/lib/items";

export const DUP_SAME_CUSTOMER_DAYS = 7;
export const DUP_AMOUNT = 1;
export const DUP_OTHER_CUSTOMER_MINUTES = 60;
/** Form field of the "This is a separate invoice" tick. */
export const DUPLICATE_CONFIRM_FIELD = "confirmDuplicate";
/** The words of the tick, used in the refusal message too. */
export const DUPLICATE_CONFIRM_LABEL = "This is a separate invoice";

export type InvoiceDuplicate = {
  id: number;
  number: string;
  invoiceDate: string;
  total: number;
  customerId: number;
  customerName: string;
  orderId: number | null;
  docType: string;
  billFormat: string;
  /** same_customer and same_order are repeats; other_customer is the "wrong customer?" hint */
  kind: "same_customer" | "same_order" | "other_customer";
  /** other_customer only: whole minutes since it was raised (at least 1) */
  minutesAgo: number | null;
};

/** Refusal that carries the matches, so the form can list them. */
export class InvoiceDuplicateError extends Error {
  constructor(message: string, readonly matches: InvoiceDuplicate[]) { super(message); }
}

export const duplicateConfirmed = (fd: FormData) => fd.get(DUPLICATE_CONFIRM_FIELD) === "1";

const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const LIMIT = 10;
const notPulled = sql`not exists (select 1 from ${tallyLinks} where ${tallyLinks.entityType} = 'sales_invoice' and ${tallyLinks.entityId} = ${salesInvoices.id} and ${tallyLinks.hash} like 'pulled%')`;

/**
 * Invoices that look like the one about to be saved: repeats first (same order, then same customer), then the
 * wrong-customer hint. Empty when nothing matches.
 */
export async function findInvoiceDuplicates(db: Executor, p: {
  customerId: number; orderId?: number | null; amcContractId?: number | null; invoiceDate: string; total: number;
  /** who is saving: for the wrong-customer hint */
  userId?: number | null; now?: Date; exceptId?: number;
}): Promise<InvoiceDuplicate[]> {
  if (!p.customerId || !isIsoDate(p.invoiceDate) || !Number.isFinite(p.total)) return [];
  const cols = {
    id: salesInvoices.id, number: salesInvoices.number, invoiceDate: salesInvoices.invoiceDate, total: salesInvoices.total, customerId: salesInvoices.customerId,
    customerName: customers.name, orderId: salesInvoices.orderId, docType: salesInvoices.docType, billFormat: salesInvoices.billFormat, createdAt: salesInvoices.createdAt,
  };
  const near = sql`abs(${salesInvoices.total} - ${p.total}) <= ${DUP_AMOUNT + 1e-9}`;
  const sameCustomer = and(
    eq(salesInvoices.customerId, p.customerId),
    gte(salesInvoices.invoiceDate, addDays(p.invoiceDate, -DUP_SAME_CUSTOMER_DAYS)), lte(salesInvoices.invoiceDate, addDays(p.invoiceDate, DUP_SAME_CUSTOMER_DAYS)),
  );
  const repeats = await db.select(cols).from(salesInvoices).innerJoin(customers, eq(customers.id, salesInvoices.customerId))
    .where(and(
      ne(salesInvoices.status, "cancelled"), near, notPulled,
      p.orderId ? or(sameCustomer, eq(salesInvoices.orderId, p.orderId)) : sameCustomer,
      // every billing period of an AMC contract has the same amount; the period itself is guarded by createInvoice
      p.amcContractId ? sql`${salesInvoices.amcContractId} is distinct from ${p.amcContractId}` : undefined,
      p.exceptId ? ne(salesInvoices.id, p.exceptId) : undefined,
    ))
    .orderBy(sql`${salesInvoices.invoiceDate} desc`, sql`${salesInvoices.id} desc`).limit(LIMIT);
  const out: InvoiceDuplicate[] = repeats.map((r) => ({
    ...strip(r), kind: p.orderId && r.orderId === p.orderId ? "same_order" : "same_customer", minutesAgo: null,
  }));
  out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "same_order" ? -1 : 1));

  if (p.userId) {
    const now = p.now ?? new Date();
    const others = await db.select(cols).from(salesInvoices).innerJoin(customers, eq(customers.id, salesInvoices.customerId))
      .where(and(
        ne(salesInvoices.status, "cancelled"), near, eq(salesInvoices.createdBy, p.userId), ne(salesInvoices.customerId, p.customerId),
        gte(salesInvoices.createdAt, new Date(now.getTime() - DUP_OTHER_CUSTOMER_MINUTES * 60_000)),
        p.exceptId ? ne(salesInvoices.id, p.exceptId) : undefined,
      ))
      .orderBy(sql`${salesInvoices.createdAt} desc`).limit(LIMIT);
    for (const r of others) {
      out.push({ ...strip(r), kind: "other_customer", minutesAgo: Math.max(1, Math.round((now.getTime() - new Date(r.createdAt).getTime()) / 60_000)) });
    }
  }
  return out;
}

function strip(r: { id: number; number: string; invoiceDate: string; total: number; customerId: number; customerName: string; orderId: number | null; docType: string; billFormat: string }) {
  return {
    id: r.id, number: r.number, invoiceDate: String(r.invoiceDate), total: Number(r.total), customerId: r.customerId, customerName: r.customerName,
    orderId: r.orderId, docType: r.docType, billFormat: r.billFormat,
  };
}

/** "Invoice", "Bill of supply" or "Cash bill". */
export function duplicateDocLabel(d: { docType: string; billFormat: string }): string {
  return d.billFormat === "cash_bill" ? "Cash bill" : d.docType === "bill_of_supply" ? "Bill of supply" : "Invoice";
}

/** "25 Dec" (the year only when it is not the year of `ref`). */
function shortDate(iso: string, ref: string): string {
  const full = fmtDate(iso);
  return iso.slice(0, 4) === ref.slice(0, 4) ? full.replace(/\s+\d{4}$/, "") : full;
}

/** Plain-English refusal naming the first match. */
export function invoiceDuplicateMessage(m: InvoiceDuplicate[], invoiceDate: string): string {
  const tick = `tick "${DUPLICATE_CONFIRM_LABEL}"`;
  const repeat = m.find((x) => x.kind !== "other_customer");
  if (repeat) {
    const more = m.filter((x) => x.kind !== "other_customer").length - 1;
    const where = repeat.kind === "same_order" ? "on this order" : "for this customer";
    return `${duplicateDocLabel(repeat)} ${repeat.number} ${where} has the same amount (${money(repeat.total)}) dated ${shortDate(repeat.invoiceDate, invoiceDate)}`
      + `${more > 0 ? `, and ${more} more like it` : ""}. If this is a repeat, open that invoice instead; to raise it anyway ${tick}.`;
  }
  const o = m[0];
  if (!o) return "";
  return `You raised ${o.number} for ${money(o.total)} on ${o.customerName} ${o.minutesAgo ?? 1} minute${o.minutesAgo === 1 ? "" : "s"} ago. `
    + `If that one was on the wrong customer, use Change customer on it instead of a new invoice. To raise this one anyway ${tick}.`;
}
