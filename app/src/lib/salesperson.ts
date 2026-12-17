/**
 * v9 salesperson on documents (owner, Dec 2026): quotations, customer orders (the customer's PO), proformas,
 * invoices / cash bills and AMC contracts carry an optional `salesperson_id` (users.id). It is never required.
 *
 * Defaults: a new quotation gets the current user when they are Sales; an order takes its quotation's salesperson
 * (else the quotation's preparedBy when that person is Sales or Owner); a proforma or an invoice takes its order's.
 * Reports filter with the URL param `sp`: "me", a user id, or "none" (not set). Sales users always see their own.
 * Maintainer: Sirah Digital.
 */
import { eq, isNull, type SQL, type AnyColumn } from "drizzle-orm";
import type { Role } from "./constants";

/** Roles that can be picked as a salesperson. */
export const SALESPERSON_ROLES: Role[] = ["sales", "admin"];
export const isSalespersonRole = (role: string | null | undefined) => role === "sales" || role === "admin";

/** Roles that get the salesperson filter on reports and lists (Sales sees only their own). */
export const canFilterBySalesperson = (role: Role | undefined) => !!role && role !== "sales";

export type SpFilter = number | "none" | null;

/**
 * Reads the `sp` URL param. "me" = the user; a number = that user; "none" = documents with no salesperson;
 * anything else = everyone. A Sales user is always held to their own documents.
 */
export function resolveSp(user: { id: number; role: Role }, raw: string | undefined | null): SpFilter {
  if (!canFilterBySalesperson(user.role)) return user.id;
  return readSp(user, raw);
}

/** Reads the `sp` URL param on document lists, where every reader may filter (no forcing for Sales). */
export function readSp(user: { id: number }, raw: string | undefined | null): SpFilter {
  if (!raw) return null;
  if (raw === "me") return user.id;
  if (raw === "none") return "none";
  return /^\d+$/.test(raw) ? Number(raw) : null;
}

/** WHERE for a salesperson column (undefined = no filter). */
export function spWhere(col: AnyColumn, f: SpFilter): SQL | undefined {
  if (f == null) return undefined;
  return f === "none" ? isNull(col) : eq(col, f);
}

/** The `sp` value to put back into links and export URLs (empty = no filter). */
export const spParam = (f: SpFilter) => (f == null ? "" : String(f));

/** Reads the optional salesperson from a form ("" or "0" = not set). */
export function salespersonFromForm(v: FormDataEntryValue | null | undefined): number | null {
  const s = String(v ?? "").trim();
  return /^\d+$/.test(s) && Number(s) > 0 ? Number(s) : null;
}

/** Keeps the filter as an AND-able list (handy for `and(...conds)`). */
export const spConds = (col: AnyColumn, f: SpFilter): SQL[] => {
  const w = spWhere(col, f);
  return w ? [w] : [];
};
