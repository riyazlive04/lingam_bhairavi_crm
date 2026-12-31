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

// ================================================================ v10: party names that differ from Tally (flag only)
//
// Meeting 31 Dec 2026: staff typed customers by hand in the CRM ("marigold medaow", no GSTIN) while Tally has the proper
// ledger ("Marigold Meadows Club and Resort Pvt Ltd", with GSTIN). These pure helpers let the Tally import FLAG such cases.
// Nothing is ever renamed, merged or re-pointed automatically: the owner decides and fixes the customer in the CRM.

/** Words that say nothing about who the party is ("Pvt Ltd", "M/s"). */
const PARTY_NOISE = new Set(["pvt", "private", "ltd", "limited", "ms", "pvtltd"]);

/**
 * Lowercase, "&" as "and", punctuation as spaces, "M/s", "Pvt", "Private", "Ltd", "Limited" and "(P) Ltd" dropped,
 * spaces collapsed: "M/s. Marigold Meadows (P) Ltd." becomes "marigold meadows".
 */
export function normalisePartyName(s: string | null | undefined): string {
  const t = String(s ?? "").toLowerCase().replace(/&/g, " and ").replace(/\bm\s*\/\s*s\b/g, " ms ").replace(/[^a-z0-9]+/g, " ");
  const tokens = t.split(" ").filter(Boolean);
  const out: string[] = [];
  tokens.forEach((w, i) => {
    if (PARTY_NOISE.has(w)) return;
    // "(P) Ltd" / "P Limited"
    if (w === "p" && (tokens[i + 1] === "ltd" || tokens[i + 1] === "limited")) return;
    out.push(w);
  });
  return out.join(" ");
}

/** GSTIN without spaces or punctuation, upper case ("" when there is none). */
export function normaliseGstin(s: string | null | undefined): string {
  return String(s ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
}

/** Same party name after normalising (spaces ignored too, so "A.B.C Traders" is "ABC Traders"). */
export function samePartyName(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalisePartyName(a), nb = normalisePartyName(b);
  if (!na || !nb) return false;
  return na === nb || na.replace(/ /g, "") === nb.replace(/ /g, "");
}

/**
 * True when the CRM customer on an invoice is NOT the Tally party of the same voucher.
 * - `tally.crmId` is the CRM record the Tally ledger resolves to (link, name or GSTIN); the same record is never a difference.
 * - Both GSTINs present: equal is the same party, different is a difference (whatever the names say).
 * - Otherwise the normalised names decide.
 */
export function partiesDiffer(crm: { id: number; name: string; gstin: string | null }, tally: { name: string; gstin: string | null; crmId?: number | null }): boolean {
  if (tally.crmId != null && tally.crmId === crm.id) return false;
  const a = normaliseGstin(crm.gstin), b = normaliseGstin(tally.gstin);
  if (a && b) return a !== b;
  return !samePartyName(crm.name, tally.name);
}

/** Common words that do not tell two parties apart. */
const PARTY_GENERIC = new Set([
  "sri", "shri", "shree", "sree", "the", "and", "of", "co", "company", "traders", "trading", "enterprise", "enterprises",
  "industries", "industry", "agency", "agencies", "services", "service", "solutions", "india", "group", "corporation", "corp",
]);

/** Optimal string alignment distance (Levenshtein plus swapping two neighbouring letters). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** 0 to 1. Edit distance, or for words of 4+ letters that start alike, the share of letters in common ("medaow" ~ "meadows"). */
function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  let s = 1 - editDistance(a, b) / Math.max(a.length, b.length);
  if (a[0] === b[0] && Math.min(a.length, b.length) >= 4) {
    const left = new Map<string, number>();
    for (const c of a) left.set(c, (left.get(c) ?? 0) + 1);
    let common = 0;
    for (const c of b) { const n = left.get(c) ?? 0; if (n > 0) { common++; left.set(c, n - 1); } }
    s = Math.max(s, (2 * common) / (a.length + b.length));
  }
  return s;
}

const WORD_MATCH = 0.8;
/** a CRM name scoring this much against a Tally name is reported as a possible duplicate */
export const LIKELY_DUPLICATE = 0.8;

const distinctiveWords = (normalised: string) => {
  const all = normalised.split(" ").filter(Boolean);
  const kept = all.filter((w) => !PARTY_GENERIC.has(w));
  return kept.length ? kept : all;
};

/**
 * How much two party names look alike, 0 to 1. The words of the shorter name (common words such as "Traders" left out)
 * are looked for in the longer one, allowing typing slips, so "marigold medaow" scores high against
 * "Marigold Meadows Club and Resort Pvt Ltd" while "Sri Murugan Traders" and "Sri Balaji Traders" do not.
 * A one-word name counts only when it has 4+ letters and matches the first word of the other name.
 */
export function partyNameSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const na = normalisePartyName(a), nb = normalisePartyName(b);
  if (!na || !nb) return 0;
  if (na === nb || na.replace(/ /g, "") === nb.replace(/ /g, "")) return 1;
  const wa = distinctiveWords(na), wb = distinctiveWords(nb);
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  if (!short.length || short.every((w) => w.length < 3)) return 0;
  const used = new Set<number>();
  let total = 0;
  for (const w of short) {
    let best = 0, at = -1;
    long.forEach((l, i) => { if (used.has(i)) return; const v = wordSimilarity(w, l); if (v > best) { best = v; at = i; } });
    if (best >= WORD_MATCH) { used.add(at); total += best; }
  }
  let score = total / short.length;
  if (short.length === 1 && (short[0].length < 4 || !used.has(0))) score = Math.min(score, 0.5);
  return Math.round(score * 100) / 100;
}

export type PartyCandidate = { id: number; name: string; gstin: string | null; /** already linked to a Tally ledger */ linked?: boolean };
export type LikelyDuplicate = { id: number; name: string; gstin: string | null; reason: "gstin" | "name"; score: number };

/**
 * Finder for CRM customers that look like a Tally ledger with no exact match: the same GSTIN (any customer), or a
 * customer WITHOUT a GSTIN and not linked to Tally whose name looks alike (partyNameSimilarity >= LIKELY_DUPLICATE).
 * Names are only compared within customers sharing the first two letters of a word, so thousands of customers stay quick.
 */
export function makeDuplicateFinder(candidates: PartyCandidate[]) {
  const byGstin = new Map<string, PartyCandidate[]>();
  const byPrefix = new Map<string, Set<number>>();
  const prefixes = (name: string) => new Set(distinctiveWords(normalisePartyName(name)).filter((w) => w.length >= 2).map((w) => w.slice(0, 2)));
  candidates.forEach((c, i) => {
    const g = normaliseGstin(c.gstin);
    if (g) { const l = byGstin.get(g) ?? []; l.push(c); byGstin.set(g, l); return; }
    if (c.linked) return;
    for (const p of prefixes(c.name)) { const s = byPrefix.get(p) ?? new Set<number>(); s.add(i); byPrefix.set(p, s); }
  });
  return (tally: { name: string; gstin: string | null }, limit = 3): LikelyDuplicate[] => {
    const out: LikelyDuplicate[] = [];
    const g = normaliseGstin(tally.gstin);
    for (const c of (g && byGstin.get(g)) || []) out.push({ id: c.id, name: c.name, gstin: c.gstin, reason: "gstin", score: 1 });
    const seen = new Set<number>();
    for (const p of prefixes(tally.name)) for (const i of byPrefix.get(p) ?? []) seen.add(i);
    const byName: LikelyDuplicate[] = [];
    for (const i of seen) {
      const c = candidates[i];
      const score = partyNameSimilarity(c.name, tally.name);
      if (score >= LIKELY_DUPLICATE) byName.push({ id: c.id, name: c.name, gstin: c.gstin, reason: "name", score });
    }
    byName.sort((a, b) => b.score - a.score || a.id - b.id);
    return [...out, ...byName].slice(0, limit);
  };
}
