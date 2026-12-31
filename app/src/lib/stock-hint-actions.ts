"use server";
/**
 * Quotation editor: free stock for the item-linked lines on screen, fetched in one call whenever the set of linked
 * items changes. Read-only. Returns nothing for people who may not read stock.
 */
import { z } from "zod";
import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { MAX_HINT_ITEMS, canSeeStockHints, freeStockHints } from "./stock-hint-server";
import type { StockHints } from "./stock-hint";

const Ids = z.array(z.number().int().positive()).max(MAX_HINT_ITEMS);

export async function loadStockHints(itemIds: number[]): Promise<StockHints> {
  const user = await getSession();
  if (!user || user.mustChangePassword || !canSeeStockHints(user)) return {};
  const parsed = Ids.safeParse(itemIds);
  if (!parsed.success) return {};
  return freeStockHints(await getDb(), parsed.data);
}
