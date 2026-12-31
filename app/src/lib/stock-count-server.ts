/**
 * Physical stock count import, database side (rules in stock-count.ts). Server only. Maintainer: Sirah Digital.
 * - readStockCountWorkbook: the uploaded .xlsx -> count rows (same file guards as the BOQ and master imports);
 * - previewStockCount: each row with its match, on hand on the count date and the difference;
 * - applyStockCount: in one transaction, creates the chosen new items and posts one adjustment (or opening stock)
 *   movement per item dated the count date. Past movements are never changed or deleted, and applying the same count
 *   again posts nothing because the difference is then 0.
 */
import "server-only";
import ExcelJS from "exceljs";
import { inArray, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { items, stockMovements } from "@/db/schema";
import { audit } from "@/lib/audit";
import { fmtDate, round2, todayIST } from "@/lib/format";
import { BOQ_MAX_FILE_BYTES, BOQ_MAX_SHEETS, BOQ_MAX_UNZIPPED_BYTES, workbookBytesProblem, worksheetToGrid, type Grid, type WorksheetLike } from "@/lib/boq-import";
import { zipInflatesWithin } from "@/app/(app)/boq-import/_lib/workbook";
import { getLatestCosts, type Executor } from "@/lib/items";
import { nextItemCodes } from "@/lib/master-import-apply";
import {
  countMovement, indexCountItems, matchCountRow, newItemKey, parseCountSheets, resolveCountTarget, roundQty, rowKey,
  type CountChoice, type CountItem, type CountMatch, type CountParseResult, type CountRow,
} from "@/lib/stock-count";

/** A problem with the file or the request; the message is safe to show. */
export class StockCountError extends Error {}

/** where new items from a count go, so they are easy to find and file properly later */
export const COUNT_NEW_GROUP = "Stock count";
export const countNote = (date: string) => `Physical stock count ${fmtDate(date)}`;

export function checkCountDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00Z`).getTime())) throw new StockCountError("Choose a valid count date");
  if (date > todayIST(1)) throw new StockCountError("The count date cannot be in the future");
  if (date < "2000-01-01") throw new StockCountError("Choose a valid count date");
  return date;
}

// ---------------------------------------------------------------- reading the upload
export async function readStockCountWorkbook(name: string, bytes: Uint8Array): Promise<CountParseResult> {
  if (!/\.xlsx$/i.test(name)) throw new StockCountError("Upload the stock count as an Excel .xlsx file (File > Save As > Excel Workbook).");
  if (!bytes.length) throw new StockCountError("The file is empty.");
  if (bytes.length > BOQ_MAX_FILE_BYTES) throw new StockCountError("The file is larger than 8 MB. Remove pictures or extra sheets and try again.");
  const problem = workbookBytesProblem(bytes);
  if (problem) throw new StockCountError(problem);
  if (!zipInflatesWithin(bytes, BOQ_MAX_UNZIPPED_BYTES)) throw new StockCountError("This workbook is too large once opened. Delete unused sheets and pictures and try again.");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) as unknown as ArrayBuffer);
  } catch {
    throw new StockCountError("We could not open this workbook. It may be damaged or password protected. Save it again as .xlsx and upload it.");
  }
  const sheets: { name: string; grid: Grid }[] = [];
  wb.eachSheet((ws) => {
    const w = ws as unknown as WorksheetLike;
    if (sheets.length >= BOQ_MAX_SHEETS || w.state === "hidden" || w.state === "veryHidden") return;
    sheets.push({ name: ws.name.trim().slice(0, 60) || "Sheet", grid: worksheetToGrid(w) });
  });
  if (!sheets.length) throw new StockCountError("This workbook has no visible sheets.");
  return parseCountSheets(sheets);
}

// ---------------------------------------------------------------- stock on the count date
async function loadCountItems(db: Executor): Promise<CountItem[]> {
  return db.select({
    id: items.id, code: items.code, name: items.name, description: items.description, make: items.make, size: items.size, uom: items.uom, active: items.active,
  }).from(items);
}

type Position = { asOf: number; total: number; moves: number; later: number };
/** Per item: on hand on the date (movements dated on or before it), on hand today, movement count, movements after the date. */
async function positionsOn(db: Executor, itemIds: number[], date: string): Promise<Map<number, Position>> {
  const out = new Map<number, Position>();
  if (!itemIds.length) return out;
  const rows = await db.select({
    itemId: stockMovements.itemId,
    asOf: sql<number>`coalesce(sum(case when ${stockMovements.date} <= ${date} then ${stockMovements.qty} else 0 end),0)`.mapWith(Number),
    total: sql<number>`coalesce(sum(${stockMovements.qty}),0)`.mapWith(Number),
    moves: sql<number>`count(*)`.mapWith(Number),
    later: sql<number>`count(*) filter (where ${stockMovements.date} > ${date})`.mapWith(Number),
  }).from(stockMovements).where(inArray(stockMovements.itemId, itemIds)).groupBy(stockMovements.itemId);
  for (const r of rows) out.set(r.itemId, { asOf: roundQty(Number(r.asOf)), total: roundQty(Number(r.total)), moves: Number(r.moves), later: Number(r.later) });
  return out;
}
const pos0: Position = { asOf: 0, total: 0, moves: 0, later: 0 };

// ---------------------------------------------------------------- preview
export type CountCandidate = { id: number; code: string; name: string; make: string | null; uom: string; onHand: number; current: number };
export type CountPreviewRow = CountRow & {
  key: string;
  status: CountMatch["status"];
  via: "code" | "description_make" | "description" | null;
  makeDiffers: boolean;
  item: CountCandidate | null;
  candidates: CountCandidate[];
  /** for matched rows: counted (all rows of the same item together) less on hand on the count date */
  diff: number | null;
  movement: "adjust" | "opening" | null;
  /** other rows of the file that go to the same item (their quantities are added) */
  sameAs: number[];
  uomDiffers: boolean;
};
export type CountPreview = {
  rows: CountPreviewRow[];
  counts: { matched: number; new: number; ambiguous: number; changes: number; laterMoves: number };
};

export async function previewStockCount(db: DB, rows: readonly CountRow[], date: string): Promise<CountPreview> {
  const list = await loadCountItems(db);
  const idx = indexCountItems(list);
  const byId = new Map(list.map((i) => [i.id, i]));
  const matches = rows.map((r) => matchCountRow(r, idx));
  const ids = new Set<number>();
  for (const m of matches) {
    if (m.status === "matched") ids.add(m.itemId);
    if (m.status === "ambiguous") m.candidates.forEach((c) => ids.add(c));
  }
  const pos = await positionsOn(db, [...ids], date);
  const cand = (id: number): CountCandidate => {
    const it = byId.get(id)!;
    const p = pos.get(id) ?? pos0;
    return { id, code: it.code, name: it.name, make: it.make, uom: it.uom, onHand: p.asOf, current: p.total };
  };
  // rows going to the same item (or the same new item) count together
  const groupOf = (r: CountRow, m: CountMatch) => (m.status === "matched" ? `i${m.itemId}` : m.status === "new" ? `n${newItemKey(r)}` : null);
  const groups = new Map<string, { rowNos: number[]; qty: number }>();
  rows.forEach((r, i) => {
    const g = groupOf(r, matches[i]);
    if (!g) return;
    const e = groups.get(g) ?? { rowNos: [], qty: 0 };
    e.rowNos.push(r.rowNo);
    e.qty = roundQty(e.qty + r.qty);
    groups.set(g, e);
  });
  const seen = new Set<string>();
  let changes = 0, laterMoves = 0;
  const out = rows.map((r, i): CountPreviewRow => {
    const m = matches[i];
    const g = groupOf(r, m);
    const grp = g ? groups.get(g)! : null;
    const first = g ? !seen.has(g) : true;
    if (g) seen.add(g);
    const base = {
      ...r, key: rowKey(r), status: m.status, via: null, makeDiffers: false, item: null, candidates: [], diff: null, movement: null,
      sameAs: grp ? grp.rowNos.filter((n) => n !== r.rowNo) : [], uomDiffers: false,
    } satisfies CountPreviewRow;
    if (m.status === "matched") {
      const item = cand(m.itemId);
      const p = pos.get(m.itemId) ?? pos0;
      const mv = first ? countMovement({ itemId: m.itemId, counted: grp!.qty, onHand: p.asOf, hasMovements: p.moves > 0 }) : null;
      if (mv) changes++;
      if (mv && p.later) laterMoves++;
      return {
        ...base, via: m.via, makeDiffers: m.makeDiffers, item, diff: first ? roundQty(grp!.qty - p.asOf) : null, movement: mv?.type ?? null,
        uomDiffers: item.uom.toLowerCase() !== r.uom.toLowerCase(),
      };
    }
    if (m.status === "ambiguous") return { ...base, candidates: m.candidates.map(cand) };
    if (first && grp!.qty > 0) changes++;
    return { ...base, diff: first ? grp!.qty : null, movement: first && grp!.qty > 0 ? "opening" : null };
  });
  return {
    rows: out,
    counts: {
      matched: matches.filter((m) => m.status === "matched").length,
      new: matches.filter((m) => m.status === "new").length,
      ambiguous: matches.filter((m) => m.status === "ambiguous").length,
      changes, laterMoves,
    },
  };
}

// ---------------------------------------------------------------- apply
export type CountApplyInput = { date: string; fileName: string; rows: readonly (CountRow & { choice: CountChoice })[]; canCreate: boolean };
export type CountApplyResult = { created: number; adjusted: number; opening: number; unchanged: number; skipped: number; movementIds: number[] };

/**
 * Applies the count in one transaction. The matches are worked out again here from the database (the preview is only
 * trusted for the person's choices), and on hand is read inside the transaction, so a second apply posts nothing.
 */
export async function applyStockCount(db: DB, userId: number, input: CountApplyInput): Promise<CountApplyResult> {
  const date = checkCountDate(input.date);
  if (!input.rows.length) throw new StockCountError("Nothing to import");
  const note = countNote(date);
  const result = await db.transaction(async (tx) => {
    const list = await loadCountItems(tx);
    const idx = indexCountItems(list);
    const counted = new Map<number, number>();
    const news = new Map<string, { row: CountRow; qty: number }>();
    let skipped = 0;
    for (const r of input.rows) {
      const t = resolveCountTarget(r, matchCountRow(r, idx), r.choice, input.canCreate);
      if (t.kind === "skip") { skipped++; continue; }
      if (t.kind === "item") { counted.set(t.itemId, roundQty((counted.get(t.itemId) ?? 0) + r.qty)); continue; }
      const e = news.get(t.key);
      if (e) e.qty = roundQty(e.qty + r.qty);
      else news.set(t.key, { row: r, qty: r.qty });
    }
    // new stock items: no prices, filed under "Stock count"; a code typed in the sheet is kept when it is free
    const usedCodes = new Set(list.map((i) => i.code.trim().toLowerCase()));
    const auto = await nextItemCodes(tx as unknown as DB, [...news.values()].filter((n) => !n.row.code || usedCodes.has(n.row.code.toLowerCase())).length);
    let a = 0, created = 0;
    for (const { row, qty } of news.values()) {
      const own = row.code && !usedCodes.has(row.code.toLowerCase()) ? row.code : null;
      const code = own ?? auto[a++];
      usedCodes.add(code.toLowerCase());
      const [it] = await tx.insert(items).values({
        code, name: row.description.slice(0, 200), description: row.description.length > 200 ? row.description : null,
        make: row.make, uom: row.uom, system: "general", groupName: COUNT_NEW_GROUP,
      }).returning({ id: items.id });
      created++;
      counted.set(it.id, roundQty((counted.get(it.id) ?? 0) + qty));
    }
    const ids = [...counted.keys()];
    const pos = await positionsOn(tx, ids, date);
    const costs = await getLatestCosts(tx, ids);
    const values: (typeof stockMovements.$inferInsert)[] = [];
    let unchanged = 0;
    for (const [itemId, qty] of counted) {
      const p = pos.get(itemId) ?? pos0;
      const mv = countMovement({ itemId, counted: qty, onHand: p.asOf, hasMovements: p.moves > 0 });
      if (!mv) { unchanged++; continue; }
      values.push({ itemId, qty: mv.qty, type: mv.type, rate: round2(costs.get(itemId)?.rate ?? 0), date, notes: note, refType: "stock_count", createdBy: userId });
    }
    const movementIds: number[] = [];
    for (let i = 0; i < values.length; i += 200) {
      const got = await tx.insert(stockMovements).values(values.slice(i, i + 200)).returning({ id: stockMovements.id });
      movementIds.push(...got.map((g) => g.id));
    }
    return {
      created, skipped, unchanged, movementIds,
      adjusted: values.filter((v) => v.type === "adjust").length,
      opening: values.filter((v) => v.type === "opening").length,
      lines: values.map((v) => ({ itemId: v.itemId, qty: v.qty, type: v.type })),
    };
  });
  const { lines, ...r } = result;
  await audit(db, userId, "import", "stock_count", null, {
    stockCount: { date, file: input.fileName.slice(0, 120), rows: input.rows.length, ...r, movementIds: undefined, movements: lines.slice(0, 1000) },
  });
  return r;
}
