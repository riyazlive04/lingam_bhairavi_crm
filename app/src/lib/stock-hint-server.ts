/**
 * Free stock per item for the BOQ and quotation editors, in one batch (no query per line).
 * Only for people who may read stock (rbac "stock"; the site engineer may not since v10).
 */
import "server-only";
import { inArray } from "drizzle-orm";
import { items } from "@/db/schema";
import { canRead, type Who } from "./rbac";
import { stockPositions } from "./stock";
import type { Executor } from "./items";
import type { StockHints } from "./stock-hint";

/** Most item ids looked up at once (a long BOQ has a few hundred lines). */
export const MAX_HINT_ITEMS = 2000;

export const canSeeStockHints = (who: Who) => canRead(who, "stock");

/**
 * itemId → { free, uom } for every given item that exists. free = on hand − reserved (src/lib/stock.ts).
 * Two queries for stock (stockPositions) and one for units, whatever the number of lines.
 */
export async function freeStockHints(db: Executor, itemIds: readonly (number | null | undefined)[]): Promise<StockHints> {
  const ids = [...new Set(itemIds.filter((id): id is number => Number.isInteger(id) && (id as number) > 0))].slice(0, MAX_HINT_ITEMS);
  const out: StockHints = {};
  if (!ids.length) return out;
  const [pos, units] = await Promise.all([
    stockPositions(db, ids),
    db.select({ id: items.id, uom: items.uom }).from(items).where(inArray(items.id, ids)),
  ]);
  for (const u of units) out[u.id] = { free: pos.get(u.id)?.available ?? 0, uom: u.uom };
  return out;
}
