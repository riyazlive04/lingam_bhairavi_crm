/**
 * Closing stock from Tally sets the CRM stock on hand (v6 one-way sync, step "stock"). Maintainer: Sirah Digital.
 *
 * One export of every stock item's closing balance as of today. A closing balance changes whenever a voucher moves
 * stock, without the item's own ALTERID changing, so this step ALWAYS reads every item and ignores watermarks.
 * For each item: find (or create) the CRM item with resolveItem, compare Tally's closing qty with the CRM stock on
 * hand (Σ stock_movements.qty, lib/stock.ts) and, when they differ, insert one "adjust" movement for the difference
 * (refType "tally", rate = Tally closing value / closing qty). Pulling the same closing stock twice changes nothing.
 * Negative closing stock in Tally is copied as it is, with a warning.
 */
import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { items, stockMovements, tallyLinks } from "@/db/schema";
import { audit } from "@/lib/audit";
import { qty as fmtQty, round2 } from "@/lib/format";
import { stockOnHand } from "@/lib/stock";
import { childText, collectionEnvelope, findAll, parseTallyAmount, tallyDate, type XNode } from "../xml";
import { resolveItem } from "./resolve";
import { bump, exportOrWarn, lc, planned, pullFail, timeUp, type PullCtx } from "./types";

export const STOCK_COLLECTION_ID = "LBE Pull Stock";
/** differences at or below this are rounding noise */
export const STOCK_TOLERANCE = 0.0001;
export const STOCK_NOTE = "Stock level from Tally";

/** Start of the Indian financial year (1 April) that contains the given ISO date. */
function fyStart(iso: string): string {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7));
  return `${m >= 4 ? y : y - 1}-04-01`;
}

/**
 * Export request: every stock item with its closing balance, value and rate as of `asOfIso`. SVFROMDATE is set too,
 * so the answer does not depend on the period someone last chose on the Tally PC.
 */
export function stockExportRequest(company: string, asOfIso: string): string {
  return collectionEnvelope(
    STOCK_COLLECTION_ID,
    { SVCURRENTCOMPANY: company, SVFROMDATE: tallyDate(fyStart(asOfIso)), SVTODATE: tallyDate(asOfIso) },
    `<TYPE>StockItem</TYPE><FETCH>NAME, BASEUNITS, CLOSINGBALANCE, CLOSINGVALUE, CLOSINGRATE</FETCH>`,
  );
}

/** "120 Nos", "-5 Nos", "(-)5 Nos", "1,250.500 Mtr", "10 Box = 100 Nos" -> signed qty and unit. Blank -> 0. */
export function parseSignedQty(raw: string): { qty: number; uom: string } {
  let s = String(raw ?? "").trim();
  let sign = 1;
  if (s.startsWith("(-)")) { sign = -1; s = s.slice(3).trim(); }
  const m = s.match(/^(-?)\s*([\d,]*\.?\d+)\s*([^=]*)/);
  if (!m) return { qty: 0, uom: "" };
  if (m[1]) sign = -sign;
  const v = Number(m[2].replace(/,/g, ""));
  return { qty: Number.isFinite(v) ? sign * v : 0, uom: m[3].trim() };
}

export type TallyStockRow = { name: string; uom: string; qty: number; value: number; rate: number };

/** Stock items of the export reply. value is positive for stock in hand; rate is per base unit. */
export function parseStockItems(root: XNode): TallyStockRow[] {
  return findAll(root, "STOCKITEM").map((s) => {
    const name = (s.attrs.NAME || childText(s, "NAME")).trim();
    const bal = parseSignedQty(childText(s, "CLOSINGBALANCE"));
    const value = Math.abs(parseTallyAmount(childText(s, "CLOSINGVALUE")));
    // Tally writes the value of stock in hand as a debit (negative); the rate comes from value / qty, else CLOSINGRATE
    const rate = bal.qty !== 0 && value > 0 ? round2(value / Math.abs(bal.qty)) : Math.abs(parseTallyAmount(childText(s, "CLOSINGRATE")));
    return { name, uom: childText(s, "BASEUNITS") || bal.uom, qty: bal.qty, value: round2(value), rate };
  }).filter((r) => r.name);
}

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

export async function pullStock(ctx: PullCtx): Promise<void> {
  const res = await exportOrWarn(ctx, "stock", "Stock levels", stockExportRequest(ctx.cfg.company, ctx.today));
  if (!res) return;
  const rows = parseStockItems(res.root);
  bump(ctx, "stock", "read", rows.length);
  if (!rows.length) return;

  // Warm the run cache with items already linked to a Tally name (one query instead of one per item). Items matched
  // only by CRM name are left to resolveItem, which also saves their link.
  const [linked, known] = await Promise.all([
    ctx.db.select({ id: tallyLinks.entityId, name: tallyLinks.tallyName }).from(tallyLinks)
      .where(and(eq(tallyLinks.entityType, "item"), isNotNull(tallyLinks.tallyName))),
    ctx.db.select({ id: items.id }).from(items),
  ]);
  const exists = new Set(known.map((k) => k.id));
  for (const l of linked) {
    const key = `item:${lc(l.name)}`;
    if (l.name && exists.has(l.id) && !ctx.cache.has(key)) ctx.cache.set(key, l.id);
  }

  // 1. find (or create) each CRM item
  const found: { row: TallyStockRow; id: number | null }[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (timeUp(ctx)) return;
    if (seen.has(lc(row.name))) continue;
    seen.add(lc(row.name));
    try {
      const r = await resolveItem(ctx, { name: row.name, uom: row.uom });
      if (!r.id && !r.created) continue;
      found.push({ row, id: r.id });
    } catch (e) {
      console.error("[tally] stock item failed", e);
      pullFail(ctx, "stock", "item", null, row.name, "This stock item could not be matched or added in the CRM");
    }
  }

  // 2. CRM stock on hand of all of them in one query
  const ids = [...new Set(found.map((f) => f.id).filter((id): id is number => id != null))];
  const onHand = await stockOnHand(ctx.db, ids);

  // 3. one adjustment per item that differs
  for (const { row, id } of found) {
    if (timeUp(ctx)) return;
    const crm = id ? onHand.get(id) ?? 0 : 0;
    const unit = row.uom || "units";
    if (row.qty < 0) {
      pullFail(ctx, "stock", "item", id, row.name, `Tally shows negative stock (${fmtQty(row.qty)} ${unit}). The CRM copies it as it is; check the vouchers of this item in Tally`, "warning");
    }
    const diff = r6(row.qty - crm);
    if (Math.abs(diff) <= STOCK_TOLERANCE) { bump(ctx, "stock", "unchanged"); continue; }
    const detail = `CRM stock ${fmtQty(crm)} ${unit}, Tally ${fmtQty(row.qty)} ${unit} (${diff > 0 ? "+" : ""}${fmtQty(diff)})`;
    if (ctx.dryRun || !id) {
      planned(ctx, { entityType: "item", entityId: id, label: row.name, action: "pull_update", amount: round2(Math.abs(diff) * row.rate), detail });
      bump(ctx, "stock", "updated");
      continue;
    }
    try {
      // re-read on hand inside the transaction, so a delivery or bill recorded meanwhile is not counted twice
      const made = await ctx.db.transaction(async (tx) => {
        const now = (await stockOnHand(tx, [id])).get(id) ?? 0;
        const d = r6(row.qty - now);
        if (Math.abs(d) <= STOCK_TOLERANCE) return null;
        const [m] = await tx.insert(stockMovements).values({
          itemId: id, qty: d, type: "adjust", rate: row.rate, refType: "tally", date: ctx.today, notes: STOCK_NOTE,
        }).returning({ id: stockMovements.id });
        return { movementId: m.id, from: now, qty: d };
      });
      if (!made) { bump(ctx, "stock", "unchanged"); continue; }
      await audit(ctx.db, null, "create", "stock_movement", made.movementId, {
        source: "tally", type: "adjust", itemId: id, qty: made.qty, rate: row.rate, crm: made.from, tally: row.qty,
      });
      bump(ctx, "stock", "updated");
    } catch (e) {
      console.error("[tally] stock adjustment failed", e);
      pullFail(ctx, "stock", "item", id, row.name, "The stock level from Tally could not be saved for this item");
    }
  }
}
