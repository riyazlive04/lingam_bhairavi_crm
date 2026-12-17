/**
 * Bulk import of the masters (Settings › Imports): customers, vendors, items (with prices) and BOQ templates.
 * A CSV or Excel sheet is read into a grid (see boq-import), the header row is found by column names, every row is
 * checked, then matched against what is saved. Rules that keep the client's data safe:
 *   - nothing is ever deleted;
 *   - a blank cell never clears a saved value (only filled cells change anything);
 *   - a row that cannot be matched without guessing (two saved records with the same name) is skipped with a reason.
 * Pure (no database), so it is unit-tested; applying the plan is in ./master-import-apply. Maintainer: Sirah Digital.
 */
import { normalizeUom } from "./units";
import { SYSTEMS, type SystemKey } from "./constants";
import type { Grid, GridCell } from "./boq-import";

export const MASTER_KINDS = ["customers", "vendors", "items", "boq"] as const;
export type MasterKind = (typeof MASTER_KINDS)[number];
export const isMasterKind = (v: unknown): v is MasterKind => typeof v === "string" && (MASTER_KINDS as readonly string[]).includes(v);

export const MASTER_IMPORT_MAX_ROWS = 5000;
export const MASTER_IMPORT_MAX_BYTES = 5 * 1024 * 1024;

type ColType = "text" | "upper" | "number" | "int" | "bool" | "system" | "systems" | "custType" | "gst";
export type MasterCol = {
  key: string;
  label: string;
  /** other header names accepted for this column (compared after lower-casing and squashing spaces) */
  alias?: string[];
  type: ColType;
  max?: number;
  /** needed on every row */
  required?: boolean;
  /** needed only when the row creates a new record */
  requiredNew?: boolean;
  hint: string;
  example: string | number;
};
export type MasterSpec = { title: string; noun: string; plural: string; matchHint: string; cols: MasterCol[] };

const SYS_LIST = Object.keys(SYSTEMS).join(", ");
export const CUSTOMER_TYPES = ["customer", "consultant", "builder"] as const;

export const MASTER_SPECS: Record<MasterKind, MasterSpec> = {
  customers: {
    title: "Customers", noun: "customer", plural: "customers",
    matchHint: "Matched by GSTIN when it is filled, otherwise by exact name (capital letters and extra spaces ignored).",
    cols: [
      { key: "name", label: "Customer name", alias: ["customer", "name", "client", "client name", "party", "party name", "company", "company name"], type: "text", max: 200, required: true, hint: "Required", example: "Srikam Hi-Tech Pvt Ltd" },
      { key: "contactPerson", label: "Contact person", alias: ["contact", "contact name"], type: "text", max: 120, hint: "", example: "Mr. Arun" },
      { key: "phone", label: "Phone", alias: ["mobile", "phone number", "mobile number", "contact number"], type: "text", max: 30, hint: "", example: "98400 12345" },
      { key: "email", label: "Email", alias: ["email id", "e-mail", "mail"], type: "text", max: 160, hint: "", example: "accounts@srikam.in" },
      { key: "gstin", label: "GSTIN", alias: ["gst", "gst no", "gst number", "gstin no", "gstin/uin"], type: "upper", max: 20, hint: "15 characters", example: "33AABCS1234F1Z5" },
      { key: "address", label: "Address", alias: ["billing address", "full address"], type: "text", max: 2000, hint: "", example: "Plot 7, SIPCOT Phase 2" },
      { key: "city", label: "City", alias: ["town", "place"], type: "text", max: 80, hint: "", example: "Hosur" },
      { key: "state", label: "State", type: "text", max: 60, hint: "Default Tamil Nadu", example: "Tamil Nadu" },
      { key: "type", label: "Type", alias: ["customer type", "category"], type: "custType", hint: CUSTOMER_TYPES.join(", "), example: "customer" },
      { key: "paymentTermsDays", label: "Credit days", alias: ["credit period", "payment terms", "payment terms days", "days"], type: "int", hint: "0 to 365", example: 30 },
      { key: "creditLimit", label: "Credit limit", alias: ["limit", "credit amount"], type: "number", hint: "₹; 0 means no limit", example: 500000 },
      { key: "notes", label: "Notes", alias: ["remarks", "note"], type: "text", max: 2000, hint: "", example: "" },
    ],
  },
  vendors: {
    title: "Vendors", noun: "vendor", plural: "vendors",
    matchHint: "Matched by GSTIN when it is filled, otherwise by exact name (capital letters and extra spaces ignored).",
    cols: [
      { key: "name", label: "Vendor name", alias: ["vendor", "name", "supplier", "supplier name", "party", "party name", "company", "company name"], type: "text", max: 200, required: true, hint: "Required", example: "Sri Murugan Pipes" },
      { key: "contactPerson", label: "Contact person", alias: ["contact", "contact name"], type: "text", max: 120, hint: "", example: "Mr. Senthil" },
      { key: "phone", label: "Phone", alias: ["mobile", "phone number", "mobile number", "contact number"], type: "text", max: 30, hint: "", example: "98940 55555" },
      { key: "email", label: "Email", alias: ["email id", "e-mail", "mail"], type: "text", max: 160, hint: "", example: "sales@murugan.in" },
      { key: "gstin", label: "GSTIN", alias: ["gst", "gst no", "gst number", "gstin no", "gstin/uin"], type: "upper", max: 20, hint: "15 characters", example: "33AAFCM9876K1Z2" },
      { key: "address", label: "Address", alias: ["full address"], type: "text", max: 2000, hint: "", example: "12, Industrial Estate" },
      { key: "city", label: "City", alias: ["town", "place"], type: "text", max: 80, hint: "", example: "Coimbatore" },
      { key: "systems", label: "Supplies", alias: ["systems", "system", "categories", "products"], type: "systems", hint: `Comma-separated: ${SYS_LIST} (or words like hydrant, fire alarm, PA)`, example: "hydrant, general" },
      { key: "paymentTermsDays", label: "Credit days", alias: ["credit period", "payment terms", "payment terms days", "days"], type: "int", hint: "0 to 365", example: 45 },
      { key: "notes", label: "Notes", alias: ["remarks", "note"], type: "text", max: 2000, hint: "", example: "" },
    ],
  },
  items: {
    title: "Items and prices", noun: "item", plural: "items",
    matchHint: "Matched by item code when it is filled, otherwise by name + size + make together. New items without a code get one automatically.",
    cols: [
      { key: "code", label: "Item code", alias: ["code", "item no", "part no", "part number", "sku"], type: "upper", max: 40, hint: "Leave blank for a new code", example: "" },
      { key: "name", label: "Item name", alias: ["name", "item", "description", "item description", "product", "product name"], type: "text", max: 200, required: true, hint: "Required", example: "MS Pipe Heavy (C Class)" },
      { key: "size", label: "Size", alias: ["dia", "diameter", "nb"], type: "text", max: 40, hint: "e.g. 100 NB, 25/20, 6 Kg", example: "100 NB" },
      { key: "make", label: "Make", alias: ["brand", "manufacturer"], type: "text", max: 80, hint: "e.g. Tata, Ravel, Safex", example: "Tata" },
      { key: "system", label: "System", alias: ["category", "segment"], type: "system", hint: `${SYS_LIST} (or words like hydrant, fire alarm, PA). Default general`, example: "hydrant" },
      { key: "groupName", label: "Group", alias: ["item group", "group name", "sub category", "subcategory", "type"], type: "text", max: 120, hint: "Default General", example: "Pipe MS" },
      { key: "uom", label: "Unit", alias: ["uom", "unit of measure", "units"], type: "text", max: 20, hint: "Default Nos. LS = lump sum", example: "Mtr" },
      { key: "hsn", label: "HSN", alias: ["hsn code", "hsn/sac", "sac"], type: "text", max: 20, hint: "", example: "7306" },
      { key: "gstRate", label: "GST %", alias: ["gst", "gst rate", "tax", "tax %", "gst%"], type: "gst", hint: "0, 5, 12, 18 or 28. Default 18", example: 18 },
      { key: "listPrice", label: "List price", alias: ["price", "rate", "mrp", "list rate", "cost", "purchase rate"], type: "number", hint: "₹ per unit; used until a purchase bill sets the latest cost", example: 850 },
      { key: "erectionRate", label: "Erection rate", alias: ["erection", "installation rate", "labour rate"], type: "number", hint: "₹ per unit", example: 120 },
      { key: "markupPct", label: "Markup %", alias: ["markup", "margin %"], type: "number", hint: "Over cost. Default 40", example: 40 },
      { key: "reorderLevel", label: "Safety stock", alias: ["reorder level", "re-order level", "min stock", "minimum stock"], type: "number", hint: "Purchase is alerted below this; 0 = off", example: 0 },
      { key: "volatilePrice", label: "Fast-changing price", alias: ["volatile", "volatile price"], type: "bool", hint: "Yes for pipe and similar", example: "yes" },
      { key: "description", label: "Long description", alias: ["specification", "spec", "details", "technical details"], type: "text", max: 4000, hint: "Printed on quotes, e.g. pump LPM and head", example: "" },
    ],
  },
  boq: {
    title: "BOQ templates", noun: "template line", plural: "template lines",
    matchHint: "One row per line. Rows with the same template name make one template. An existing template (same name) keeps its lines; new lines are added after them and lines with the same description are updated.",
    cols: [
      { key: "template", label: "Template name", alias: ["template", "boq", "boq name", "category"], type: "text", max: 160, required: true, hint: "Required; same name on every line of a template", example: "Hydrant - standard" },
      { key: "system", label: "System", alias: ["segment"], type: "system", hint: `${SYS_LIST}. Needed for a new template`, requiredNew: true, example: "hydrant" },
      { key: "section", label: "Section", alias: ["heading", "group"], type: "text", max: 120, hint: "e.g. A - Pump Room", example: "B - Hydrant" },
      { key: "boqRef", label: "BOQ ref", alias: ["ref", "s no", "sl no", "s.no", "sl.no", "item no"], type: "text", max: 20, hint: "", example: "B.1" },
      { key: "description", label: "Description", alias: ["item", "item description", "particulars", "line"], type: "text", max: 2000, required: true, hint: "Required", example: "MS Pipe Heavy 100 NB" },
      { key: "itemCode", label: "Item code", alias: ["code"], type: "upper", max: 40, hint: "Links the line to the item master (its cost and stock)", example: "" },
      { key: "uom", label: "Unit", alias: ["uom", "units"], type: "text", max: 20, hint: "Default Nos. LS = lump sum", example: "Mtr" },
      { key: "defaultQty", label: "Default qty", alias: ["qty", "quantity"], type: "number", hint: "Default 0", example: 0 },
    ],
  },
};

// ---------------------------------------------------------------- reading the grid
export type Cell = string | number | boolean | string[];
export type ParsedRow = { row: number; values: Record<string, Cell>; problem?: string };
export type ParsedSheet = { rows: ParsedRow[]; columns: string[] };

export const normName = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const text = (c: GridCell | undefined) => (c == null ? "" : String(c).replace(/\s+/g, " ").trim());
const headerKey = (s: string) => s.toLowerCase().replace(/[:*()?]+/g, "").replace(/\s+/g, " ").trim();

/** "₹1,50,000.00" / "150000" / 150000 → 150000; anything else → NaN. */
export function parseNumber(c: GridCell | undefined): number {
  if (c == null) return Number.NaN;
  if (typeof c === "number") return c;
  const s = c.replace(/[₹,\s%]/g, "").replace(/^(rs\.?|inr)/i, "");
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

const SYSTEM_WORDS: [RegExp, SystemKey][] = [
  [/refill/i, "extinguisher_refill"],
  [/extinguish|cylinder/i, "extinguisher_new"],
  [/hydrant|sprinkler|hose|riser/i, "hydrant_sprinkler"],
  [/alarm|fas\b|detect|fire alarm/i, "fire_alarm"],
  [/\bpa\b|voice|evacuation|public address/i, "pa_system"],
  [/spare/i, "spares"],
  [/general|pump|other|misc/i, "general"],
];
/** A system key, its label, or a word that clearly names one ("Hydrant", "FAS", "PA"). */
export function parseSystem(s: string): SystemKey | null {
  const v = s.trim();
  if (!v) return null;
  const key = v.toLowerCase().replace(/[\s-]+/g, "_");
  if (key in SYSTEMS) return key as SystemKey;
  const byLabel = (Object.entries(SYSTEMS) as [SystemKey, string][]).find(([, l]) => l.toLowerCase() === v.toLowerCase());
  if (byLabel) return byLabel[0];
  for (const [re, k] of SYSTEM_WORDS) if (re.test(v)) return k;
  return null;
}

function parseCell(col: MasterCol, raw: GridCell | undefined): { value?: Cell; problem?: string } {
  const t = text(raw);
  if (t === "") return {};
  switch (col.type) {
    case "text":
    case "upper": {
      // units: any spelling of lump sum ("L.S.", "Lump sum") is stored as "LS" like everywhere else
      const v = col.type === "upper" ? t.toUpperCase() : col.key === "uom" ? normalizeUom(t) : t;
      if (col.max && v.length > col.max) return { problem: `${col.label} is longer than ${col.max} characters` };
      return { value: v };
    }
    case "number": {
      const n = parseNumber(raw ?? null);
      if (!Number.isFinite(n) || n < 0 || n > 1e11) return { problem: `${col.label} must be a number of 0 or more` };
      return { value: Math.round(n * 100) / 100 };
    }
    case "int": {
      const n = parseNumber(raw ?? null);
      if (!Number.isInteger(n) || n < 0 || n > 365) return { problem: `${col.label} must be a whole number from 0 to 365` };
      return { value: n };
    }
    case "gst": {
      const n = parseNumber(raw ?? null);
      if (![0, 5, 12, 18, 28].includes(n)) return { problem: `${col.label} must be 0, 5, 12, 18 or 28` };
      return { value: n };
    }
    case "bool": {
      if (/^(y|yes|true|1|on)$/i.test(t)) return { value: true };
      if (/^(n|no|false|0|off)$/i.test(t)) return { value: false };
      return { problem: `${col.label} must be Yes or No` };
    }
    case "system": {
      const s = parseSystem(t);
      return s ? { value: s } : { problem: `Unknown system "${t}". Use one of: ${SYS_LIST}` };
    }
    case "systems": {
      const parts = t.split(/[,;/|]+/).map((p) => p.trim()).filter(Boolean);
      const out: string[] = [];
      for (const p of parts) {
        const s = parseSystem(p);
        if (!s) return { problem: `Unknown system "${p}" in ${col.label}` };
        if (!out.includes(s)) out.push(s);
      }
      return { value: out };
    }
    case "custType": {
      const v = t.toLowerCase();
      return (CUSTOMER_TYPES as readonly string[]).includes(v) ? { value: v } : { problem: `Type must be one of: ${CUSTOMER_TYPES.join(", ")}` };
    }
  }
}

/** Finds the header row (within the first 10 rows) by column names and reads every row under it. */
export function parseMasterGrid(kind: MasterKind, grid: Grid): ParsedSheet | { error: string } {
  const spec = MASTER_SPECS[kind];
  const names = spec.cols.map((c) => new Set([headerKey(c.label), ...(c.alias ?? []).map(headerKey)]));
  let header = -1;
  let colIdx: number[] = [];
  for (let r = 0; r < Math.min(grid.length, 10) && header < 0; r++) {
    const cells = (grid[r] ?? []).map((c) => headerKey(text(c)));
    const idx = spec.cols.map(() => -1);
    const used = new Set<number>();
    // exact label first, then aliases, so "Item name" wins over a "Description" alias when both columns exist
    for (const pass of [0, 1] as const) {
      spec.cols.forEach((c, i) => {
        if (idx[i] >= 0) return;
        const want = pass === 0 ? new Set([headerKey(c.label)]) : names[i];
        const at = cells.findIndex((h, j) => !used.has(j) && h !== "" && want.has(h));
        if (at >= 0) { idx[i] = at; used.add(at); }
      });
    }
    if (spec.cols.every((c, i) => !c.required || idx[i] >= 0)) { header = r; colIdx = idx; }
  }
  const required = spec.cols.filter((c) => c.required).map((c) => c.label).join(" and ");
  if (header < 0) return { error: `Could not find the header row. The first row should have the column${required.includes(" and ") ? "s" : ""} ${required}. Download the template to see every column.` };

  const rows: ParsedRow[] = [];
  for (let r = header + 1; r < grid.length; r++) {
    const g = grid[r] ?? [];
    if (colIdx.every((j) => j < 0 || text(g[j]) === "")) continue; // blank line
    if (rows.length >= MASTER_IMPORT_MAX_ROWS) return { error: `At most ${MASTER_IMPORT_MAX_ROWS.toLocaleString("en-IN")} rows can be imported at once. Split the file.` };
    const out: ParsedRow = { row: r + 1, values: {} };
    spec.cols.forEach((c, i) => {
      if (colIdx[i] < 0 || out.problem) return;
      const p = parseCell(c, g[colIdx[i]]);
      if (p.problem) out.problem = p.problem;
      else if (p.value !== undefined) out.values[c.key] = p.value;
    });
    if (!out.problem) {
      const missing = spec.cols.find((c) => c.required && out.values[c.key] === undefined);
      if (missing) out.problem = `No ${missing.label.toLowerCase()}`;
    }
    rows.push(out);
  }
  if (!rows.length) return { error: "The file has a header row but no rows under it." };
  return { rows, columns: spec.cols.filter((_, i) => colIdx[i] >= 0).map((c) => c.key) };
}

// ---------------------------------------------------------------- matching against what is saved
export type ExistingParty = { id: number; name: string; gstin: string | null } & Record<string, unknown>;
export type ExistingItem = { id: number; code: string; name: string; size: string | null; make: string | null } & Record<string, unknown>;
export type ExistingTemplateLine = { id: number; description: string; section: string | null; boqRef: string | null; uom: string; defaultQty: number; itemId: number | null };
export type ExistingTemplate = { id: number; name: string; lines: ExistingTemplateLine[] };
export type ExistingSets = {
  customers?: ExistingParty[];
  vendors?: ExistingParty[];
  items?: ExistingItem[];
  templates?: ExistingTemplate[];
};

export type PlanAction = "new" | "update" | "same";
export type PlanRow = {
  row: number;
  action: PlanAction;
  /** id of the saved record being updated (customer, vendor, item or template line) */
  id?: number;
  label: string;
  /** the fields this row sets (only filled cells) */
  set: Record<string, Cell>;
  /** field names that differ from what is saved (updates only) */
  changes: string[];
  /** BOQ only: the template the line belongs to (existing id, or the new template's name) */
  templateId?: number;
  templateName?: string;
  itemId?: number | null;
  note?: string;
};
export type PlanSkip = { row: number; label: string; reason: string };
export type MasterPlan = {
  kind: MasterKind;
  rows: PlanRow[];
  skipped: PlanSkip[];
  counts: { new: number; update: number; same: number; skipped: number };
  /** BOQ only: names of templates the import creates */
  newTemplates: string[];
};

const eqVal = (a: unknown, b: unknown) => {
  if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify([...((a as string[]) ?? [])].sort()) === JSON.stringify([...((b as string[]) ?? [])].sort());
  if (typeof a === "number" || typeof b === "number") return Number(a ?? Number.NaN) === Number(b ?? Number.NaN);
  return String(a ?? "") === String(b ?? "");
};
const diff = (set: Record<string, Cell>, saved: Record<string, unknown>) => Object.keys(set).filter((k) => !eqVal(set[k], saved[k]));
const itemKey = (name: string, size: unknown, make: unknown) => [name, size ?? "", make ?? ""].map((v) => normName(String(v))).join("|");

function group<T>(list: T[], key: (t: T) => string | null): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const t of list) {
    const k = key(t);
    if (!k) continue;
    m.set(k, [...(m.get(k) ?? []), t]);
  }
  return m;
}

/**
 * Decides, row by row, what the import will do. `addOnly` skips rows that match a saved record.
 * The same plan is built for the preview and again at apply time (from a fresh read), so nothing stale is written.
 */
export function planMasterImport(kind: MasterKind, sheet: ParsedSheet, existing: ExistingSets, opts: { addOnly?: boolean } = {}): MasterPlan {
  const rows: PlanRow[] = [];
  const skipped: PlanSkip[] = [];
  const newTemplates: string[] = [];
  const skip = (r: ParsedRow, label: string, reason: string) => skipped.push({ row: r.row, label, reason });
  const seen = new Map<string, number>();
  const firstSeen = (k: string, row: number) => {
    const at = seen.get(k);
    if (at === undefined) seen.set(k, row);
    return at;
  };

  if (kind === "customers" || kind === "vendors") {
    const saved = (kind === "customers" ? existing.customers : existing.vendors) ?? [];
    const byGstin = group(saved, (p) => (p.gstin ? p.gstin.toUpperCase() : null));
    const byName = group(saved, (p) => normName(p.name));
    for (const r of sheet.rows) {
      const label = String(r.values.name ?? "");
      if (r.problem) { skip(r, label, r.problem); continue; }
      const gst = r.values.gstin as string | undefined;
      const k = gst ? `g:${gst}` : `n:${normName(label)}`;
      const dupRow = firstSeen(k, r.row);
      if (dupRow !== undefined) { skip(r, label, `Same ${gst ? "GSTIN" : "name"} as row ${dupRow}`); continue; }
      const hits = gst && byGstin.has(gst) ? byGstin.get(gst)! : byName.get(normName(label)) ?? [];
      if (hits.length > 1) { skip(r, label, `${hits.length} saved ${MASTER_SPECS[kind].plural} share this ${gst && byGstin.has(gst) ? "GSTIN" : "name"}; edit it by hand`); continue; }
      if (hits.length === 1) {
        if (opts.addOnly) { skip(r, label, "Already saved (add new only)"); continue; }
        const changes = diff(r.values, hits[0]);
        rows.push({ row: r.row, action: changes.length ? "update" : "same", id: hits[0].id, label, set: r.values, changes });
      } else {
        rows.push({ row: r.row, action: "new", label, set: r.values, changes: [] });
      }
    }
  } else if (kind === "items") {
    const saved = existing.items ?? [];
    const byCode = group(saved, (i) => i.code.toUpperCase());
    const byKey = group(saved, (i) => itemKey(i.name, i.size, i.make));
    for (const r of sheet.rows) {
      const v = r.values;
      const label = [v.name, v.size, v.make].filter(Boolean).join(" · ");
      if (r.problem) { skip(r, label, r.problem); continue; }
      const code = v.code as string | undefined;
      const k = code ? `c:${code}` : `k:${itemKey(String(v.name), v.size, v.make)}`;
      const dupRow = firstSeen(k, r.row);
      if (dupRow !== undefined) { skip(r, label, `Same ${code ? "item code" : "name, size and make"} as row ${dupRow}`); continue; }
      // with a code, only the code matches (a new code is a new item, even if the name exists)
      const hits = code ? byCode.get(code) ?? [] : byKey.get(itemKey(String(v.name), v.size, v.make)) ?? [];
      if (hits.length > 1) { skip(r, label, `${hits.length} saved items have the same name, size and make; add the item code`); continue; }
      if (hits.length === 1) {
        if (opts.addOnly) { skip(r, label, "Already saved (add new only)"); continue; }
        const changes = diff(v, hits[0]);
        rows.push({ row: r.row, action: changes.length ? "update" : "same", id: hits[0].id, label, set: v, changes });
      } else {
        const similar = byKey.get(itemKey(String(v.name), v.size, v.make));
        rows.push({ row: r.row, action: "new", label, set: v, changes: [],
          note: code && similar?.length ? `An item with the same name, size and make exists (${similar[0].code})` : undefined });
      }
    }
  } else {
    const templates = existing.templates ?? [];
    const tByName = group(templates, (t) => normName(t.name));
    const itemsByCode = group(existing.items ?? [], (i) => i.code.toUpperCase());
    const itemsByName = group(existing.items ?? [], (i) => normName(i.name));
    for (const r of sheet.rows) {
      const v = r.values;
      const tName = String(v.template ?? "");
      const label = `${tName}: ${String(v.description ?? "").slice(0, 80)}`;
      if (r.problem) { skip(r, label, r.problem); continue; }
      const tHits = tByName.get(normName(tName)) ?? [];
      if (tHits.length > 1) { skip(r, label, `${tHits.length} saved templates are named "${tName}"; rename one first`); continue; }
      const tpl = tHits[0];
      if (!tpl && !newTemplates.some((n) => normName(n) === normName(tName))) {
        if (!v.system) { skip(r, label, "System is needed for a new template (on its first row)"); continue; }
        newTemplates.push(tName);
      }
      const k = `${normName(tName)}|${normName(String(v.description))}`;
      const dupRow = firstSeen(k, r.row);
      if (dupRow !== undefined) { skip(r, label, `Same template and description as row ${dupRow}`); continue; }
      // link to the item master: by code, else by an exact (unique) item name
      let itemId: number | null | undefined;
      let note: string | undefined;
      if (v.itemCode) {
        const hit = itemsByCode.get(String(v.itemCode));
        if (hit?.length === 1) itemId = hit[0].id;
        else note = `Item code ${v.itemCode} not found: the line is added without a link`;
      } else {
        const hit = itemsByName.get(normName(String(v.description)));
        if (hit?.length === 1) itemId = hit[0].id;
      }
      const line = tpl?.lines.find((l) => normName(l.description) === normName(String(v.description)));
      if (line) {
        if (opts.addOnly) { skip(r, label, "Line already in the template (add new only)"); continue; }
        const lineSet: Record<string, Cell> = {};
        for (const f of ["section", "boqRef", "uom", "defaultQty"] as const) if (v[f] !== undefined) lineSet[f] = v[f];
        const changes = diff(lineSet, line);
        if (itemId !== undefined && itemId !== line.itemId) changes.push("item link");
        rows.push({ row: r.row, action: changes.length ? "update" : "same", id: line.id, templateId: tpl!.id, templateName: tpl!.name, label, set: v, changes, itemId, note });
      } else {
        rows.push({ row: r.row, action: "new", templateId: tpl?.id, templateName: tpl?.name ?? tName, label, set: v, changes: [], itemId, note });
      }
    }
  }
  const counts = { new: 0, update: 0, same: 0, skipped: skipped.length };
  for (const r of rows) counts[r.action]++;
  return { kind, rows, skipped, counts, newTemplates };
}
