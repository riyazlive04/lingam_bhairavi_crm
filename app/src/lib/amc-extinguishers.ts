/**
 * AMC extinguisher register: the customer's list of fire extinguishers per site (Hanger 1, Training, Spares...)
 * and the monthly check of each unit on an AMC visit ("Fire Extinguishers Monthly Report").
 *
 * The customer's sheets are taken as formats only: nothing here flags or rejects their data. A row is imported
 * when it names a cylinder, a location, a type or a capacity; dates that cannot be read are left blank.
 *
 * Any source that gives rows of cells can feed the import: an Excel or CSV sheet today, a photo or PDF table
 * read by lib/doc-reader (readTable(file) => { rows: string[][] }) later. Pass those rows to parseExtinguisherSheets.
 * Pure (no database), unit-tested. Maintainer: Sirah Digital.
 */
import { addMonths } from "./format";

// ---------------------------------------------------------------- check results
export const CHECK_RESULTS = { ok: "OK", missing: "Missing", refill_due: "Refill due", damaged: "Damaged", other: "Other" } as const;
export type CheckResult = keyof typeof CHECK_RESULTS;
export const CHECK_RESULT_KEYS = Object.keys(CHECK_RESULTS) as [CheckResult, ...CheckResult[]];
export const isCheckResult = (v: unknown): v is CheckResult => typeof v === "string" && v in CHECK_RESULTS;

/** Text for the Remarks column of the printed report: the remark, or the result name when it is not OK. */
export function remarkText(result: string | null | undefined, remarks: string | null | undefined): string {
  const r = (remarks ?? "").trim();
  if (!result || result === "ok") return r;
  const label = CHECK_RESULTS[result as CheckResult] ?? result;
  if (!r) return label;
  return r.toLowerCase().startsWith(label.toLowerCase()) ? r : `${label}: ${r}`;
}

// ---------------------------------------------------------------- dates
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const pad = (n: number) => String(n).padStart(2, "0");

function isoOf(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (y < 1950 || y > 2150 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Excel serial day number (1900 system, as stored in .xlsx) to YYYY-MM-DD. */
export function excelSerialToIso(n: number): string | null {
  if (!Number.isFinite(n) || n < 18000 || n > 90000) return null; // 1949 to 2146
  const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
  return dt.toISOString().slice(0, 10);
}

/**
 * Reads a date the way Indian sheets write it: dd-mm-yyyy, dd.mm.yyyy, d.m.yyyy, dd/mm/yy, 12-Jun-2026,
 * an Excel date (serial number) or YYYY-MM-DD (what the Excel reader gives for date cells). Day comes first.
 * Anything else gives null (left blank, never an error).
 */
export function parseSheetDate(v: string | number | null | undefined): string | null {
  if (v == null) return null;
  if (typeof v === "number") return excelSerialToIso(v);
  const s = String(v).trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return isoOf(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\s*[-./\\]\s*(\d{1,2})\s*[-./\\]\s*(\d{2}|\d{4})$/.exec(s);
  if (m) return isoOf(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s\-./]*([a-z]{3,9})[\s\-./,]*(\d{2}|\d{4})$/i.exec(s);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase().slice(0, m[2].toLowerCase().startsWith("sept") ? 4 : 3)];
    return mon ? isoOf(+m[3], mon, +m[1]) : null;
  }
  if (/^\d{5}(\.\d+)?$/.test(s)) return excelSerialToIso(Number(s));
  return null;
}

/** YYYY-MM-DD to the sheet's style: dd-mm-yyyy (rows) or dd.mm.yyyy (Service On line). */
export function sheetDate(iso: string | null | undefined, sep: "-" | "." = "-"): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}${sep}${m}${sep}${y}`;
}

// ---------------------------------------------------------------- type and capacity
const CAPACITY_RE = /^(.*?)\s*(\d+(?:\.\d+)?\s*(?:kgs?|kilo(?:gram)?s?|l|lt|ltr|ltrs|litres?|liters?)\.?)$/i;

/** The refill tracker keeps type and capacity together in extType ("ABC 6 KG"); the register also stores capacity alone. */
export function composeExtType(feType: string | null | undefined, capacity: string | null | undefined): string {
  const t = (feType ?? "").replace(/\s+/g, " ").trim();
  const c = (capacity ?? "").replace(/\s+/g, " ").trim();
  const label = t && c && t.toLowerCase().endsWith(c.toLowerCase()) ? t : [t, c].filter(Boolean).join(" ");
  return (label || "Extinguisher").slice(0, 60);
}

/** Splits extType back into the FE Type and F/E Capacity columns. Older refill rows ("CO2 4.5 Kg") are split by their unit. */
export function splitExtType(extType: string, capacity: string | null | undefined): { type: string; capacity: string } {
  const t = (extType ?? "").trim();
  const c = (capacity ?? "").trim();
  if (c) {
    const type = t.toLowerCase().endsWith(c.toLowerCase()) ? t.slice(0, t.length - c.length).trim() : t;
    return { type: type === "Extinguisher" ? "" : type, capacity: c };
  }
  const m = CAPACITY_RE.exec(t);
  if (m && m[1].trim()) return { type: m[1].trim(), capacity: m[2].trim() };
  return { type: t === "Extinguisher" ? "" : t, capacity: "" };
}

// ---------------------------------------------------------------- columns
export const FE_FIELDS = [
  "site", "slNo", "cylinderNo", "location", "feType", "capacity", "refillDate", "nextRefillDue", "hptDue", "make", "remarks",
] as const;
export type FeField = (typeof FE_FIELDS)[number];

/** Columns of the blank template, in the customer's order (Site first so one file can hold every site). */
export const FE_COLUMNS: { key: FeField; label: string; alias: string[]; width: number; example: string }[] = [
  { key: "site", label: "Site", alias: ["site", "site name", "block", "building", "plant", "unit"], width: 16, example: "Hanger 1" },
  { key: "slNo", label: "Sl. No.", alias: ["sl no", "s no", "sl", "sno", "slno", "sr no", "serial", "no"], width: 8, example: "1" },
  { key: "cylinderNo", label: "FE Cylinder Sl. No", alias: ["fe cylinder sl no", "fe cylinder no", "cylinder sl no", "cylinder no", "cylinder number", "fe no", "fe sl no", "extinguisher no", "ex no", "ext no", "exting no", "tag no", "asset no", "serial no", "fe id"], width: 16, example: "H1/01" },
  { key: "location", label: "Department Location", alias: ["department location", "department", "location", "dept location", "dept", "department location area", "place", "area"], width: 26, example: "Security Office" },
  { key: "feType", label: "FE Type", alias: ["fe type", "type", "extinguisher type", "type of extinguisher", "f e type"], width: 12, example: "ABC" },
  { key: "capacity", label: "F/E Capacity", alias: ["f e capacity", "fe capacity", "capacity", "size", "weight", "qty kg"], width: 12, example: "6 KG" },
  { key: "refillDate", label: "Refilling Date", alias: ["refilling date", "refill date", "last refill date", "last refilling date", "refilled on", "date of refilling"], width: 14, example: "12-06-2026" },
  { key: "nextRefillDue", label: "Next Refilling Due Date", alias: ["next refilling due date", "next refill due date", "next refilling due", "next refill due", "refill due date", "refill due", "due date", "next due date"], width: 16, example: "11-06-2027" },
  { key: "hptDue", label: "Next HP Test Due Date", alias: ["next hp test due date", "next hp test due", "hp test due date", "hp test due", "hpt due date", "hpt due", "next hpt due date", "hydro test due", "next hydro test due date"], width: 16, example: "11-06-2029" },
  { key: "make", label: "Make", alias: ["make", "brand", "manufacturer"], width: 12, example: "" },
  { key: "remarks", label: "Remarks", alias: ["remarks", "remark", "notes", "note", "comments", "comment"], width: 20, example: "" },
];
export const FE_LABEL: Record<FeField, string> = Object.fromEntries(FE_COLUMNS.map((c) => [c.key, c.label])) as Record<FeField, string>;

/** Header text squashed for matching: "F/E Capacity" -> "f e capacity", "Sl. No." -> "sl no". */
export const headerKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Which register field a header names, or null. Exact names first, then a few safe "contains" rules. */
export function matchHeader(text: string): FeField | null {
  const k = headerKey(text);
  if (!k) return null;
  for (const c of FE_COLUMNS) if (headerKey(c.label) === k || c.alias.includes(k)) return c.key;
  const has = (w: string) => new RegExp(`(^| )${w}( |$)`).test(k);
  if (has("cylinder")) return "cylinderNo";
  if ((has("hp") || has("hpt") || has("hydro")) && (has("test") || has("due") || has("hpt"))) return "hptDue";
  if (/refill/.test(k) && (has("next") || has("due"))) return "nextRefillDue";
  if (/refill/.test(k)) return "refillDate";
  if (has("capacity")) return "capacity";
  if (has("type")) return "feType";
  if (has("department") || has("location")) return "location";
  if (/remark/.test(k)) return "remarks";
  if (has("site")) return "site";
  return null;
}

// ---------------------------------------------------------------- reading rows of cells
export type SheetCell = string | number | null | undefined;
/** One table: rows of cells from Excel, CSV, or a photo or PDF table reader. */
export type SheetRows = { name: string; rows: SheetCell[][] };
/** User's column choice from the preview: register field -> header text as it appears in the file ("" = do not use). */
export type ColumnChoice = Partial<Record<FeField, string>>;

export type ParsedExtinguisher = {
  sheet: string;
  /** 1-based row number in its sheet */
  row: number;
  site: string;
  cylinderNo: string;
  location: string;
  feType: string;
  capacity: string;
  refillDate: string | null;
  nextRefillDue: string | null;
  hptDue: string | null;
  make: string;
  remarks: string;
};
export type ParsedRegister = {
  rows: ParsedExtinguisher[];
  /** headers found in the file, in order, for the column picker */
  headers: string[];
  /** field -> header used */
  columns: Partial<Record<FeField, string>>;
  /** sheets with no header row (left out) */
  sheetsWithoutHeader: string[];
};

const cellText = (c: SheetCell) => (c == null ? "" : typeof c === "number" ? String(c) : String(c).replace(/\s+/g, " ").trim());
const GENERIC_SHEET = /^(sheet|table|page|csv)\s*\d*$/i;
const LOCATION_ROW = /^location\s*[-:–]+\s*(.+)$/i;

/** Map of column index -> field for a header row, or null when the row is not a header (needs 3 known columns). */
function headerMap(row: SheetCell[], choice: ColumnChoice): Map<number, FeField> | null {
  const texts = row.map(cellText);
  const out = new Map<number, FeField>();
  const used = new Set<FeField>();
  // the user's choices win
  const chosen = new Map<string, FeField>();
  for (const [f, h] of Object.entries(choice) as [FeField, string | undefined][]) if (h) chosen.set(headerKey(h), f);
  const skipped = new Set(Object.entries(choice).filter(([, h]) => h === "").map(([f]) => f as FeField));
  texts.forEach((t, i) => {
    const k = headerKey(t);
    const f = chosen.get(k);
    if (f && !used.has(f)) { out.set(i, f); used.add(f); }
  });
  texts.forEach((t, i) => {
    if (out.has(i) || !t || chosen.has(headerKey(t))) return;
    const f = matchHeader(t);
    if (!f || used.has(f) || skipped.has(f)) return;
    out.set(i, f);
    used.add(f);
  });
  const known = [...out.values()].filter((f) => f !== "site" && f !== "make").length;
  return known >= 3 ? out : null;
}

function siteFromLocationRow(row: SheetCell[]): string | null {
  for (const c of row) {
    const t = cellText(c);
    if (!t) continue;
    const m = LOCATION_ROW.exec(t);
    return m ? m[1].trim() : null;
  }
  return null;
}

/**
 * Reads the customer's register from one or more tables. Each table may start with title rows (customer name,
 * report title, "LOCATION - HANGER - 1", "Service On: ...") before the header row, and may hold several sites
 * one under the other, each with its own LOCATION line and header row. The site comes from a Site column, else
 * the latest LOCATION line, else the sheet name. Rows with no cylinder number, location, type or capacity are left out.
 */
export function parseExtinguisherSheets(sheets: SheetRows[], choice: ColumnChoice = {}): ParsedRegister {
  const rows: ParsedExtinguisher[] = [];
  const headers: string[] = [];
  const columns: Partial<Record<FeField, string>> = {};
  const sheetsWithoutHeader: string[] = [];
  for (const sheet of sheets) {
    const sheetSite = GENERIC_SHEET.test(sheet.name.trim()) ? "" : sheet.name.trim();
    let site = "";
    let map: Map<number, FeField> | null = null;
    let found = false;
    sheet.rows.forEach((raw, ri) => {
      const row = raw ?? [];
      const locSite = siteFromLocationRow(row);
      if (locSite != null) { site = locSite; return; }
      const hm = headerMap(row, choice);
      if (hm) {
        map = hm;
        found = true;
        for (const [i, f] of hm) {
          const h = cellText(row[i]);
          if (!headers.includes(h)) headers.push(h);
          if (!columns[f]) columns[f] = h;
        }
        return;
      }
      if (!map) return;
      const v: Partial<Record<FeField, SheetCell>> = {};
      for (const [i, f] of map as Map<number, FeField>) v[f] = row[i];
      const t = (f: FeField) => cellText(v[f]).slice(0, f === "remarks" || f === "location" ? 300 : 120);
      const cylinderNo = t("cylinderNo"), location = t("location"), feType = t("feType"), capacity = t("capacity");
      if (!cylinderNo && !location && !feType && !capacity) return;
      rows.push({
        sheet: sheet.name, row: ri + 1,
        site: (t("site") || site || sheetSite || "Main").slice(0, 120),
        cylinderNo: cylinderNo.slice(0, 60), location: location.slice(0, 200), feType, capacity: capacity.slice(0, 40),
        refillDate: parseSheetDate(v.refillDate), nextRefillDue: parseSheetDate(v.nextRefillDue), hptDue: parseSheetDate(v.hptDue),
        make: t("make").slice(0, 60), remarks: t("remarks"),
      });
    });
    if (!found) sheetsWithoutHeader.push(sheet.name);
  }
  return { rows, headers, columns, sheetsWithoutHeader };
}

/** A photo or PDF table reader gives plain rows of text; this wraps them as one table. */
export const rowsAsSheet = (name: string, rows: string[][]): SheetRows => ({ name, rows });

// ---------------------------------------------------------------- matching against the saved register
export type SavedExtinguisher = { id: number; site: string | null; serialNo: string | null; location: string | null; extType: string; capacity: string | null };
export type PlannedRow = ParsedExtinguisher & { action: "new" | "update"; id?: number };
export type ImportPlan = { rows: PlannedRow[]; counts: { new: number; update: number }; sites: { site: string; count: number }[] };

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Same site + same cylinder number updates the saved unit. Units without a cylinder number (spares) match a saved
 * one at the same site with the same location, type and capacity, in order. Everything else is added.
 */
export function planExtinguisherImport(parsed: ParsedExtinguisher[], saved: SavedExtinguisher[]): ImportPlan {
  const byNo = new Map<string, number>();
  const blanks = new Map<string, number[]>();
  for (const s of saved) {
    if (norm(s.serialNo)) { const k = `${norm(s.site)}|${norm(s.serialNo)}`; if (!byNo.has(k)) byNo.set(k, s.id); continue; }
    const { type, capacity } = splitExtType(s.extType, s.capacity);
    const k = `${norm(s.site)}|${norm(s.location)}|${norm(type)}|${norm(capacity)}`;
    blanks.set(k, [...(blanks.get(k) ?? []), s.id]);
  }
  const taken = new Set<number>();
  const rows: PlannedRow[] = parsed.map((p) => {
    let id: number | undefined;
    if (p.cylinderNo) {
      const k = `${norm(p.site)}|${norm(p.cylinderNo)}`;
      const hit = byNo.get(k);
      if (hit != null && !taken.has(hit)) id = hit;
    } else {
      const k = `${norm(p.site)}|${norm(p.location)}|${norm(p.feType)}|${norm(p.capacity)}`;
      id = (blanks.get(k) ?? []).find((x) => !taken.has(x));
    }
    if (id != null) taken.add(id);
    return id != null ? { ...p, action: "update", id } : { ...p, action: "new" };
  });
  const siteCount = new Map<string, number>();
  for (const r of rows) siteCount.set(r.site, (siteCount.get(r.site) ?? 0) + 1);
  return {
    rows,
    counts: { new: rows.filter((r) => r.action === "new").length, update: rows.filter((r) => r.action === "update").length },
    sites: [...siteCount].map(([site, count]) => ({ site, count })),
  };
}

/** Values saved for an imported row. The due date falls back to refill date + 12 months, then the contract end. */
export function assetValuesFor(p: ParsedExtinguisher, contractEnd: string) {
  return {
    site: p.site || null,
    serialNo: p.cylinderNo || null,
    location: p.location || null,
    extType: composeExtType(p.feType, p.capacity),
    capacity: p.capacity || null,
    lastRefillDate: p.refillDate,
    nextDueDate: p.nextRefillDue ?? (p.refillDate ? addMonths(p.refillDate, 12) : contractEnd),
    hptDueDate: p.hptDue,
    make: p.make || null,
    notes: p.remarks || null,
  };
}

// ---------------------------------------------------------------- grouping and summary
export type SiteGroup<T> = { site: string; items: T[] };

/** Groups units by site, sites in the order they first appear (by sortOrder), units by sortOrder then id. */
export function groupBySite<T extends { id: number; site: string | null; sortOrder: number }>(list: readonly T[], fallback = "Main"): SiteGroup<T>[] {
  const sorted = [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const out = new Map<string, T[]>();
  const display = new Map<string, string>();
  for (const a of sorted) {
    const name = (a.site ?? "").trim() || fallback;
    const k = norm(name);
    if (!display.has(k)) display.set(k, name);
    out.set(k, [...(out.get(k) ?? []), a]);
  }
  return [...out].map(([k, items]) => ({ site: display.get(k)!, items }));
}

export type CheckRow = { assetId: number; result: string; remarks?: string | null };

/** Counts per result, for the visit page and the visit's checklist line. */
export function checkCounts(checks: readonly CheckRow[]): Record<CheckResult, number> & { total: number; issues: number } {
  const out = { ok: 0, missing: 0, refill_due: 0, damaged: 0, other: 0, total: 0, issues: 0 };
  for (const c of checks) {
    const r = isCheckResult(c.result) ? c.result : "other";
    out[r]++;
    out.total++;
    if (r !== "ok") out.issues++;
  }
  return out;
}

/** The checklist line kept on the visit ("Fire extinguishers: Register check"), so the visit report and counts include it. */
export const REGISTER_CHECK_ITEM = "Fire extinguishers: Register check";

export function registerCheckLine(
  checks: readonly CheckRow[], assets: readonly { id: number; serialNo: string | null; location: string | null }[], registerSize: number,
): { item: string; ok: boolean; remark: string } {
  const c = checkCounts(checks);
  const name = new Map(assets.map((a) => [a.id, a.serialNo || a.location || `#${a.id}`]));
  const parts: string[] = [`${c.total} of ${registerSize} checked, ${c.ok} OK`];
  for (const r of ["missing", "refill_due", "damaged", "other"] as const) {
    if (!c[r]) continue;
    const who = checks.filter((x) => (isCheckResult(x.result) ? x.result : "other") === r).map((x) => name.get(x.assetId)).filter(Boolean).slice(0, 6).join(", ");
    parts.push(`${c[r]} ${CHECK_RESULTS[r].toLowerCase()}${who ? ` (${who}${c[r] > 6 ? ", ..." : ""})` : ""}`);
  }
  return { item: REGISTER_CHECK_ITEM, ok: c.issues === 0, remark: parts.join("; ").slice(0, 300) };
}
