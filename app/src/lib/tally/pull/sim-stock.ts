/**
 * Demo-mode Tally answers for the stock pull, keyed by collection id. Maintainer: Sirah Digital.
 *
 * "LBE Pull Stock" returns the closing stock of a handful of CRM items (the first SIM_STOCK_SAMPLE items, by id, that
 * have stock in hand). Each closing balance is the CRM stock on hand WITHOUT the adjustments the stock pull itself made,
 * and the first item gets SIM_STOCK_DELTA more, as if someone had entered a purchase in Tally only. So the first pull
 * adjusts exactly that one item, and every later pull finds nothing to change (deterministic, no randomness).
 */
import "server-only";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { items, stockMovements, tallyLinks } from "@/db/schema";
import { round2 } from "@/lib/format";
import { tallyAmount, xmlEscape } from "../xml";
import type { SimHandler } from "./sim-registry";
import { simWrap } from "./sim-wrap";

export const SIM_STOCK_SAMPLE = 6;
export const SIM_STOCK_DELTA = 2;

const fmt = (n: number) => String(Number(n.toFixed(4)));

async function stockReply(db: DB): Promise<string> {
  // stock on hand per item, leaving out the stock pull's own adjustments ("adjust" rows with refType "tally")
  const sums = await db.select({
    itemId: stockMovements.itemId,
    qty: sql<number>`coalesce(sum(case when ${stockMovements.type} = 'adjust' and ${stockMovements.refType} = 'tally' then 0 else ${stockMovements.qty} end),0)`.mapWith(Number),
  }).from(stockMovements).groupBy(stockMovements.itemId).orderBy(asc(stockMovements.itemId));
  const sample = sums.filter((s) => Number(s.qty) > 0).slice(0, SIM_STOCK_SAMPLE);
  if (!sample.length) return simWrap("");
  const ids = sample.map((s) => s.itemId);
  const [rows, links] = await Promise.all([
    db.select({ id: items.id, name: items.name, uom: items.uom, lastPurchaseRate: items.lastPurchaseRate, listPrice: items.listPrice })
      .from(items).where(inArray(items.id, ids)),
    db.select({ id: tallyLinks.entityId, name: tallyLinks.tallyName }).from(tallyLinks)
      .where(and(eq(tallyLinks.entityType, "item"), inArray(tallyLinks.entityId, ids), isNotNull(tallyLinks.tallyName))),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const tallyName = new Map(links.map((l) => [l.id, l.name ?? ""]));
  const out: string[] = [];
  sample.forEach((s, i) => {
    const it = byId.get(s.itemId);
    if (!it) return;
    // the name Tally knows the item by: its link (set by the masters pull), else the CRM name
    const name = tallyName.get(it.id) || it.name;
    const qty = Number(s.qty) + (i === 0 ? SIM_STOCK_DELTA : 0);
    const rate = round2(Number(it.lastPurchaseRate ?? it.listPrice ?? 0));
    const uom = it.uom || "Nos";
    out.push(
      `<STOCKITEM NAME="${xmlEscape(name)}" RESERVEDNAME="">`,
      `<BASEUNITS>${xmlEscape(uom)}</BASEUNITS>`,
      `<CLOSINGBALANCE> ${fmt(qty)} ${xmlEscape(uom)}</CLOSINGBALANCE>`,
      // Tally writes the value of stock in hand as a debit (negative)
      `<CLOSINGVALUE>${tallyAmount(-qty * rate)}</CLOSINGVALUE>`,
      `<CLOSINGRATE>${tallyAmount(rate)}/${xmlEscape(uom)}</CLOSINGRATE>`,
      `</STOCKITEM>`,
    );
  });
  return simWrap(out.join(""));
}

export const stockSimHandlers: Record<string, SimHandler> = {
  "LBE Pull Stock": (db) => stockReply(db),
};
