/**
 * Who owns a document type: the CRM or Tally (v6 one-way sync). Maintainer: Sirah Digital.
 *
 * When Tally sync is on in LIVE mode and a document type is pulled from Tally, Tally is the only place to create or change it:
 * the CRM shows the copy read-only and its server actions refuse manual entry (otherwise the same invoice, bill or
 * payment would exist twice). Records brought in from Tally carry source = "tally" and are read-only even if the
 * setting is later switched off. Demo mode (the built-in simulated Tally) never locks CRM entry, so the demo data and
 * the CRM's own billing flows keep working there.
 */
import "server-only";
import type { DB } from "@/db";
import { loadTallyConfig, type PullKey } from "./config";

const WHAT: Record<PullKey, string> = {
  parties: "Customers and vendors", items: "Stock items", salesInvoices: "Sales invoices", receipts: "Customer receipts",
  purchases: "Purchase bills", payments: "Vendor payments", creditNotes: "Credit notes", debitNotes: "Debit notes", stock: "Stock levels",
};

/** True when this document type comes from Tally (sync on, live mode, and the type is pulled). */
export async function tallyOwns(db: Pick<DB, "select">, what: PullKey): Promise<boolean> {
  const cfg = await loadTallyConfig(db);
  return cfg.enabled && cfg.mode === "live" && cfg.pull[what];
}

/** The message to show when someone tries to enter a Tally-owned document in the CRM. */
export function tallyOwnedMessage(what: PullKey): string {
  return `${WHAT[what]} come from Tally. Enter or change them in Tally; the CRM brings them in every 30 minutes`;
}

/** null when the CRM may create this type by hand, else the message to show. */
export async function tallyOwnsMessage(db: Pick<DB, "select">, what: PullKey): Promise<string | null> {
  return (await tallyOwns(db, what)) ? tallyOwnedMessage(what) : null;
}

/** Message for changing one record that was brought in from Tally (source "tally"), else null. */
export function fromTallyMessage(row: { source?: string | null } | null | undefined, noun = "This record"): string | null {
  return row?.source === "tally" ? `${noun} came from Tally. Change it in Tally; the CRM copy updates on the next sync` : null;
}
