/**
 * AMC billing: which billing periods of a contract already have a live (not cancelled) invoice.
 * The period split itself is pure and lives in lib/amc (billingSchedule / nextBillablePeriod).
 */
import "server-only";
import { and, asc, eq, inArray, isNull, like, ne, or } from "drizzle-orm";
import type { DB } from "@/db";
import { amcContracts, salesInvoiceLines, salesInvoices } from "@/db/schema";
import { billingSchedule, parseLegacyAmcChargeLine } from "./amc";
import { audit } from "./audit";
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

export type LegacyAmcLinkReport = {
  linked: { invoice: string; contract: string; period: number }[];
  /** a second live invoice for a period that already has one: left unlinked for Accounts to review (possible double billing) */
  duplicates: { invoice: string; contract: string; period: number; billedOn: string }[];
  /** "AMC charges:" lines that name no matching contract of the invoice's customer, or dates that are not one of its periods */
  unmatched: string[];
};

/**
 * One-time step for invoices raised before invoices were tied to an AMC period: reads the line the invoice
 * form wrote ("AMC charges: <contract number>, <from> to <to>") and links the invoice to that contract and
 * period. Only exact matches are linked (same customer, dates equal to one billing period). When two live
 * invoices bill the same period, the earlier one is linked and the later one is reported as a duplicate.
 * Safe to run again: it only looks at invoices that are not linked yet.
 */
export async function linkLegacyAmcInvoices(db: DB): Promise<LegacyAmcLinkReport> {
  const report: LegacyAmcLinkReport = { linked: [], duplicates: [], unmatched: [] };
  const rows = await db
    .select({ id: salesInvoices.id, number: salesInvoices.number, customerId: salesInvoices.customerId, description: salesInvoiceLines.description })
    .from(salesInvoices)
    .innerJoin(salesInvoiceLines, eq(salesInvoiceLines.invoiceId, salesInvoices.id))
    .where(and(isNull(salesInvoices.amcContractId), ne(salesInvoices.status, "cancelled"), like(salesInvoiceLines.description, "AMC charges:%")))
    .orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.id), asc(salesInvoiceLines.id));
  if (!rows.length) return report;

  const parsed = rows.map((r) => ({ ...r, line: parseLegacyAmcChargeLine(r.description) }));
  const numbers = [...new Set(parsed.map((r) => r.line?.contractNumber).filter((v): v is string => !!v))];
  const contracts = numbers.length ? await db.select().from(amcContracts).where(inArray(amcContracts.number, numbers)) : [];
  const byNumber = new Map(contracts.map((k) => [k.number, k]));
  const seen = new Set<number>();
  const touched = new Set<number>();

  for (const r of parsed) {
    if (seen.has(r.id)) continue; // an invoice is tied to one period: its first AMC line decides
    seen.add(r.id);
    const k = r.line ? byNumber.get(r.line.contractNumber) : undefined;
    const per = k && k.customerId === r.customerId
      ? billingSchedule(k.startDate, k.endDate, Number(k.value), k.billingFrequency).find((p) => p.from === r.line!.from && p.to === r.line!.to)
      : undefined;
    if (!k || !per) { report.unmatched.push(r.number); continue; }
    const [taken] = await db.select({ number: salesInvoices.number }).from(salesInvoices)
      .where(and(eq(salesInvoices.amcContractId, k.id), eq(salesInvoices.amcPeriodIndex, per.index), ne(salesInvoices.status, "cancelled"))).limit(1);
    if (taken) {
      report.duplicates.push({ invoice: r.number, contract: k.number, period: per.index, billedOn: taken.number });
      await audit(db, null, "update", "sales_invoice", r.id, { note: `Possible double billing: AMC ${k.number} period ${per.index} is already billed on ${taken.number}`, via: "legacy AMC link" });
      continue;
    }
    await db.update(salesInvoices).set({ amcContractId: k.id, amcPeriodIndex: per.index }).where(eq(salesInvoices.id, r.id));
    await audit(db, null, "update", "sales_invoice", r.id, { amcContractId: k.id, amcPeriod: per.index, via: "legacy AMC link" });
    report.linked.push({ invoice: r.number, contract: k.number, period: per.index });
    touched.add(k.id);
  }
  for (const id of touched) await refreshNextBillingDate(db, id);
  return report;
}

/** Live invoices whose line text names this contract ("AMC charges: <number>, ...") but that are not tied to a period. */
export async function unlinkedAmcInvoices(db: DbOrTx, contractId: number, contractNumber: string): Promise<{ id: number; number: string }[]> {
  const rows = await db.selectDistinct({ id: salesInvoices.id, number: salesInvoices.number })
    .from(salesInvoices)
    .innerJoin(salesInvoiceLines, eq(salesInvoiceLines.invoiceId, salesInvoices.id))
    .where(and(
      ne(salesInvoices.status, "cancelled"),
      like(salesInvoiceLines.description, `AMC charges: ${contractNumber.replace(/[%_\\]/g, "\\$&")},%`),
      or(isNull(salesInvoices.amcContractId), ne(salesInvoices.amcContractId, contractId)),
    ));
  return rows;
}
