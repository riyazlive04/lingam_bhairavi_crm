/** Atomic document numbering, e.g. nextNumber(db, "quotation") -> "LBE/Q/2026-27/0019" */
import "server-only";
import { sql } from "drizzle-orm";
import type { DB } from "@/db";
import { financialYear, todayIST } from "./format";
import { DEFAULT_COMPANY, companyPrefix, type CompanyKey } from "./companies";

const PREFIX: Record<string, string> = {
  quotation: "LBE/Q", sales_order: "LBE/SO", sales_invoice: "LBE/INV", bill_of_supply: "LBE/BOS", delivery: "LBE/DC",
  purchase_order: "LBE/PO", sales_return: "LBE/CN", purchase_return: "LBE/DN", amc: "LBE/AMC", service_call: "LBE/SC", receipt: "LBE/RCPT", lead: "LBE/LD", site_survey: "LBE/SS",
  // v8: cash bills (a bill of supply in LBE's own cash bill format) and fire fighting training reports
  cash_bill: "LBE/CB", training_report: "LBE/TR",
  // v8: proforma invoice (not a tax invoice) raised after order acceptance
  proforma: "LBE/PI",
};

export async function nextSeq(db: DB, key: string): Promise<number> {
  const r = await db.execute(sql`INSERT INTO sequences(key, value) VALUES (${key}, 1)
    ON CONFLICT (key) DO UPDATE SET value = sequences.value + 1 RETURNING value`);
  const rows = (r as unknown as { rows: { value: number }[] }).rows;
  return Number(rows[0].value);
}

/** Sequence key: LBE keeps its pre-v7 keys ("quotation:2026-27"); Chakraa Fire counts on its own ("chakraa:quotation:2026-27"). */
const seqKey = (company: CompanyKey, key: string) => (company === DEFAULT_COMPANY ? key : `${company}:${key}`);

/**
 * kinds: quotation | sales_order | sales_invoice | delivery | expense | project (and the v2/v3 kinds above).
 * v7: each company has its own series. LBE numbers are unchanged (LBE/Q/2026-27/0019, EXP-0001, PRJ-2026-001);
 * Chakraa Fire's are CF/Q/2026-27/0001, CF-EXP-0001 and CF-PRJ-2026-001.
 */
export async function nextNumber(db: DB, kind: string, date = todayIST(), company: CompanyKey = DEFAULT_COMPANY): Promise<string> {
  if (kind === "expense") return `${companyPrefix("EXP", company)}-${String(await nextSeq(db, seqKey(company, "expense"))).padStart(4, "0")}`;
  if (kind === "project") {
    const y = date.slice(0, 4);
    return `${companyPrefix("PRJ", company)}-${y}-${String(await nextSeq(db, seqKey(company, `project:${y}`))).padStart(3, "0")}`;
  }
  const fy = financialYear(date);
  if (kind === "sales_invoice" && company === DEFAULT_COMPANY) return nextTallyInvoiceNumber(db, fy);
  const n = await nextSeq(db, seqKey(company, `${kind}:${fy}`));
  return `${companyPrefix(PREFIX[kind] ?? kind.toUpperCase(), company)}/${fy}/${String(n).padStart(4, "0")}`;
}

/** "2026-27" -> "LBE/26-27/" : the prefix of LBE's tax invoice series as Tally numbers it (LBE/26-27/414). */
export const tallyInvoicePrefix = (fy: string) => `LBE/${fy.slice(2)}/`;

/**
 * LBE tax invoices continue the Tally series (client, 25 Dec 2026): LBE/26-27/415 follows Tally's LBE/26-27/414, with
 * no zero padding. The counter never goes below the highest number of this pattern already in the CRM (Tally imports
 * included), so the first CRM invoice of a year picks up where Tally stopped and an imported number is never reused.
 * Invoices issued before the change keep their LBE/INV/2026-27/0001 numbers.
 */
async function nextTallyInvoiceNumber(db: DB, fy: string): Promise<string> {
  const prefix = tallyInvoicePrefix(fy);
  const pattern = `^${prefix}([0-9]{1,9})$`; // the prefix has only letters, digits, "/" and "-": nothing to escape
  const r = await db.execute(sql`INSERT INTO sequences(key, value)
    VALUES (${`sales_invoice:tally:${fy}`}, (SELECT coalesce(max((substring(number from ${pattern}))::int), 0) + 1 FROM sales_invoices WHERE number LIKE ${prefix + "%"}))
    ON CONFLICT (key) DO UPDATE SET value = GREATEST(sequences.value + 1, EXCLUDED.value) RETURNING value`);
  const rows = (r as unknown as { rows: { value: number }[] }).rows;
  return `${prefix}${Number(rows[0].value)}`;
}
