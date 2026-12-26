/**
 * Editing an issued invoice (meeting 17 Dec 2026: "cancelling an invoice means edit or delete, and it needs owner
 * approval"). Maintainer: Sirah Digital.
 *
 * - The owner (any admin) edits after a confirmation popup. Anyone else saves the change as a request with a
 *   reason; the owner sees before and after and approves (the change is applied and audited) or rejects with a note.
 * - Not allowed on a cancelled invoice, once a payment, advance or credit note is applied to it, or for an invoice
 *   that came from the Tally import: those are corrected with a credit note or in Tally.
 * - "Delete" is a cancellation: the number stays and is marked cancelled, because GST numbering must have no gaps.
 * - The bill type (with or without GST) and the number never change.
 *
 * Pure functions only, unit tested in tests/unit/invoice-edit.test.ts.
 */
import { round2 } from "./format";

export type InvoiceEditLine = {
  orderLineId: number | null; itemId: number | null; description: string; qty: number; rate: number; gstRate: number;
  /** v9: unit printed on the line (requests saved before it have none: the line keeps its unit) */
  unit?: string | null;
  /** extinguisher lines: next refill date (null = invoice date + 12 months) */
  nextRefillDate?: string | null;
  /** v9: HSN/SAC on the line (blank: the item's is printed) */
  hsn?: string | null;
  /** v9: "Also save to the item master" was ticked on the line */
  hsnToItem?: boolean;
};
/**
 * paymentTerms: v9 "Mode/Terms of payment"; customerPoNumber/customerPoDate: v9 customer's PO printed as "Buyer's Order No."
 * (requests saved before them have none: the invoice keeps its own)
 */
export type InvoiceEditProposal = {
  invoiceDate: string; dueDate: string; notes: string | null; paymentTerms?: string | null;
  customerPoNumber?: string | null; customerPoDate?: string | null; lines: InvoiceEditLine[];
};

export type PricedLine = InvoiceEditLine & { amount: number };

/** Line amounts and invoice totals, the same maths as issuing (a bill of supply has 0% GST on every line). */
export function priceInvoice(lines: InvoiceEditLine[], noGst: boolean) {
  const priced: PricedLine[] = lines.map((l) => ({ ...l, gstRate: noGst ? 0 : l.gstRate, rate: round2(l.rate), amount: round2(l.qty * round2(l.rate)) }));
  const subtotal = round2(priced.reduce((s, l) => s + l.amount, 0));
  const taxAmount = round2(priced.reduce((s, l) => s + (l.amount * l.gstRate) / 100, 0));
  return { lines: priced, subtotal, taxAmount, total: round2(subtotal + taxAmount) };
}

/** Why an invoice cannot be edited, in plain words; null when it can. */
export function invoiceEditBlocker(s: {
  status: string; paidAmount: number; payments: number; advancesApplied: number; creditNotes: number; fromTally: boolean;
}): string | null {
  if (s.status === "cancelled") return "This invoice is cancelled, so it cannot be edited";
  if (s.status === "draft") return "This invoice is a draft";
  if (s.fromTally) return "This invoice came from Tally. Correct it in Tally and import again";
  if (s.payments > 0 || s.advancesApplied > 0 || Number(s.paidAmount) > 0) return "A payment or advance is applied to this invoice, so it cannot be edited. Raise a credit note instead";
  if (s.creditNotes > 0) return "A credit note is raised against this invoice, so it cannot be edited";
  return null;
}

const lineText = (l: InvoiceEditLine) =>
  `${l.description.slice(0, 60)}: ${round2(l.qty)}${l.unit ? ` ${l.unit}` : ""} x ${round2(l.rate)}${l.gstRate ? ` @${l.gstRate}%` : ""}${l.nextRefillDate ? `, next refill ${l.nextRefillDate}` : ""}${l.hsn ? `, HSN ${l.hsn}` : ""}`;

/** Before and after, one short sentence per change, for the owner's approval and the history. */
export function summariseInvoiceEdit(before: InvoiceEditProposal & { total: number }, after: InvoiceEditProposal & { total: number }): string[] {
  const out: string[] = [];
  if (before.invoiceDate !== after.invoiceDate) out.push(`Invoice date ${before.invoiceDate} to ${after.invoiceDate}`);
  if (before.dueDate !== after.dueDate) out.push(`Due date ${before.dueDate} to ${after.dueDate}`);
  if ((before.notes ?? "") !== (after.notes ?? "")) out.push("Notes changed");
  if (after.paymentTerms !== undefined && (before.paymentTerms ?? "") !== (after.paymentTerms ?? "")) {
    out.push(`Terms of payment ${before.paymentTerms || "not set"} to ${after.paymentTerms || "not set"}`);
  }
  if (after.customerPoNumber !== undefined && ((before.customerPoNumber ?? "") !== (after.customerPoNumber ?? "") || (before.customerPoDate ?? "") !== (after.customerPoDate ?? ""))) {
    const po = (n?: string | null, d?: string | null) => (n ? `${n}${d ? ` dated ${d}` : ""}` : "not set");
    out.push(`Customer PO ${po(before.customerPoNumber, before.customerPoDate)} to ${po(after.customerPoNumber, after.customerPoDate)}`);
  }
  // a request saved before units were sent compares lines without the unit
  const noUnit = after.lines.some((l) => l.unit === undefined);
  const text = (l: InvoiceEditLine) => lineText(noUnit ? { ...l, unit: undefined } : l);
  const b = before.lines.map(text), a = after.lines.map(text);
  for (const t of b) if (!a.includes(t)) out.push(`Removed: ${t}`);
  for (const t of a) if (!b.includes(t)) out.push(`Added: ${t}`);
  if (round2(before.total) !== round2(after.total)) out.push(`Total ${round2(before.total).toFixed(2)} to ${round2(after.total).toFixed(2)}`);
  return out;
}
