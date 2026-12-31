/**
 * Free stock hint shown under a BOQ / quotation line linked to an item (client meeting, 31 Dec 2026:
 * "integrate the stock in the BOQ"). Client-safe: the type and the text only. Server side: stock-hint-server.ts.
 */
import { qty } from "./format";

/** free = on hand less reserved (stockPositions().available); uom = the item's unit */
export type StockHint = { free: number; uom: string };
export type StockHints = Record<number, StockHint>;

/** "In stock: 12 Nos", or "Not in stock" when nothing is free. */
export function stockHintText(h: StockHint): string {
  return h.free > 0 ? `In stock: ${qty(h.free)} ${h.uom}` : "Not in stock";
}
