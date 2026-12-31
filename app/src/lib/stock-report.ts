/**
 * Stock on hand list, shared by the Stock page and its Excel download so both always show the same rows.
 * Client, 31 Dec 2026: "stock report".
 */
import "server-only";
import { and, asc, eq, ilike, or, type SQL } from "drizzle-orm";
import { items } from "@/db/schema";
import { SYSTEMS } from "./constants";
import { round2 } from "./format";
import { latestCostOf, type Executor } from "./items";
import { stockPositions, type StockPosition } from "./stock";

export type StockSearch = { q?: string; system?: string; low?: string; all?: string };
export type StockFilters = { q?: string; system: string; low: boolean; all: boolean };

export function parseStockFilters(sp: StockSearch): StockFilters {
  return { q: sp.q?.trim() || undefined, system: sp.system && sp.system in SYSTEMS ? sp.system : "", low: sp.low === "1", all: sp.all === "1" };
}

export type StockRow = StockPosition & {
  it: typeof items.$inferSelect;
  /** latest cost (rule 1), 0 when unknown */
  cost: number;
  /** max(0, on hand) × latest cost */
  value: number;
  /** available at or below the reorder level (only when a reorder level is set) */
  low: boolean;
};

/**
 * Every active item matching the search, with its stock position. tracked = items with stock, reservations or a
 * reorder level; shown = what the list shows (tracked, or every item with "all", then only low ones with "low").
 */
export async function stockReport(db: Executor, f: StockFilters) {
  const conds: (SQL | undefined)[] = [eq(items.active, true)];
  if (f.system) conds.push(eq(items.system, f.system));
  if (f.q) {
    const like = `%${f.q}%`;
    conds.push(or(ilike(items.code, like), ilike(items.name, like), ilike(items.size, like), ilike(items.make, like)));
  }
  const [allItems, pos] = await Promise.all([
    db.select().from(items).where(and(...conds)).orderBy(asc(items.system), asc(items.groupName), asc(items.code)),
    stockPositions(db),
  ]);
  const rows: StockRow[] = allItems.map((it) => {
    const p = pos.get(it.id) ?? { onHand: 0, reserved: 0, available: 0 };
    const cost = latestCostOf(it).rate ?? 0;
    const low = it.reorderLevel > 0 && p.available <= it.reorderLevel;
    return { it, ...p, cost, value: round2(Math.max(0, p.onHand) * cost), low };
  });
  const tracked = rows.filter((r) => r.onHand !== 0 || r.reserved !== 0 || r.it.reorderLevel > 0);
  let shown = f.all ? rows : tracked;
  if (f.low) shown = shown.filter((r) => r.low);
  return { rows, tracked, shown, pos };
}

/** "Out of stock", "Low" or "" (the Stock level column). */
export const stockLevelLabel = (r: Pick<StockRow, "low" | "available">) => (r.low ? (r.available <= 0 ? "Out of stock" : "Low") : "");
