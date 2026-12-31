/**
 * v10 master BOQ (client meeting, 26 Dec 2026). Pure helpers, safe for client components and tests:
 * - the nine categories of the client's MASTER BOQ (sheets PUMP, HYDRANT, SPRINKLER, ... and the SUMMARY sub-heads A to I);
 * - parsing an uploaded master workbook (one sheet per category; S.NO, PART NO., MATERIAL DESCRIPTION, MAKE, UNIT, supplier
 *   price, customer price, erection rate, header names may vary) into item rows;
 * - planning the import against the item master (update, create, archive; never delete), including the client's part
 *   numbers (31 Dec 2026: "in the master BOQ part numbers should come"), which become the item code;
 * - filling quotation line rates from the item's master prices (only lines that have no rate yet);
 * - grouping BOQ lines into category sheets with a summary (the Excel export).
 * DB work lives in `master-boq-server.ts`. Maintainer: Sirah Digital.
 */
import type { SystemKey } from "./constants";

// ---------------------------------------------------------------- categories
export type MasterCategoryKey = "pump" | "hydrant" | "sprinkler" | "fas" | "pa" | "cctv" | "acs" | "ext" | "sign";
export type MasterCategory = {
  key: MasterCategoryKey;
  /** sub-head letter on the SUMMARY sheet */
  letter: string;
  label: string;
  /** sheet name in the template and the export */
  sheet: string;
  /** the v6 seeded Master BOQ template (src/db/seed-data/master-boq.ts) of the same category */
  templateKey: string;
  system: SystemKey;
  /** matches an uploaded sheet name (already upper-cased, punctuation turned to spaces) */
  sheetPattern: RegExp;
};

export const MASTER_CATEGORIES: readonly MasterCategory[] = [
  { key: "pump", letter: "A", label: "Pump house", sheet: "PUMP", templateKey: "mb-pump", system: "general", sheetPattern: /\bPUMP/ },
  { key: "hydrant", letter: "B", label: "Hydrant system", sheet: "HYDRANT", templateKey: "mb-hydrant", system: "hydrant_sprinkler", sheetPattern: /\bHYDRANT|\bHOSE REEL|\bRISER/ },
  { key: "sprinkler", letter: "C", label: "Sprinkler system", sheet: "SPRINKLER", templateKey: "mb-sprinkler", system: "hydrant_sprinkler", sheetPattern: /\bSPRINKLER/ },
  { key: "fas", letter: "D", label: "Fire alarm system", sheet: "FIRE ALARM", templateKey: "mb-fas", system: "fire_alarm", sheetPattern: /\bFIRE ALARM|\bFAS\b|\bFA\b|\bDETECTION/ },
  { key: "pa", letter: "E", label: "PA system", sheet: "PA SYSTEM", templateKey: "mb-pa", system: "pa_system", sheetPattern: /\bPA\b|\bPUBLIC ADDRESS|\bVOICE/ },
  { key: "cctv", letter: "F", label: "CCTV system", sheet: "CCTV", templateKey: "mb-cctv", system: "general", sheetPattern: /\bCCTV|\bCAMERA/ },
  { key: "acs", letter: "G", label: "Access control system", sheet: "ACCESS CONTROL", templateKey: "mb-acs", system: "general", sheetPattern: /\bACCESS|\bACS\b/ },
  { key: "ext", letter: "H", label: "Fire extinguishers", sheet: "EXTINGUISHER", templateKey: "mb-ext", system: "extinguisher_new", sheetPattern: /\bEXTINGUISHER|\bEXT\b/ },
  { key: "sign", letter: "I", label: "Fire signage boards", sheet: "SIGNAGES", templateKey: "mb-sign", system: "general", sheetPattern: /\bSIGN/ },
] as const;

export const isMasterCategory = (v: unknown): v is MasterCategoryKey => typeof v === "string" && MASTER_CATEGORIES.some((c) => c.key === v);
export const masterCategory = (key: string | null | undefined): MasterCategory | undefined => MASTER_CATEGORIES.find((c) => c.key === key);
/** Section written on a quotation line picked from the master, e.g. "A - Pump house". */
export const masterSection = (c: MasterCategory) => `${c.letter} - ${c.label}`;

const upperWords = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").replace(/\s+/g, " ").trim();

/** The category of an uploaded sheet; null for SUMMARY and sheets we do not know. */
export function categoryForSheet(name: string): MasterCategoryKey | null {
  const n = upperWords(name);
  if (!n || /\bSUMMARY\b|\bABSTRACT\b|\bINDEX\b|\bCOVER\b/.test(n)) return null;
  return MASTER_CATEGORIES.find((c) => c.sheetPattern.test(n))?.key ?? null;
}

// ---------------------------------------------------------------- parsing an uploaded master
export type Cell = string | number | null;
export type SheetGrid = { name: string; grid: Cell[][] };

export type MasterRow = {
  category: MasterCategoryKey;
  sheet: string;
  /** 1-based row number on the sheet (for messages) */
  rowNo: number;
  /** order on the sheet, from 1 */
  sort: number;
  code: string | null;
  description: string;
  /** short name for the item list (the description, cut to 200 characters) */
  name: string;
  /** sub-section heading on the sheet (stored as the item group), else the category label */
  groupName: string;
  make: string | null;
  uom: string;
  supplierPrice: number | null;
  customerPrice: number | null;
  erectionRate: number | null;
};

export type MasterSheetInfo = { name: string; category: MasterCategoryKey | null; items: number; note: string | null; columns: string[] };
export type MasterParseResult = { rows: MasterRow[]; sheets: MasterSheetInfo[]; warnings: string[] };

type ColKey = "sno" | "code" | "description" | "make" | "unit" | "qty" | "supplier" | "customer" | "supply" | "rate" | "erection";

/** What a header label means. Amount / value columns are ignored (the master's amounts are worked out, not imported). */
export function classifyHeader(label: string): ColKey | null {
  const l = upperWords(label);
  if (!l) return null;
  if (/\bAMOUNT\b|\bAMT\b|\bVALUE\b/.test(l)) return null;
  // an HSN / SAC code is a tax code, never the item's part number
  if (/\bHSN\b|\bSAC\b/.test(l)) return null;
  // the client's part number (31 Dec 2026): "PART NO.", "PART NUMBER", "P/N"; or ITEM CODE / CODE
  if (/\bPART ?(NO|NOS|NUMBER|NUM|CODE)\b|^PART$|^P ?N$|^P NO$/.test(l)) return "code";
  if (/^(S ?NO|SL ?NO|SR ?NO|S N|NO|SERIAL( NO)?|SNO|ITEM NO)$/.test(l)) return "sno";
  if (/\bCODE\b/.test(l)) return "code";
  if (/\bERR?ECTION\b|\bINSTALL|\bLABOU?R\b|\bFIXING\b/.test(l)) return "erection";
  if (/\bSUPPLIER\b|\bVENDOR\b|\bPURCHASE\b|\bCOST\b|\bBUYING\b|\bDEALER\b|\bNET RATE\b/.test(l)) return "supplier";
  if (/\bCUSTOMER\b|\bCLIENT\b|\bSELLING\b|\bSALES?\b|\bMRP\b|\bLIST\b|\bQUOTED?\b/.test(l)) return "customer";
  if (/\bSUPPLY\b/.test(l)) return "supply";
  if (/\bQTY\b|\bQUANTITY\b/.test(l)) return "qty";
  if (/\bMAKE\b|\bBRAND\b|\bMANUFACTURER\b|\bMFR\b/.test(l)) return "make";
  if (/^(UNIT|UNITS|UOM|U O M)$|\bUOM\b/.test(l)) return "unit";
  if (/\bDESCRIPTION\b|\bPARTICULARS\b|\bMATERIAL\b|\bITEM\b|\bSPECIFICATION\b/.test(l)) return "description";
  if (/\bRATE\b|\bPRICE\b/.test(l)) return "rate";
  return null;
}

const text = (v: Cell | undefined): string => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());

/** A part number / item code as stored: trimmed, single spaces, upper case (like the item form), at most 40 characters. */
export const normCode = (code: string | null | undefined): string => (code ?? "").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 40);

/** "₹ 1,23,456.50", "Rs. 450/-", 450 -> number; blanks, dashes and words -> null. */
export function parseMoney(v: Cell | undefined): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null;
  const s = v.replace(/₹|rs\.?|inr|\/-|,|\s/gi, "");
  if (!s || !/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

type Header = { row: number; dataStart: number; cols: Partial<Record<ColKey, number>>; labels: string[] };

function findHeader(grid: Cell[][]): Header | null {
  for (let r = 0; r < Math.min(grid.length, 25); r++) {
    const top = grid[r] ?? [];
    if (!top.some((c) => classifyHeader(text(c)) === "description")) continue;
    // a second header row under merged group labels: SUPPLY | ERECTION over RATE | AMOUNT
    const next = grid[r + 1] ?? [];
    const sub = next.some((c) => /\bRATE\b|\bAMOUNT\b|\bPRICE\b/i.test(text(c))) && next.every((c) => text(c).length <= 30);
    const width = Math.max(top.length, sub ? next.length : 0);
    const labels: string[] = [];
    let carry = "";
    for (let c = 0; c < width; c++) {
      const t = text(top[c]);
      const s = sub ? text(next[c]) : "";
      if (t) carry = t;
      labels.push([t || (s ? carry : ""), s].filter(Boolean).join(" "));
    }
    const cols: Partial<Record<ColKey, number>> = {};
    labels.forEach((label, c) => {
      const k = classifyHeader(label);
      if (k && cols[k] == null) cols[k] = c;
    });
    // a title such as "BILL OF MATERIAL FOR HYDRANT" is not a header: it needs a second known column
    if (cols.description == null || Object.keys(cols).length < 2) continue;
    return { row: r, dataStart: r + (sub ? 2 : 1), cols, labels };
  }
  return null;
}

const TOTAL_ROW = /^(sub[\s-]?total|total|grand total|carried|brought|c\/f|b\/f|amount)\b/i;
const SUB_MARK = /^\(?([a-z]{1,4}|[ivx]{1,5})[.)]?$/;

/** "C | 80 mm nominal dia" under a parent: a size mark typed in capitals, not the section letter "C". */
const sizeMark = (sno: string, desc: string, underParent: boolean) =>
  (underParent && /^\(?[A-Z][.)]?$/.test(sno) && /^\d/.test(desc) ? sno.toLowerCase() : sno);

/** A sub-section heading (checked only on rows without unit and price): "A PIPES AND FITTINGS", "SIGNAGES", "HYDRANT COMPONENTS:". */
const isHeading = (sno: string, desc: string) =>
  /^[A-Z]$/.test(sno) || /^[IVX]{1,4}$/.test(sno) || (desc.length <= 80 && /:\s*$/.test(desc) && desc === desc.toUpperCase())
  // a size such as "250 NB" is upper case too, but is not a heading
  || (!/^\d/.test(sno) && !SUB_MARK.test(sno) && !/^\d/.test(desc) && desc.length <= 80 && desc === desc.toUpperCase());

/** Unit for a row whose UNIT cell is blank: pipes and cables by size are bought by the metre, the rest by number. */
export function guessUom(description: string): string {
  const d = description.toLowerCase();
  if (/\bpatch cords?\b/.test(d)) return "Nos";
  const cable = d.search(/\b(cables?|conduits?)\b/);
  const pipe = d.search(/\b(pipes|piping)\b/);
  const sized = /(\d+\s*(nb|mm)\b|nominal dia)/.test(d);
  const at = cable >= 0 ? (pipe >= 0 && sized ? Math.min(cable, pipe) : cable) : (sized ? pipe : -1);
  if (at < 0) return "Nos";
  // "flow switch ... connected via cable", "valve on the pipes": equipment named first is counted by number
  const equipment = d.search(/\b(switch|switches|valves?|gauges?|nozzles?|sprinklers?|detectors?|pumps?|cameras?|panels?|monitors?|racks?|recorders?|workstations?|enclosures?|boxes)\b/);
  return equipment >= 0 && equipment < at ? "Nos" : "Mtr";
}

/** Parses the category sheets of a master workbook. Sheets that are not a known category (and SUMMARY) are skipped. */
export function parseMasterSheets(sheets: readonly SheetGrid[]): MasterParseResult {
  const rows: MasterRow[] = [];
  const info: MasterSheetInfo[] = [];
  const warnings: string[] = [];
  const seen = new Map<string, MasterRow>();
  const usedCats = new Map<MasterCategoryKey, string>();
  for (const sh of sheets) {
    const category = categoryForSheet(sh.name);
    if (!category) {
      info.push({ name: sh.name, category: null, items: 0, columns: [], note: /summary|abstract/i.test(sh.name) ? "Summary sheet (not imported)" : "Not a master BOQ category, skipped" });
      continue;
    }
    if (usedCats.has(category)) warnings.push(`Sheets "${usedCats.get(category)}" and "${sh.name}" are both ${masterCategory(category)!.label}; their items are imported together.`);
    usedCats.set(category, sh.name);
    const cat = masterCategory(category)!;
    const h = findHeader(sh.grid);
    if (!h) {
      info.push({ name: sh.name, category, items: 0, columns: [], note: "No header row with a description column was found" });
      warnings.push(`Sheet "${sh.name}": no header row with MATERIAL DESCRIPTION (or Description / Particulars) was found, so nothing was read from it.`);
      continue;
    }
    const { cols } = h;
    const customerCol = cols.customer ?? cols.supply ?? cols.rate;
    const get = (row: Cell[], k: number | undefined) => (k == null ? null : row[k] ?? null);
    let section: string | null = null;
    let parent: string | null = null;
    let lastWasItem = false;
    let guessedUnits = 0;
    let count = 0;
    const read = (row: Cell[]) => {
      const supplierPrice = parseMoney(get(row, cols.supplier));
      const customerPrice = parseMoney(get(row, customerCol));
      const erectionRate = parseMoney(get(row, cols.erection));
      return {
        desc: text(get(row, cols.description)), sno: text(get(row, cols.sno)), unit: text(get(row, cols.unit)),
        supplierPrice, customerPrice, erectionRate, priced: supplierPrice != null || customerPrice != null || erectionRate != null,
      };
    };
    /** The next row with a description (totals skipped), seen as a size row of the current one: "a"/"b" marks, or short and unnumbered (not a heading). */
    const nextChild = (from: number): { marked: boolean; child: boolean } => {
      for (let r = from; r < sh.grid.length; r++) {
        const n = read(sh.grid[r] ?? []);
        if (!n.desc || TOTAL_ROW.test(n.desc)) continue;
        const s = sizeMark(n.sno, n.desc, true);
        if (!n.unit && !n.priced && isHeading(s, n.desc)) return { marked: false, child: false };
        const marked = SUB_MARK.test(s);
        return { marked, child: marked || (!s && n.desc.length <= 60) };
      }
      return { marked: false, child: false };
    };
    for (let r = h.dataStart; r < sh.grid.length; r++) {
      const row = sh.grid[r] ?? [];
      const { desc, sno: rawSno, unit, supplierPrice, customerPrice, erectionRate, priced } = read(row);
      if (!desc) continue;
      if (TOTAL_ROW.test(desc)) continue;
      const sno = sizeMark(rawSno, desc, !!parent);
      const childRow = SUB_MARK.test(sno) || (!sno && desc.length <= 60);
      if (!unit && !priced) {
        // a heading: "A" / "PUMPS AND ACCESSORIES" starts a sub-section
        if (isHeading(sno, desc)) {
          section = desc.replace(/^[A-Z]\s*[-.:)]\s*/, "").replace(/:\s*$/, "").slice(0, 120); parent = null; lastWasItem = false;
          continue;
        }
        // v10 (client master files, 30 Dec 2026): the files "for customers" leave UNIT blank and most rows have no rate
        // yet, so a row without unit and price is still an item when it is numbered (or a size row under a parent),
        // unless the rows under it are its sizes ("1 MS PIPES ..." then "250 NB", "a 150mm nominal dia")
        if (!(childRow && parent) && nextChild(r + 1).child) { parent = desc; lastWasItem = false; continue; }
        const isItem = /^\d/.test(sno) || (childRow && !!parent) || (!sno && lastWasItem);
        // otherwise a note under a heading ("Supply of the following IP CCTV components ...")
        if (!isItem) { parent = desc; lastWasItem = false; continue; }
      }
      if (/^\d/.test(sno)) parent = null;
      const asChild = !!parent && (SUB_MARK.test(sno) || !sno);
      const description = (asChild ? `${parent} - ${desc}` : desc).slice(0, 4000);
      // a size row is named size first, so the sizes under one long parent text tell apart in the engineer's picker
      const shortName = (asChild ? `${desc} – ${parent}` : description);
      // a priced item with "a", "b" rows under it is also their parent ("Hydrant valve ... | 800" then "a. External")
      if (!asChild && nextChild(r + 1).marked) parent = desc;
      const make = text(get(row, cols.make)).slice(0, 80) || null;
      const key = `${category}|${masterKey(description, make)}`;
      const dup = seen.get(key);
      lastWasItem = true;
      if (dup) { warnings.push(`Sheet "${sh.name}" row ${r + 1}: same description and make as ${dup.sheet} row ${dup.rowNo}, skipped.`); continue; }
      count++;
      const uom = unit.slice(0, 20) || guessUom(description);
      if (!unit) guessedUnits++;
      const out: MasterRow = {
        category, sheet: sh.name, rowNo: r + 1, sort: count,
        code: normCode(text(get(row, cols.code))) || null,
        description, name: shortName.length > 200 ? `${shortName.slice(0, 199)}…` : shortName,
        groupName: (section || cat.label).slice(0, 120), make, uom,
        supplierPrice, customerPrice, erectionRate,
      };
      seen.set(key, out);
      rows.push(out);
    }
    const found: string[] = [];
    if (cols.code != null) found.push("part no.");
    if (cols.supplier != null) found.push("supplier price");
    if (customerCol != null) found.push(cols.customer != null ? "customer price" : "supply rate (as customer price)");
    if (cols.erection != null) found.push("erection rate");
    if (cols.make != null) found.push("make");
    if (cols.unit != null) found.push("unit");
    info.push({ name: sh.name, category, items: count, columns: found, note: null });
    if (guessedUnits) warnings.push(`Sheet "${sh.name}": UNIT was blank on ${guessedUnits} row${guessedUnits === 1 ? "" : "s"}; pipes and cables were set to Mtr and the rest to Nos. Check the units in the list below before applying.`);
    if (cols.supplier == null) warnings.push(`Sheet "${sh.name}": no supplier price column; supplier prices of its items are left as they are.`);
    if (customerCol == null) warnings.push(`Sheet "${sh.name}": no customer price column; customer prices of its items are left as they are.`);
  }
  if (!rows.length) warnings.push("No items were found. Use the template: one sheet per category (PUMP, HYDRANT, SPRINKLER, ...), with MATERIAL DESCRIPTION, MAKE, UNIT, SUPPLIER PRICE and CUSTOMER PRICE columns.");
  return { rows, sheets: info, warnings };
}

/** Identity of a master item: description + make, case, spacing and punctuation ignored. */
export function masterKey(description: string, make: string | null | undefined): string {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return `${norm(description)}|${norm(make ?? "")}`;
}

// ---------------------------------------------------------------- planning the import
export type ExistingItem = {
  id: number; code: string; name: string; description: string | null; make: string | null; boqCategory: string | null; active: boolean;
  supplierPrice: number | null; customerPrice: number | null; erectionRate: number;
};
/** A part number in the file that is already another item's code: nothing changes for it. */
export type MasterCodeConflict = {
  sheet: string; rowNo: number; description: string;
  /** the part number in the file */
  code: string;
  /** the matched item's code, which stays; null for a new item (it gets the next free MB- code instead) */
  keptCode: string | null;
  /** who has the part number already: "MB-HYD-003 Landing valve ..." or "PUMP row 4 of this file" */
  usedBy: string;
};
export type MasterPlan = {
  /** a create's `code` is its part number from the file (free, upper case), or null for the next MB- code */
  creates: MasterRow[];
  /** `newCode`: the file's part number to save on the matched item (old `code` -> newCode); null keeps the code */
  updates: { id: number; code: string; newCode: string | null; row: MasterRow; priceChanged: boolean; reactivated: boolean }[];
  /** master items of the imported categories that are not in the file: switched off (active = false), never deleted */
  archives: { id: number; code: string; name: string }[];
  codeConflicts: MasterCodeConflict[];
};

/**
 * Matches the file's rows to items: by item code (part number) when the file has one, else by description + make (a
 * master item of the same category first). When the code is another item's but the description is exactly a different
 * item's, the row is that described item (the code is then a conflict). With `replace`, master items of the categories
 * in the file that are not in it are archived (never an item whose code a conflict names).
 * Part numbers: a row matched by description whose part number differs (case ignored) from the item's code gives the
 * item that code; a new row keeps its part number. A part number that is already another item's code (or taken by an
 * earlier row of the file) is a conflict: both items keep their codes (a new item gets the next MB- code). Old codes
 * stay reserved, so two items never swap codes in one import.
 */
export function planMasterImport(existing: readonly ExistingItem[], rows: readonly MasterRow[], replace: boolean): MasterPlan {
  const byCode = new Map(existing.map((e) => [e.code.toUpperCase(), e]));
  const byKey = new Map<string, ExistingItem[]>();
  for (const e of existing) {
    for (const k of new Set([masterKey(e.description || e.name, e.make), masterKey(e.name, e.make)])) byKey.set(k, [...(byKey.get(k) ?? []), e]);
  }
  const taken = new Set<number>();
  /** items whose code a conflict names: left as they are (not archived) */
  const named = new Set<number>();
  const plan: MasterPlan = { creates: [], updates: [], archives: [], codeConflicts: [] };
  /** upper-case code -> who has it: an item id, or a row of this file */
  const owner = new Map<string, { id: number | null; label: string }>(existing.map((e) => [e.code.toUpperCase(), { id: e.id, label: `${e.code} ${e.name}`.slice(0, 120) }]));
  const conflict = (row: MasterRow, code: string, keptCode: string | null) => {
    const o = owner.get(code)!;
    if (o.id != null) named.add(o.id);
    plan.codeConflicts.push({ sheet: row.sheet, rowNo: row.rowNo, description: row.description.slice(0, 200), code, keptCode, usedBy: o.label });
  };
  for (const row of rows) {
    const code = normCode(row.code) || null;
    const key = masterKey(row.description, row.make);
    const cands = (byKey.get(key) ?? []).filter((e) => !taken.has(e.id));
    // the same text in two categories (a conduit in ACS and in CCTV) is two master items: never take another category's item
    const described = cands.find((e) => e.boqCategory === row.category) ?? cands.find((e) => e.boqCategory == null);
    let hit = code ? byCode.get(code) : undefined;
    if (hit && taken.has(hit.id)) hit = undefined;
    // a part number typed on the wrong row must not rename another item: the exact description wins
    if (hit && described && described.id !== hit.id && masterKey(hit.description || hit.name, hit.make) !== key && masterKey(hit.name, hit.make) !== key) hit = undefined;
    hit ??= described;
    if (!hit) {
      if (code && owner.has(code)) { conflict(row, code, null); plan.creates.push({ ...row, code: null }); continue; }
      if (code) owner.set(code, { id: null, label: `${row.sheet} row ${row.rowNo} of this file` });
      plan.creates.push({ ...row, code });
      continue;
    }
    taken.add(hit.id);
    let newCode: string | null = null;
    if (code && code !== hit.code.toUpperCase()) {
      const o = owner.get(code);
      if (o && o.id !== hit.id) conflict(row, code, hit.code);
      else { newCode = code; owner.set(code, { id: hit.id, label: `${row.sheet} row ${row.rowNo} of this file` }); }
    }
    const priceChanged = (row.supplierPrice != null && row.supplierPrice !== hit.supplierPrice) || (row.customerPrice != null && row.customerPrice !== hit.customerPrice)
      || (row.erectionRate != null && row.erectionRate !== hit.erectionRate);
    plan.updates.push({ id: hit.id, code: hit.code, newCode, row, priceChanged, reactivated: !hit.active });
  }
  if (replace) {
    const cats = new Set(rows.map((r) => r.category));
    for (const e of existing) {
      if (e.active && e.boqCategory && cats.has(e.boqCategory as MasterCategoryKey) && !taken.has(e.id) && !named.has(e.id)) plan.archives.push({ id: e.id, code: e.code, name: e.name });
    }
  }
  return plan;
}

/** Next free item code for a category: MB-PUMP-001, MB-PUMP-002, ... */
export function masterCodeAllocator(existingCodes: readonly string[]) {
  const used = new Set(existingCodes.map((c) => c.toUpperCase()));
  const next = new Map<string, number>();
  return (category: MasterCategoryKey) => {
    const prefix = `MB-${category.toUpperCase()}-`;
    let n = next.get(prefix) ?? 1;
    while (used.has(`${prefix}${String(n).padStart(3, "0")}`)) n++;
    const code = `${prefix}${String(n).padStart(3, "0")}`;
    used.add(code);
    next.set(prefix, n + 1);
    return code;
  };
}

// ---------------------------------------------------------------- price fetch
export type PricedItem = { id: number; supplierPrice: number | null; customerPrice: number | null; erectionRate: number | null };
export type FillableLine = { id: number; itemId: number | null; supplyRate: number; costRate: number; erectionRate: number };
export type FilledLine = { id: number; supplyRate?: number; costRate?: number; costSource?: "list"; erectionRate?: number };

/**
 * Rates from the item master for lines that have none yet: supply = customer price, cost = supplier price,
 * erection = the item's erection rate. A rate Sales already entered (non-zero) is never overwritten.
 */
export function masterRatesFor(lines: readonly FillableLine[], itemsById: ReadonlyMap<number, PricedItem>): FilledLine[] {
  const out: FilledLine[] = [];
  for (const l of lines) {
    if (l.itemId == null) continue;
    const it = itemsById.get(l.itemId);
    if (!it) continue;
    const patch: FilledLine = { id: l.id };
    if (!(Number(l.supplyRate) > 0) && it.customerPrice != null && it.customerPrice > 0) patch.supplyRate = it.customerPrice;
    if (!(Number(l.costRate) > 0) && it.supplierPrice != null && it.supplierPrice > 0) { patch.costRate = it.supplierPrice; patch.costSource = "list"; }
    if (!(Number(l.erectionRate) > 0) && it.erectionRate != null && it.erectionRate > 0) patch.erectionRate = it.erectionRate;
    if (Object.keys(patch).length > 1) out.push(patch);
  }
  return out;
}

// ---------------------------------------------------------------- export grouping
export type SheetLine = {
  description: string; make: string | null; uom: string; qty: number; supplyRate: number; erectionRate: number;
  /** category from the item, else from the line's section */
  category: MasterCategoryKey | null;
};
export type CategorySheet = {
  key: MasterCategoryKey | "other"; letter: string; label: string; sheet: string;
  lines: (SheetLine & { sno: number; supplyAmount: number; erectionAmount: number })[];
  supplyTotal: number; erectionTotal: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Category of a line without a master item, from its section ("A - Pump house", "Hydrant system", a seeded template section). */
export function categoryForSection(section: string | null | undefined, templateSections?: ReadonlyMap<string, MasterCategoryKey>): MasterCategoryKey | null {
  if (!section) return null;
  const fromTpl = templateSections?.get(section.trim().toLowerCase());
  if (fromTpl) return fromTpl;
  const s = section.trim().toLowerCase().replace(/^[a-z]\s*[-.:)]\s*/, "");
  const byLabel = MASTER_CATEGORIES.find((c) => c.label.toLowerCase() === s);
  return byLabel?.key ?? categoryForSheet(section);
}

/** Lines (qty above 0) grouped into the master's category sheets, in A to I order, plus "Other items" last. */
export function groupIntoSheets(lines: readonly SheetLine[]): CategorySheet[] {
  const sheets: CategorySheet[] = [];
  const order = [...MASTER_CATEGORIES.map((c) => c.key), "other"] as const;
  for (const key of order) {
    const mine = lines.filter((l) => Number(l.qty) > 0 && (l.category ?? "other") === key);
    if (!mine.length) continue;
    const cat = masterCategory(key);
    const letter = cat?.letter ?? String.fromCharCode(65 + MASTER_CATEGORIES.length);
    const withAmt = mine.map((l, i) => ({ ...l, sno: i + 1, supplyAmount: r2(l.qty * l.supplyRate), erectionAmount: r2(l.qty * l.erectionRate) }));
    sheets.push({
      key, letter, label: cat?.label ?? "Other items", sheet: cat?.sheet ?? "OTHER", lines: withAmt,
      supplyTotal: r2(withAmt.reduce((s, l) => s + l.supplyAmount, 0)), erectionTotal: r2(withAmt.reduce((s, l) => s + l.erectionAmount, 0)),
    });
  }
  return sheets;
}
