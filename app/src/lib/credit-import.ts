/**
 * Bulk credit limit update (Settings › Customers): a CSV or Excel sheet with "Customer name" and "Credit limit"
 * (and optionally "Credit days", stored as customers.paymentTermsDays). Customers are matched by exact name,
 * case-insensitive, ignoring extra spaces. Pure, so it is unit-tested. Maintainer: Sirah Digital.
 */
import type { Grid, GridCell } from "./boq-import";

export const CREDIT_IMPORT_MAX_ROWS = 5000;
export const CREDIT_IMPORT_MAX_BYTES = 2 * 1024 * 1024;

export type CreditRow = { row: number; name: string; creditLimit: number | null; creditDays: number | null; problem?: string };
export type CreditCustomer = { id: number; name: string; creditLimit: number; paymentTermsDays: number };
export type CreditMatch = {
  row: number; customerId: number; name: string;
  creditLimit: number; creditDays: number | null;
  before: { creditLimit: number; paymentTermsDays: number };
  /** false when the sheet's values equal what is already saved */
  changed: boolean;
};
export type CreditUnmatched = { row: number; name: string; reason: string };
export type CreditPreview = { matched: CreditMatch[]; unmatched: CreditUnmatched[]; hasDays: boolean };

export const normName = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const text = (c: GridCell | undefined) => (c == null ? "" : String(c).replace(/\s+/g, " ").trim());

const H_NAME = /^(customer|customer\s*name|client|client\s*name|name|party|party\s*name|company|company\s*name)$/i;
const H_LIMIT = /^(credit\s*limit|limit|credit\s*limit\s*\(?(rs\.?|inr|₹)?\)?|credit\s*amount)$/i;
const H_DAYS = /^(credit\s*days|credit\s*period|payment\s*terms(\s*\(?days\)?)?|payment\s*terms\s*days|days|terms)$/i;

/** "₹1,50,000.00" / "150000" / 150000 → 150000; blank → null; anything else → NaN. */
export function parseAmount(c: GridCell | undefined): number {
  if (c == null) return Number.NaN;
  if (typeof c === "number") return c;
  const s = c.replace(/[₹,\s]/g, "").replace(/^(rs\.?|inr)/i, "");
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

/** Finds the header row (first 10 rows) and reads the data rows under it. */
export function parseCreditGrid(grid: Grid): { rows: CreditRow[]; hasDays: boolean } | { error: string } {
  let header = -1;
  let cols = { name: -1, limit: -1, days: -1 };
  for (let r = 0; r < Math.min(grid.length, 10) && header < 0; r++) {
    const cells = (grid[r] ?? []).map((c) => text(c).replace(/[:*]+$/, ""));
    const name = cells.findIndex((c) => H_NAME.test(c));
    const limit = cells.findIndex((c) => H_LIMIT.test(c));
    if (name >= 0 && limit >= 0) { header = r; cols = { name, limit, days: cells.findIndex((c) => H_DAYS.test(c)) }; }
  }
  if (header < 0) return { error: "Could not find the header row. The first row should have the columns Customer name and Credit limit (and optionally Credit days)." };
  const rows: CreditRow[] = [];
  for (let r = header + 1; r < grid.length; r++) {
    const g = grid[r] ?? [];
    const name = text(g[cols.name]);
    const limitCell = g[cols.limit];
    const daysCell = cols.days >= 0 ? g[cols.days] : null;
    if (!name && text(limitCell) === "" && text(daysCell ?? null) === "") continue; // blank line
    if (rows.length >= CREDIT_IMPORT_MAX_ROWS) return { error: `At most ${CREDIT_IMPORT_MAX_ROWS.toLocaleString("en-IN")} rows can be imported at once.` };
    const out: CreditRow = { row: r + 1, name, creditLimit: null, creditDays: null };
    const limit = parseAmount(limitCell);
    const daysText = text(daysCell ?? null);
    const days = daysText === "" ? null : parseAmount(daysCell ?? null);
    if (!name) out.problem = "No customer name";
    else if (!Number.isFinite(limit) || limit < 0 || limit > 1e11) out.problem = "Credit limit must be a number of 0 or more";
    else if (days != null && (!Number.isInteger(days) || days < 0 || days > 365)) out.problem = "Credit days must be a whole number from 0 to 365";
    else { out.creditLimit = Math.round(limit * 100) / 100; out.creditDays = days; }
    rows.push(out);
  }
  if (!rows.length) return { error: "The file has a header row but no customers under it." };
  return { rows, hasDays: cols.days >= 0 };
}

/** Exact name match (case-insensitive). Duplicates in the sheet or among customers are left unmatched with a reason. */
export function matchCreditRows(rows: CreditRow[], customers: CreditCustomer[], hasDays: boolean): CreditPreview {
  const byName = new Map<string, CreditCustomer[]>();
  for (const c of customers) {
    const k = normName(c.name);
    byName.set(k, [...(byName.get(k) ?? []), c]);
  }
  const counts = new Map<string, number>();
  for (const r of rows) if (r.name) counts.set(normName(r.name), (counts.get(normName(r.name)) ?? 0) + 1);

  const matched: CreditMatch[] = [];
  const unmatched: CreditUnmatched[] = [];
  for (const r of rows) {
    const k = normName(r.name);
    const hits = byName.get(k) ?? [];
    if (r.problem || r.creditLimit == null) unmatched.push({ row: r.row, name: r.name, reason: r.problem ?? "Invalid row" });
    else if ((counts.get(k) ?? 0) > 1) unmatched.push({ row: r.row, name: r.name, reason: "This customer appears more than once in the file" });
    else if (!hits.length) unmatched.push({ row: r.row, name: r.name, reason: "No customer with this exact name" });
    else if (hits.length > 1) unmatched.push({ row: r.row, name: r.name, reason: "More than one customer has this name. Update them on the customer page" });
    else {
      const c = hits[0];
      const creditDays = hasDays ? r.creditDays : null;
      matched.push({
        row: r.row, customerId: c.id, name: c.name, creditLimit: r.creditLimit, creditDays,
        before: { creditLimit: c.creditLimit, paymentTermsDays: c.paymentTermsDays },
        changed: c.creditLimit !== r.creditLimit || (creditDays != null && creditDays !== c.paymentTermsDays),
      });
    }
  }
  return { matched, unmatched, hasDays };
}
