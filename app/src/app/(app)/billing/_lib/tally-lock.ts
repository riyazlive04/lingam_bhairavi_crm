/**
 * Which money entries Tally owns right now (v6 one-way sync), so pages can hide the CRM's own entry buttons.
 * The server actions check the same thing (lib/tally/mode), so hiding a button is only for clarity. Maintainer: Sirah Digital.
 */
import "server-only";
import type { DB } from "@/db";
import { tallyOwnsMessage } from "@/lib/tally/mode";

/** null = the CRM may enter it by hand; otherwise the message to show instead of the button. */
export type BillingLocks = { invoices: string | null; receipts: string | null; payments: string | null; creditNotes: string | null };

export async function billingLocks(db: Pick<DB, "select">): Promise<BillingLocks> {
  const [invoices, receipts, payments, creditNotes] = await Promise.all([
    tallyOwnsMessage(db, "salesInvoices"), tallyOwnsMessage(db, "receipts"), tallyOwnsMessage(db, "payments"), tallyOwnsMessage(db, "creditNotes"),
  ]);
  return { invoices, receipts, payments, creditNotes };
}
