/**
 * "Mode/Terms of payment" on tax invoices, bills of supply and cash bills (pure, client safe). Maintainer: Sirah Digital.
 *
 * The person picks one of the usual choices or types their own ("Other"). It defaults to the customer's credit days
 * ("30 days"). Picking an "N days" choice sets the due date to the invoice date plus N, unless a due date is typed.
 * The print shows the saved text; invoices saved before this field show the credit days as before.
 */
import { addDays } from "./format";

export const PAYMENT_TERMS_CHOICES = [
  "Immediate", "100% advance", "Against delivery", "Cash", "Bank transfer / NEFT", "UPI", "Cheque",
  "7 days", "15 days", "30 days", "45 days", "60 days", "As per PO",
] as const;

export const PAYMENT_TERMS_MAX = 120;

/** The choice for a customer's credit days: 0 is Immediate, otherwise "N days". */
export function termsFromDays(days: number | null | undefined): string {
  const n = Math.max(0, Math.round(Number(days) || 0));
  return n === 0 ? "Immediate" : `${n} days`;
}

/** N for an "N days" text ("30 days", "45 Days", "15 day"), else null. */
export function daysFromTerms(text: string | null | undefined): number | null {
  const m = /^\s*(\d{1,3})\s*days?\s*$/i.exec(String(text ?? ""));
  return m ? Number(m[1]) : null;
}

/** Tidy text as saved: spaces collapsed, at most 120 characters, blank is null. */
export function cleanTerms(text: string | null | undefined): string | null {
  const t = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, PAYMENT_TERMS_MAX);
  return t || null;
}

/** Whether the text is one of the listed choices (otherwise the form shows it under Other). */
export const isListedTerms = (text: string | null | undefined) => (PAYMENT_TERMS_CHOICES as readonly string[]).includes(String(text ?? ""));

/**
 * Due date of a new invoice: a typed due date wins; then an "N days" choice (invoice date + N);
 * otherwise the customer's credit days, as before.
 */
export function dueDateFor(o: { invoiceDate: string; typedDue?: string | null; terms?: string | null; creditDays: number }): string {
  if (o.typedDue) return o.typedDue;
  const n = daysFromTerms(o.terms);
  return addDays(o.invoiceDate, n ?? o.creditDays);
}

/** Text printed in the "Mode/Terms of Payment" box: the saved text, else the old credit-days text. */
export function printedTerms(saved: string | null | undefined, termDays: number): string {
  return cleanTerms(saved) ?? (termDays ? `${termDays} Days` : "Immediate");
}
