/**
 * v3 seed for the Tally sync feature. Maintainer: Sirah Digital.
 * Idempotent: the config is written only when the settings key is missing, the runs only when no run exists.
 * - tally.config in demo mode with typical ledger names
 * - 3 past runs: a clean daily run, a daily run with one record error (vendor without GSTIN) and a note,
 *   and a run by hand that carries a Tally balance snapshot for the reconciliation table
 */
import { and, asc, eq, gt, isNull, or } from "drizzle-orm";
import type { DB } from "../index";
import * as s from "../schema";
import { DEFAULT_TALLY_CONFIG, TALLY_CONFIG_KEY, type TallyConfig } from "@/lib/tally/config";

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);

export async function seedTallyDemo(db: DB): Promise<void> {
  const [cfgRow] = await db.select({ key: s.settings.key }).from(s.settings).where(eq(s.settings.key, TALLY_CONFIG_KEY));
  if (!cfgRow) {
    const cfg: TallyConfig = {
      ...DEFAULT_TALLY_CONFIG,
      enabled: true,
      mode: "demo",
      // Tally to CRM sync by default (the owner can pick 2-way Tally sync in Settings)
      direction: "pull",
      company: "Linga Bhairavi Enterprise",
      startDate: "2026-04-01",
      ledgers: {
        sales: "Sales GST 18%", purchase: "Purchase GST 18%", salesInterstate: "", purchaseInterstate: "", salesNoGst: "",
        cgstOutput: "Output CGST", sgstOutput: "Output SGST", igstOutput: "Output IGST",
        cgstInput: "Input CGST", sgstInput: "Input SGST", igstInput: "Input IGST",
        roundOff: "Round Off", cash: "Cash", bank: "HDFC Bank CA",
      },
    };
    await db.insert(s.settings).values({ key: TALLY_CONFIG_KEY, value: cfg }).onConflictDoNothing();
  }

  const [anyRun] = await db.select({ id: s.tallySyncRuns.id }).from(s.tallySyncRuns).limit(1);
  if (anyRun) return;

  // a posted bill from a vendor with no GSTIN gives the realistic error; fall back to any posted bill
  const [noGst] = await db.select({ id: s.purchaseInvoices.id, invoiceNo: s.purchaseInvoices.invoiceNo, vendor: s.vendors.name })
    .from(s.purchaseInvoices).innerJoin(s.vendors, eq(s.vendors.id, s.purchaseInvoices.vendorId))
    .where(and(eq(s.purchaseInvoices.status, "posted"), gt(s.purchaseInvoices.taxAmount, 0), or(isNull(s.vendors.gstin), eq(s.vendors.gstin, ""))))
    .orderBy(asc(s.purchaseInvoices.id)).limit(1);
  const [anyBill] = noGst ? [noGst] : await db.select({ id: s.purchaseInvoices.id, invoiceNo: s.purchaseInvoices.invoiceNo, vendor: s.vendors.name })
    .from(s.purchaseInvoices).innerJoin(s.vendors, eq(s.vendors.id, s.purchaseInvoices.vendorId)).orderBy(asc(s.purchaseInvoices.id)).limit(1);

  // Tally balance snapshot = CRM net due per customer, with one deliberate difference and one Tally-only ledger
  const { customerOutstanding } = await import("@/lib/billing");
  const outs = (await customerOutstanding(db)).filter((o) => Math.abs(o.netDue) > 0.005);
  const rows = outs.map((o, k) => ({ ledger: o.name, closing: -Math.round(((k === 0 ? o.netDue + 1180 : o.netDue) + Number.EPSILON) * 100) / 100 }));
  rows.push({ ledger: "Cash Sales Counter", closing: -2360 });

  const empty = { receipts: 0, applied: 0, amount: 0, alreadyIn: 0, unmatched: 0 };
  await db.insert(s.tallySyncRuns).values([
    {
      trigger: "cron", startedAt: hoursAgo(50), finishedAt: hoursAgo(49.98), status: "ok",
      counts: { pushed: { customers: 14, vendors: 9, sales: 11, purchases: 8, receipts: 6, "credit notes": 1 }, skipped: 0, failed: 0, pulled: empty, warnings: 0, balances: null },
      errors: [],
      summary: "Sent 49 to Tally (14 customers, 9 vendors, 11 sales, 8 purchases, 6 receipts, 1 credit notes)",
    },
    {
      trigger: "cron", startedAt: hoursAgo(26), finishedAt: hoursAgo(25.99), status: "partial",
      counts: { pushed: { sales: 2, receipts: 1 }, skipped: 48, failed: 1, pulled: { receipts: 1, applied: 0, amount: 0, alreadyIn: 0, unmatched: 1 }, warnings: 1, balances: null },
      errors: [
        anyBill
          ? { entityType: "purchase_invoice", entityId: anyBill.id, label: `${anyBill.invoiceNo} (${anyBill.vendor})`, level: "error",
            message: `Missing GSTIN: ${anyBill.vendor} has no GSTIN, so the input GST on this bill cannot be claimed in Tally. Add the GSTIN on the vendor` }
          : { entityType: "vendor", entityId: null, label: "Vendor", level: "error", message: "Missing GSTIN: the vendor has no GSTIN, so input GST cannot be claimed in Tally" },
        { entityType: "tally_receipt", entityId: null, label: "Receipt 41 from Cash Sales Counter", level: "warning",
          message: "₹2,360.00 could not be matched to an open CRM invoice. Put the invoice number in the bill-wise reference or the narration in Tally, or record it in Billing" },
      ],
      summary: "Sent 3 to Tally (2 sales, 1 receipts). 48 unchanged. 1 receipt not matched. 1 error",
    },
    {
      trigger: "manual", startedAt: hoursAgo(3), finishedAt: hoursAgo(2.99), status: "ok",
      counts: { pushed: { sales: 1 }, skipped: 50, failed: 0, pulled: { receipts: 1, applied: 0, amount: 0, alreadyIn: 1, unmatched: 0 }, warnings: 0,
        balances: { asOf: hoursAgo(2.99).toISOString(), rows } },
      errors: [],
      summary: "Sent 1 to Tally (1 sales). 50 unchanged",
    },
  ]);
}
