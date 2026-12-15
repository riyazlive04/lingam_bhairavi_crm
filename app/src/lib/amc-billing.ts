/**
 * AMC billing: which billing periods of a contract already have a live (not cancelled) invoice.
 * The period split itself is pure and lives in lib/amc (billingSchedule / nextBillablePeriod).
 */
import "server-only";
import { and, asc, eq, ne } from "drizzle-orm";
import { amcContracts, salesInvoices } from "@/db/schema";
import { billingSchedule } from "./amc";
import type { DbOrTx } from "./orders";

export type AmcPeriodInvoice = { id: number; number: string; periodIndex: number; status: string; total: number; invoiceDate: string };

/** Live invoices raised against a contract's billing periods, oldest first. */
export async function amcPeriodInvoices(db: DbOrTx, contractId: number): Promise<AmcPeriodInvoice[]> {
  const rows = await db
    .select({ id: salesInvoices.id, number: salesInvoices.number, periodIndex: salesInvoices.amcPeriodIndex, status: salesInvoices.status, total: salesInvoices.total, invoiceDate: salesInvoices.invoiceDate })
    .from(salesInvoices)
    .where(and(eq(salesInvoices.amcContractId, contractId), ne(salesInvoices.status, "cancelled")))
    .orderBy(asc(salesInvoices.amcPeriodIndex), asc(salesInvoices.id));
  return rows.filter((r) => r.periodIndex != null).map((r) => ({ ...r, periodIndex: r.periodIndex!, total: Number(r.total) }));
}

/** Keep amc_contracts.next_billing_date on the start of the earliest unbilled period (null once every period is billed). */
export async function refreshNextBillingDate(db: DbOrTx, contractId: number): Promise<void> {
  const [k] = await db.select().from(amcContracts).where(eq(amcContracts.id, contractId));
  if (!k) return;
  const periods = billingSchedule(k.startDate, k.endDate, Number(k.value), k.billingFrequency);
  const billed = new Set((await amcPeriodInvoices(db, contractId)).map((i) => i.periodIndex));
  const next = periods.find((p) => !billed.has(p.index)) ?? null;
  await db.update(amcContracts).set({ nextBillingDate: next?.from ?? null }).where(eq(amcContracts.id, contractId));
}
