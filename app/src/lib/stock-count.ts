/**
 * Physical stock count import (client, 31 Dec 2026): the store's count sheet (S.No | Item Description | Make | Stock Qty | UOM)
 * is read, each row is matched to an item, and on apply the stock on the count date is set to the counted quantity with
 * adjustment (or opening stock) movements. Maintainer: Sirah Digital.
 *
 * Everything here is pure (no database, no exceljs) so the unit tests run it directly; reading the workbook and applying
 * the count live in `stock-count-server.ts`.
 *
 * Matching, in order: item code (when the sheet has a code column) -> normalised description + make -> description alone
 * when only one item has it. Several items with the same description and no make to tell them apart are "ambiguous":
 * the person picks one or skips the row. Rows with no item are "new" (created as stock items without prices, or skipped).
 */
import { cleanText, parseNumberish, isTotalText, type Grid, type GridCell } from "./boq-import";
import { normalizeUom } from "./units";

export const COUNT_MAX_ROWS = 5000;
export const COUNT_MAX_DESCRIPTION = 500;
/** quantities are compared to 4 decimals (metres of cable, kg) */
export const COUNT_EPS = 1e-6;
export const roundQty = (n: number) => Math.round(n * 10000) / 10000;

export type CountRow = {
  sheet: string;
  /** row number in the sheet (1-based, as Excel shows it) */
  rowNo: number;
  code: string | null;
  description: string;
  make: string | null;
  qty: number;
  uom: string;
};
export type CountSheetInfo = { name: string; rows: number; columns: string[]; note?: string };
export type CountParseResult = { rows: CountRow[]; sheets: CountSheetInfo[]; warnings: string[] };

export const rowKey = (r: Pick<CountRow, "sheet" | "rowNo">) => `${r.sheet}#${r.rowNo}`;

// ---------------------------------------------------------------- units
const UOM_MAP: [RegExp, string][] = [
  [/^(nos?|nos\.|numbers?|each|ea|unit|units)$/, "Nos"],
  [/^(pcs?|pieces?)$/, "Pcs"],
  [/^(r\.?\s*mt?r?s?|rmts?|running\s*met(er|re)s?)$/, "Rmt"],
  [/^(mtrs?|mts?|m|met(er|re)s?)$/, "Mtr"],
  [/^(kgs?|kilo(gram)?s?)$/, "Kg"],
  [/^(ltrs?|l|lit(er|re)s?)$/, "Ltr"],
  [/^sets?$/, "Set"],
  [/^rolls?$/, "Roll"],
  [/^box(es)?$/, "Box"],
  [/^lengths?$/, "Length"],
  [/^pairs?$/, "Pair"],
  [/^lots?$/, "Lot"],
  [/^(pkts?|packets?)$/, "Packet"],
  [/^(sqm|sq\.?\s*m(tr)?s?)$/, "Sqm"],
];

/** "NOS" -> "Nos", "MTRS (APPROXIMATE)" -> "Mtr", "KGS" -> "Kg", "ROLLS" -> "Roll"; other words keep their spelling, capitalised. */
export function countUom(raw: unknown): string {
  const s = cleanText(raw).replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "Nos";
  const low = s.toLowerCase().replace(/\.$/, "");
  for (const [rx, v] of UOM_MAP) if (rx.test(low)) return v;
  const word = s.length > 1 && s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s;
  return normalizeUom(word).slice(0, 20);
}

// ---------------------------------------------------------------- header
type ColKey = "sno" | "code" | "description" | "make" | "qty" | "uom";
const headerText = (v: GridCell | undefined) => cleanText(v ?? "").toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim();

const HEADER_RX: Record<Exclude<ColKey, "qty">, RegExp> = {
  sno: /^((s|sl|sr|serial)\s*(no|number)?|no|#)$/,
  code: /^((item|stock|product)\s*)?(code|no|number)$|^(part|sku)\s*(no|number|code)?$/,
  description: /^((item|material|product|stock item)\s*)?(description|desc|name|details)$|^(item|items|particulars|material|product|stock item)$|^(description|name)\s*of\s*(the\s*)?(goods|items?|materials?)$/,
  make: /^(make|brand|manufacturer|mfr|company)$/,
  uom: /^(uom|unit|units|unit of measure(ment)?|u o m)$/,
};
/** quantity headers, best first: a sheet with opening and closing columns uses the closing one */
const QTY_RX: RegExp[] = [
  /^(physical|counted|actual)\s*(stock|qty|quantity|count)?(\s*(qty|quantity))?$/,
  /^closing(\s*(stock|qty|quantity|balance))*$/,
  /^(stock|balance|on hand|qty in stock|stock in hand)(\s*(qty|quantity))?$/,
  /^(qty|quantity|count|nos)$/,
];

export type CountColumns = Partial<Record<ColKey, number>>;

/** Finds the header row (description and quantity columns) in the first 25 rows. */
export function detectCountHeader(grid: Grid): { headerRow: number; columns: CountColumns } | null {
  for (let r = 0; r < Math.min(grid.length, 25); r++) {
    const row = grid[r] ?? [];
    const cols: CountColumns = {};
    let qtyRank = Infinity;
    row.forEach((cell, c) => {
      const t = headerText(cell);
      if (!t) return;
      for (const k of Object.keys(HEADER_RX) as (keyof typeof HEADER_RX)[]) {
        // "item no" is a code; a lone "no" next to S.No is the serial
        if (cols[k] === undefined && HEADER_RX[k].test(t) && !(k === "code" && t === "no")) { cols[k] = c; return; }
      }
      const rank = QTY_RX.findIndex((rx) => rx.test(t));
      if (rank >= 0 && rank < qtyRank) { qtyRank = rank; cols.qty = c; }
    });
    if (cols.description !== undefined && cols.qty !== undefined) return { headerRow: r, columns: cols };
  }
  return null;
}

const COL_LABEL: Record<ColKey, string> = { sno: "S.No", code: "Code", description: "Description", make: "Make", qty: "Quantity", uom: "Unit" };

// ---------------------------------------------------------------- rows
const oneLine = (v: GridCell | undefined, max: number) => {
  const s = cleanText(typeof v === "number" ? String(v) : v ?? "").replace(/\s*\n\s*/g, " ");
  return s ? s.slice(0, max) : null;
};
const isHeaderRepeat = (t: string) => HEADER_RX.description.test(t.toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim());

/** One sheet's grid -> count rows. Title rows above the header, blank, total and repeated header rows are skipped. */
export function parseCountGrid(sheet: string, grid: Grid, warnings: string[] = []): { rows: CountRow[]; info: CountSheetInfo } {
  const head = detectCountHeader(grid);
  if (!head) return { rows: [], info: { name: sheet, rows: 0, columns: [], note: "No Description and Quantity header found; sheet skipped" } };
  const { headerRow, columns: c } = head;
  const rows: CountRow[] = [];
  const at = (row: GridCell[], k: ColKey) => (c[k] === undefined ? undefined : row[c[k]!]);
  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const rowNo = r + 1;
    const description = oneLine(at(row, "description"), COUNT_MAX_DESCRIPTION);
    const qtyCell = at(row, "qty");
    if (!description) {
      if (qtyCell != null && String(qtyCell).trim() !== "" && !isTotalText(oneLine(at(row, "sno"), 90) ?? "")) {
        warnings.push(`${sheet} row ${rowNo}: a quantity without a description, skipped`);
      }
      continue;
    }
    if (isTotalText(description) || isHeaderRepeat(description)) continue;
    const parsed = parseNumberish(qtyCell ?? null);
    if (!parsed) {
      warnings.push(`${sheet} row ${rowNo} (${description.slice(0, 60)}): no quantity, skipped`);
      continue;
    }
    if (parsed.value < 0) {
      warnings.push(`${sheet} row ${rowNo} (${description.slice(0, 60)}): negative quantity ${parsed.value}, skipped`);
      continue;
    }
    if (rows.length >= COUNT_MAX_ROWS) {
      warnings.push(`Only the first ${COUNT_MAX_ROWS} rows are read`);
      break;
    }
    const uomCell = oneLine(at(row, "uom"), 40);
    rows.push({
      sheet, rowNo,
      code: oneLine(at(row, "code"), 40),
      description,
      make: oneLine(at(row, "make"), 80)?.replace(/^\(\s*(.*?)\s*\)$/, "$1") || null,
      qty: roundQty(parsed.value),
      uom: countUom(uomCell ?? parsed.unit),
    });
  }
  const columns = (Object.keys(c) as ColKey[]).map((k) => `${COL_LABEL[k]}: ${cleanText(grid[headerRow]?.[c[k]!] ?? "")}`);
  return { rows, info: { name: sheet, rows: rows.length, columns } };
}

/** Every sheet with a header. */
export function parseCountSheets(sheets: { name: string; grid: Grid }[]): CountParseResult {
  const warnings: string[] = [];
  const rows: CountRow[] = [];
  const infos: CountSheetInfo[] = [];
  for (const s of sheets) {
    const p = parseCountGrid(s.name, s.grid, warnings);
    infos.push(p.info);
    for (const r of p.rows) if (rows.length < COUNT_MAX_ROWS) rows.push(r);
  }
  if (!rows.length) warnings.unshift("No stock rows were found. The sheet needs a header row with Item Description and Stock Qty columns.");
  return { rows, sheets: infos, warnings };
}

// ---------------------------------------------------------------- matching
export type CountItem = { id: number; code: string; name: string; description: string | null; make: string | null; size: string | null; uom: string; active: boolean };

/** "New cylinderWATER MIST 6 KG" and "new cylinder water mist 6kg" read the same; dots stay only inside numbers (1.5 sqmm). */
export function descKey(s: string | null | undefined): string {
  return cleanText(s ?? "").toLowerCase().replace(/[^a-z0-9.]+/g, "").replace(/(?<!\d)\.|\.(?!\d)/g, "");
}
/** " (RAVEL)", "Ravel" and "RAVEL " are one make; "Honey Well" = "Honeywell". */
export function makeKey(s: string | null | undefined): string {
  return (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}
const sameMake = (a: string, b: string) => !!a && !!b && (a === b || a.startsWith(b) || b.startsWith(a));

export type CountMatch =
  | { status: "matched"; itemId: number; via: "code" | "description_make" | "description"; makeDiffers: boolean }
  | { status: "ambiguous"; candidates: number[] }
  | { status: "new" };

export type CountIndex = { byCode: Map<string, CountItem>; byDesc: Map<string, CountItem[]> };

export function indexCountItems(list: readonly CountItem[]): CountIndex {
  const byCode = new Map<string, CountItem>();
  const byDesc = new Map<string, CountItem[]>();
  const add = (k: string, it: CountItem) => {
    if (!k) return;
    const arr = byDesc.get(k) ?? [];
    if (!arr.includes(it)) arr.push(it);
    byDesc.set(k, arr);
  };
  for (const it of list) {
    byCode.set(it.code.trim().toLowerCase(), it);
    add(descKey(it.name), it);
    if (it.description && it.description.length <= 1000) add(descKey(it.description), it);
    if (it.size) { add(descKey(`${it.name} ${it.size}`), it); add(descKey(`${it.size} ${it.name}`), it); }
  }
  return { byCode, byDesc };
}

export function matchCountRow(row: Pick<CountRow, "code" | "description" | "make">, idx: CountIndex): CountMatch {
  if (row.code) {
    const hit = idx.byCode.get(row.code.trim().toLowerCase());
    if (hit) return { status: "matched", itemId: hit.id, via: "code", makeDiffers: false };
  }
  let cands = idx.byDesc.get(descKey(row.description)) ?? [];
  const active = cands.filter((c) => c.active);
  if (active.length) cands = active;
  if (!cands.length) return { status: "new" };
  const mk = makeKey(row.make);
  if (mk) {
    const same = cands.filter((c) => sameMake(makeKey(c.make), mk));
    if (same.length === 1) return { status: "matched", itemId: same[0].id, via: "description_make", makeDiffers: false };
    if (same.length > 1) return { status: "ambiguous", candidates: same.map((c) => c.id) };
    if (cands.length === 1) return { status: "matched", itemId: cands[0].id, via: "description", makeDiffers: !!makeKey(cands[0].make) };
    return { status: "ambiguous", candidates: cands.map((c) => c.id) };
  }
  if (cands.length === 1) return { status: "matched", itemId: cands[0].id, via: "description", makeDiffers: false };
  const noMake = cands.filter((c) => !makeKey(c.make));
  if (noMake.length === 1) return { status: "matched", itemId: noMake[0].id, via: "description", makeDiffers: false };
  return { status: "ambiguous", candidates: cands.map((c) => c.id) };
}

/** Rows that become one new item: same description and make. */
export const newItemKey = (r: Pick<CountRow, "description" | "make">) => `${descKey(r.description)}|${makeKey(r.make)}`;

// ---------------------------------------------------------------- choices and targets
/** What the person chose for a row: "auto" (matched rows), "create" or "skip" (new rows), an item id or "skip" (ambiguous rows). */
export type CountChoice = "auto" | "create" | "skip" | number;

export type CountTarget = { kind: "item"; itemId: number } | { kind: "new"; key: string } | { kind: "skip"; reason: string };

/**
 * Where a row's quantity goes, from the match worked out again on the server and the person's choice. A choice that
 * does not fit the match (an item id that was not a candidate, "create" on a matched row) is refused, not followed.
 */
export function resolveCountTarget(row: CountRow, m: CountMatch, choice: CountChoice, canCreate: boolean): CountTarget {
  if (choice === "skip") return { kind: "skip", reason: "skipped" };
  if (m.status === "matched") return { kind: "item", itemId: m.itemId };
  if (m.status === "ambiguous") {
    if (typeof choice === "number" && m.candidates.includes(choice)) return { kind: "item", itemId: choice };
    return { kind: "skip", reason: "ambiguous: no item chosen" };
  }
  if (choice === "create" || choice === "auto") {
    return canCreate ? { kind: "new", key: newItemKey(row) } : { kind: "skip", reason: "new item: no permission to add items" };
  }
  return { kind: "skip", reason: "new item: not created" };
}

export type CountLine = { itemId: number; counted: number; onHand: number; hasMovements: boolean };
export type CountMovement = { itemId: number; qty: number; type: "adjust" | "opening" };

/**
 * The movement that makes stock on the count date equal the count: difference = counted - on hand on that date.
 * An item that has never moved gets opening stock; otherwise an adjustment. No difference, no movement (so applying the
 * same count again changes nothing).
 */
export function countMovement(l: CountLine): CountMovement | null {
  const diff = roundQty(l.counted - l.onHand);
  if (Math.abs(diff) < COUNT_EPS) return null;
  return { itemId: l.itemId, qty: diff, type: !l.hasMovements && diff > 0 ? "opening" : "adjust" };
}
