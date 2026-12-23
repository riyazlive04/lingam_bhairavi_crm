/**
 * v8 cash bill: LBE's own format for small walk-in jobs (a single refill, a few spares), paid in advance or against
 * the service. Maintainer: Sirah Digital.
 *
 * How it fits the books (the choice, so nothing is counted twice):
 *   - A cash bill is a sales invoice row with docType "bill_of_supply" (no GST on any line) and billFormat
 *     "cash_bill". It has its own number series, LBE/CB/2026-27/0001 (Chakraa Fire: CF/CB/...).
 *   - Because it is an ordinary sales invoice row, receivables, payments, the customer ledger, the GST reports
 *     ("Without GST" side), the invoice register and the P&L count it exactly like any bill of supply.
 *   - Tally: one row is one voucher. When the connector sends to Tally it goes as a sales voucher without GST under
 *     its own LBE/CB number (tally_links keep it idempotent); when Tally is read only, an imported voucher with the
 *     same number is matched to it, not copied. So it is never posted twice.
 *   - A walk-in buyer who is not in the customer master is billed to one shared customer ("Walk-in customer (cash
 *     bill)"); the typed name and phone are kept on the bill (walkInName, walkInPhone) and printed.
 * Pure helpers plus one settings reader; safe to unit-test.
 */
import type { DB } from "@/db";
import { companySettingKey, type CompanyKey } from "./companies";
import { round2 } from "./format";
import { amountInWords } from "./billing";
import { rupeesWordsAfter } from "./print-company";

export const CASH_BILL_FORMAT = "cash_bill";
/** Name of the shared customer a walk-in cash bill is billed to. */
export const WALK_IN_CUSTOMER = "Walk-in customer (cash bill)";
export const CASH_BILL_DEFAULT_PAYMENT_NOTE = "100% payment in advance / Against the service";
export const CASH_BILL_MAX_LINES = 40;

export type CashBillSettings = { paymentNote: string };

export function parseCashBillSettings(raw: unknown): CashBillSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const note = typeof o.paymentNote === "string" ? o.paymentNote.trim().slice(0, 300) : "";
  return { paymentNote: note || CASH_BILL_DEFAULT_PAYMENT_NOTE };
}

/** Settings key "cashBill" (Linga Bhairavi) or "chakraa:cashBill". */
export async function getCashBillSettings(db: DB, company: CompanyKey = "lbe"): Promise<CashBillSettings> {
  try {
    const row = await db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, companySettingKey("cashBill", company)) });
    return parseCashBillSettings(row?.value);
  } catch {
    return parseCashBillSettings(undefined);
  }
}

export const isCashBill = (inv: { billFormat?: string | null }) => inv.billFormat === CASH_BILL_FORMAT;

export type CashBillLine = { itemId: number | null; description: string; qty: number; unit: string; rate: number; nextRefillDate?: string | null };

/** Amount per line (qty x rate, 2 decimals), total quantity and bill total. No GST on a cash bill. */
export function priceCashBill<L extends CashBillLine>(lines: L[]) {
  const priced = lines.map((l) => ({ ...l, rate: round2(l.rate), amount: round2(l.qty * round2(l.rate)) }));
  return {
    lines: priced,
    totalQty: round2(priced.reduce((s, l) => s + l.qty, 0)),
    total: round2(priced.reduce((s, l) => s + l.amount, 0)),
  };
}

/** "One Thousand Two Hundred Rupees only" for the "Total in words" row. */
export const cashBillWords = (total: number) => rupeesWordsAfter(amountInWords(total));

/** Who the bill is to: the typed walk-in name and phone win over the customer master. */
export function cashBillParty(inv: { walkInName?: string | null; walkInPhone?: string | null }, c: { name: string; phone?: string | null }) {
  const name = inv.walkInName?.trim() || c.name;
  const phone = inv.walkInPhone?.trim() || (inv.walkInName?.trim() ? "" : c.phone?.trim() ?? "");
  return { name, phone };
}
