/**
 * "This invoice already came from Tally" checks.
 *
 * Staff now key invoices into the CRM by hand while the client's Tally history is also imported (Tally to CRM only).
 * Records that came from Tally carry a tally_links row whose hash starts with "pulled". Before a hand-entered invoice
 * is saved, these helpers look for a Tally-pulled, not-cancelled invoice that looks like the same bill:
 *
 * - Sales: the CRM numbers its own invoices, so numbers cannot be compared. Same customer, total within ₹1 and
 *   invoice date within 15 days either side.
 * - Purchase: same vendor, and either the supplier invoice number is equal after normalising (see normaliseInvoiceNo)
 *   or the total is within ₹1 and the date within 15 days either side.
 *
 * The form shows the matches in a popup; the server refuses to save unless the user confirmed (confirmTallyDuplicate=1).
 */
import { and, eq, gte, like, lte, ne, sql } from "drizzle-orm";
import { purchaseInvoices, salesInvoices, tallyLinks } from "@/db/schema";
import { addDays, round2 } from "@/lib/format";
import type { Executor } from "@/lib/items";

export const TALLY_DUP_DAYS = 15;
export const TALLY_DUP_AMOUNT = 1;
/** Form field the popup sets when the user chooses "Save anyway". */
export const TALLY_CONFIRM_FIELD = "confirmTallyDuplicate";

export type TallyDuplicate = {
  id: number;
  /** CRM number (sales) or supplier invoice number (purchase) */
  number: string;
  tallyVoucherNo: string | null;
  invoiceDate: string;
  total: number;
};
/** What the popup's check action returns. */
export type TallyCheckResult = { matches: TallyDuplicate[] };

/**
 * Lowercase, keep only letters and digits, and drop leading zeros of every run of digits,
 * so "INV/0012", "inv-12" and "INV 012" all become "inv12".
 */
export function normaliseInvoiceNo(s: string): string {
  // zeros first, while separators still split the numbers ("SR/24-25/007" is sr 24 25 7)
  return s.toLowerCase().replace(/(^|[^0-9])0+(?=[0-9])/g, "$1").replace(/[^a-z0-9]/g, "");
}

/** Whole days between two YYYY-MM-DD dates (absolute). */
export function daysApart(a: string, b: string): number {
  return Math.abs(Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 86_400_000;
}

export function nearAmountAndDate(a: { invoiceDate: string; total: number }, b: { invoiceDate: string; total: number }): boolean {
  return Math.abs(Number(a.total) - Number(b.total)) <= TALLY_DUP_AMOUNT + 1e-9 && daysApart(a.invoiceDate, b.invoiceDate) <= TALLY_DUP_DAYS;
}

/** True when a Tally-pulled purchase bill looks like the one being entered. */
export function purchaseLooksSame(entered: { invoiceNo: string; invoiceDate: string; total: number }, pulled: { number: string; invoiceDate: string; total: number }): boolean {
  const n = normaliseInvoiceNo(entered.invoiceNo);
  if (n && n === normaliseInvoiceNo(pulled.number)) return true;
  return nearAmountAndDate(entered, pulled);
}

/** Sales invoice total exactly as createInvoice works it out (rates to paise, GST per line, no GST on a bill of supply). */
export function salesInvoiceTotal(lines: { qty: number; rate: number; gstRate: number }[], noGst: boolean): number {
  let subtotal = 0, tax = 0;
  for (const l of lines) {
    const amount = round2(Number(l.qty) * round2(Number(l.rate)));
    subtotal += amount;
    tax += noGst ? 0 : (amount * Number(l.gstRate)) / 100;
  }
  return round2(round2(subtotal) + round2(tax));
}

const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const pulled = like(tallyLinks.hash, "pulled%");
const LIMIT = 10;

/** Tally-pulled, not-cancelled sales invoices of this customer with a total within ₹1 and a date within 15 days. */
export async function findTallySalesDuplicates(db: Executor, p: { customerId: number; invoiceDate: string; total: number; exceptId?: number }): Promise<TallyDuplicate[]> {
  if (!p.customerId || !isIsoDate(p.invoiceDate) || !Number.isFinite(p.total)) return [];
  const rows = await db.select({
    id: salesInvoices.id, number: salesInvoices.number, tallyVoucherNo: tallyLinks.tallyVoucherNo, invoiceDate: salesInvoices.invoiceDate, total: salesInvoices.total,
  }).from(salesInvoices)
    .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "sales_invoice"), eq(tallyLinks.entityId, salesInvoices.id)))
    .where(and(
      eq(salesInvoices.customerId, p.customerId), ne(salesInvoices.status, "cancelled"), pulled,
      gte(salesInvoices.invoiceDate, addDays(p.invoiceDate, -TALLY_DUP_DAYS)), lte(salesInvoices.invoiceDate, addDays(p.invoiceDate, TALLY_DUP_DAYS)),
      sql`abs(${salesInvoices.total} - ${p.total}) <= ${TALLY_DUP_AMOUNT + 1e-9}`,
      p.exceptId ? ne(salesInvoices.id, p.exceptId) : undefined,
    ))
    .orderBy(salesInvoices.invoiceDate).limit(LIMIT);
  return rows.map((r) => ({ ...r, total: Number(r.total) }));
}

/** Tally-pulled, not-cancelled purchase bills of this vendor whose number normalises the same, or whose total and date are close. */
export async function findTallyPurchaseDuplicates(db: Executor, p: { vendorId: number; invoiceNo: string; invoiceDate: string; total: number; exceptId?: number }): Promise<TallyDuplicate[]> {
  if (!p.vendorId || !isIsoDate(p.invoiceDate)) return [];
  // One vendor's pulled bills are a modest list; the number rule is easier to keep exact in TypeScript than in SQL.
  const rows = await db.select({
    id: purchaseInvoices.id, number: purchaseInvoices.invoiceNo, tallyVoucherNo: tallyLinks.tallyVoucherNo, invoiceDate: purchaseInvoices.invoiceDate, total: purchaseInvoices.total,
  }).from(purchaseInvoices)
    .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "purchase_invoice"), eq(tallyLinks.entityId, purchaseInvoices.id)))
    .where(and(eq(purchaseInvoices.vendorId, p.vendorId), ne(purchaseInvoices.status, "cancelled"), pulled, p.exceptId ? ne(purchaseInvoices.id, p.exceptId) : undefined))
    .orderBy(purchaseInvoices.invoiceDate);
  const entered = { invoiceNo: p.invoiceNo ?? "", invoiceDate: p.invoiceDate, total: Number.isFinite(p.total) ? p.total : NaN };
  return rows.map((r) => ({ ...r, total: Number(r.total) })).filter((r) => purchaseLooksSame(entered, r)).slice(0, LIMIT);
}

/**
 * The bill with exactly this vendor and supplier invoice number (case ignored), if it came from Tally.
 * Used to word the hard "already entered" refusal.
 */
export async function pulledPurchaseWithSameNo(db: Executor, vendorId: number, invoiceNo: string, exceptId?: number): Promise<{ id: number; invoiceNo: string; broughtInOn: Date } | null> {
  const [r] = await db.select({ id: purchaseInvoices.id, invoiceNo: purchaseInvoices.invoiceNo, broughtInOn: purchaseInvoices.createdAt }).from(purchaseInvoices)
    .innerJoin(tallyLinks, and(eq(tallyLinks.entityType, "purchase_invoice"), eq(tallyLinks.entityId, purchaseInvoices.id)))
    .where(and(eq(purchaseInvoices.vendorId, vendorId), sql`lower(${purchaseInvoices.invoiceNo}) = lower(${invoiceNo})`, pulled, exceptId ? ne(purchaseInvoices.id, exceptId) : undefined))
    .limit(1);
  return r ?? null;
}

/** True when the form carries the "Save anyway" confirmation. */
export const tallyDuplicateConfirmed = (fd: FormData) => fd.get(TALLY_CONFIRM_FIELD) === "1";

/** Server refusal when matches exist and the user did not confirm. Plain English for the flash message. */
export function tallyDuplicateMessage(kind: "sales" | "purchase", m: TallyDuplicate[]): string {
  const list = m.slice(0, 3).map((x) => (kind === "sales" ? (x.tallyVoucherNo ? `Tally voucher ${x.tallyVoucherNo} (${x.number})` : x.number) : `bill ${x.number}`)).join(", ");
  return `This looks like ${kind === "sales" ? "an invoice" : "a bill"} already brought in from Tally: ${list}${m.length > 3 ? ` and ${m.length - 3} more` : ""}. Open it instead, or confirm "Save anyway" in the popup to save it again.`;
}
