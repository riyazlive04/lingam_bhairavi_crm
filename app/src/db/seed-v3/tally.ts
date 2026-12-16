/**
 * v3 seed for the Tally sync feature (one-way, Tally → CRM since 16 Dec 2026). Maintainer: Sirah Digital.
 * Idempotent: the config is written only when the settings key is missing, the runs only when no run exists.
 * - tally.config: sync on, demo mode (the built-in practice Tally), everything brought in from Tally
 * - 3 past runs in the pull format: the daily full check, a 30-minute run with one record error and a note
 *   (partial), and a run by hand that carries a Tally balance snapshot for the reconciliation table
 */
import { asc, count, eq } from "drizzle-orm";
import type { DB } from "../index";
import * as s from "../schema";
import { DEFAULT_TALLY_CONFIG, TALLY_CONFIG_KEY, type TallyConfig } from "@/lib/tally/config";
import type { PullCounts, PullDocKey, SyncCounts } from "@/lib/tally/pull/types";

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);

/** A full per-type counter from the few numbers that matter. */
const pc = (n: Partial<PullCounts>): PullCounts => ({ read: 0, created: 0, updated: 0, cancelled: 0, unchanged: 0, flagged: 0, unlinked: 0, failed: 0, ...n });

export async function seedTallyDemo(db: DB): Promise<void> {
  const [cfgRow] = await db.select({ key: s.settings.key }).from(s.settings).where(eq(s.settings.key, TALLY_CONFIG_KEY));
  if (!cfgRow) {
    const cfg: TallyConfig = {
      ...DEFAULT_TALLY_CONFIG,
      enabled: true,
      mode: "demo",
      company: "Linga Bhairavi Enterprise",
      startDate: "2026-04-01",
      pull: { ...DEFAULT_TALLY_CONFIG.pull },
      // kept for reference only: the CRM no longer sends anything to Tally
      ledgers: {
        sales: "Sales GST 18%", purchase: "Purchase GST 18%", salesInterstate: "", purchaseInterstate: "",
        cgstOutput: "Output CGST", sgstOutput: "Output SGST", igstOutput: "Output IGST",
        cgstInput: "Input CGST", sgstInput: "Input SGST", igstInput: "Input IGST",
        roundOff: "Round Off", cash: "Cash", bank: "HDFC Bank CA",
      },
    };
    await db.insert(s.settings).values({ key: TALLY_CONFIG_KEY, value: cfg }).onConflictDoNothing();
  }

  const [anyRun] = await db.select({ id: s.tallySyncRuns.id }).from(s.tallySyncRuns).limit(1);
  if (anyRun) return;

  // the practice Tally holds a small slice of the CRM masters, so the counts stay of that size
  const n = async (t: typeof s.customers | typeof s.vendors | typeof s.items) => Number((await db.select({ n: count() }).from(t))[0]?.n ?? 0);
  const [allCust, allVend, allItems] = await Promise.all([n(s.customers), n(s.vendors), n(s.items)]);
  const nCust = Math.min(allCust, 14), nVend = Math.min(allVend, 10), nItems = Math.min(allItems, 7);
  const [vendor] = await db.select({ name: s.vendors.name }).from(s.vendors).orderBy(asc(s.vendors.id)).limit(1);
  const vendorName = vendor?.name ?? "Vendor";

  // Tally balance snapshot = CRM net due per customer, with one deliberate difference and one Tally-only ledger
  const { customerOutstanding } = await import("@/lib/billing");
  const outs = (await customerOutstanding(db)).filter((o) => Math.abs(o.netDue) > 0.005);
  const rows = outs.map((o, k) => ({ ledger: o.name, closing: -Math.round(((k === 0 ? o.netDue + 1180 : o.netDue) + Number.EPSILON) * 100) / 100 }));
  rows.push({ ledger: "Cash Sales Counter", closing: -2360 });

  const stockChanged = Math.min(2, nItems);
  const daily: Partial<Record<PullDocKey, PullCounts>> = {
    customers: pc({ read: nCust, unchanged: nCust }),
    vendors: pc({ read: nVend, unchanged: nVend }),
    items: pc({ read: nItems, unchanged: nItems }),
    salesInvoices: pc({ read: 14, created: 3, unchanged: 11 }),
    creditNotes: pc({ read: 1, unchanged: 1 }),
    purchases: pc({ read: 9, created: 2, unchanged: 7 }),
    payments: pc({ read: 4, created: 1, unchanged: 3 }),
    stock: pc({ read: nItems, updated: stockChanged, unchanged: nItems - stockChanged }),
  };
  const halfHourly: Partial<Record<PullDocKey, PullCounts>> = {
    salesInvoices: pc({ read: 1, updated: 1 }),
    purchases: pc({ read: 1, failed: 1 }),
    stock: pc({ read: nItems, unchanged: nItems }),
  };
  const byHand: Partial<Record<PullDocKey, PullCounts>> = {
    stock: pc({ read: nItems, unchanged: nItems }),
  };

  const runs: { trigger: string; startedAt: Date; finishedAt: Date; status: string; counts: SyncCounts; errors: unknown[]; summary: string }[] = [
    {
      trigger: "cron", startedAt: hoursAgo(50), finishedAt: hoursAgo(49.98), status: "ok",
      counts: {
        pushed: {}, skipped: 0, failed: 0, warnings: 0, balances: null, scope: "full", pulledDocs: daily,
        pulled: { receipts: 2, applied: 2, amount: 48500, alreadyIn: 0, unmatched: 0 },
      },
      errors: [],
      summary: `From Tally: sales invoices: 3 new; purchase bills: 2 new; vendor payments: 1 new${stockChanged ? `; stock levels: ${stockChanged} changed` : ""}. 2 receipts applied (₹48,500.00)`,
    },
    {
      trigger: "schedule", startedAt: hoursAgo(26), finishedAt: hoursAgo(25.99), status: "partial",
      counts: {
        pushed: {}, skipped: 0, failed: 1, warnings: 1, balances: null, scope: "changes", pulledDocs: halfHourly,
        pulled: { receipts: 1, applied: 0, amount: 0, alreadyIn: 0, unmatched: 1 },
      },
      errors: [
        { entityType: "purchase_invoice", entityId: null, label: `Bill PB/26-27/0412 from ${vendorName}`, level: "error",
          message: "The bill total in Tally does not match its lines and tax, so it was not brought in. Correct the bill in Tally; it comes in on the next run" },
        { entityType: "tally_receipt", entityId: null, label: "Receipt 41 from Cash Sales Counter", level: "warning",
          message: "₹2,360.00 could not be matched to an open CRM invoice. Put the invoice number in the bill-wise reference or the narration in Tally, or record it in Billing" },
      ],
      summary: "From Tally: sales invoices: 1 changed. 1 receipt not matched. 1 error",
    },
    {
      trigger: "manual", startedAt: hoursAgo(3), finishedAt: hoursAgo(2.99), status: "ok",
      counts: {
        pushed: {}, skipped: 0, failed: 0, warnings: 0, scope: "changes", pulledDocs: byHand,
        pulled: { receipts: 1, applied: 0, amount: 0, alreadyIn: 1, unmatched: 0 },
        balances: { asOf: hoursAgo(2.99).toISOString(), rows },
      },
      errors: [],
      summary: "Nothing new in Tally",
    },
  ];
  await db.insert(s.tallySyncRuns).values(runs);
}
