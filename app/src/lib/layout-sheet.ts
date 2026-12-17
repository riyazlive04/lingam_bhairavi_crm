/**
 * Site survey layout drawing sheet: the built-in legend symbols, the owner's legend and notes (settings
 * "layoutSheet" for Linga Bhairavi, "chakraa:layoutSheet" for Chakraa Fire) and the per-print fields kept in the
 * page's query string (title, drawing number, scale, revision, date, notes, rotation, paper), so a printed copy can
 * be printed again the same way. Pure parsers plus one reader; safe to unit-test. Maintainer: Sirah Digital.
 */
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { settings } from "@/db/schema";
import { companySettingKey, type CompanyKey } from "./companies";

/** Built-in legend symbols, in their standard order. The drawings live in site-surveys/_components/legend-symbols. */
export const LEGEND_SYMBOLS = [
  { key: "hydrant_single", label: "Single hydrant valve" },
  { key: "hydrant_double", label: "Double hydrant valve" },
  { key: "hose_reel", label: "Hose reel drum" },
  { key: "landing_valve", label: "Landing valve" },
  { key: "fire_brigade_inlet", label: "Fire brigade inlet" },
  { key: "butterfly_valve", label: "Butterfly valve" },
  { key: "non_return_valve", label: "Non-return valve" },
  { key: "gate_valve", label: "Gate / sluice valve" },
  { key: "air_release_valve", label: "Air release valve" },
  { key: "pressure_switch", label: "Pressure switch" },
  { key: "pressure_gauge", label: "Pressure gauge" },
  { key: "main_pump", label: "Main pump" },
  { key: "jockey_pump", label: "Jockey pump" },
  { key: "booster_pump", label: "Booster pump" },
  { key: "ext_abc", label: "Fire extinguisher ABC" },
  { key: "ext_co2", label: "CO2 extinguisher" },
  { key: "ext_foam", label: "Mechanical foam extinguisher" },
  { key: "ext_clean_agent", label: "Clean agent extinguisher" },
  { key: "dcp_trolley", label: "DCP trolley" },
  { key: "sprinkler_pendant", label: "Sprinkler, pendant" },
  { key: "sprinkler_upright", label: "Sprinkler, upright" },
  { key: "smoke_detector", label: "Smoke detector" },
  { key: "heat_detector", label: "Heat detector" },
  { key: "manual_call_point", label: "Manual call point" },
  { key: "hooter", label: "Hooter / sounder" },
  { key: "fire_alarm_panel", label: "Fire alarm panel" },
  { key: "hydrant_line", label: "Hydrant pipe line" },
  { key: "sprinkler_line", label: "Sprinkler pipe line" },
] as const;

export type LegendSymbolKey = (typeof LEGEND_SYMBOLS)[number]["key"];
export type LegendRow = { key: LegendSymbolKey; label: string; visible: boolean };
export type LayoutSheetSettings = { legend: LegendRow[]; notes: string[] };

export const LEGEND_LABEL_MAX = 40;
export const LAYOUT_NOTES_MAX = 8;
export const LAYOUT_NOTE_MAX = 200;

export const DEFAULT_LAYOUT_NOTES = [
  "All dimensions are in millimetres unless noted otherwise.",
  "Positions are indicative. Final positions as per site conditions.",
  "Do not scale the drawing.",
];

const SYMBOL_KEYS = new Set<string>(LEGEND_SYMBOLS.map((x) => x.key));
export const isLegendKey = (v: unknown): v is LegendSymbolKey => typeof v === "string" && SYMBOL_KEYS.has(v);
export const defaultLegend = (): LegendRow[] => LEGEND_SYMBOLS.map((x) => ({ key: x.key, label: x.label, visible: true }));
export const legendDefaultLabel = (k: LegendSymbolKey) => LEGEND_SYMBOLS.find((x) => x.key === k)!.label;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * Stored value to settings. The stored legend order wins; a built-in symbol missing from it (added in a later
 * release) is appended, shown. Unknown keys and repeats are dropped; a blank name falls back to the standard name.
 */
export function parseLayoutSheetSettings(raw: unknown): LayoutSheetSettings {
  const v = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const seen = new Set<string>();
  const legend: LegendRow[] = [];
  if (Array.isArray(v.legend)) {
    for (const r of v.legend) {
      const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
      if (!isLegendKey(o.key) || seen.has(o.key)) continue;
      seen.add(o.key);
      legend.push({ key: o.key, label: str(o.label, LEGEND_LABEL_MAX) || legendDefaultLabel(o.key), visible: o.visible !== false });
    }
  }
  for (const d of defaultLegend()) if (!seen.has(d.key)) legend.push(d);
  const notes = Array.isArray(v.notes)
    ? v.notes.map((n) => str(n, LAYOUT_NOTE_MAX)).filter(Boolean).slice(0, LAYOUT_NOTES_MAX)
    : DEFAULT_LAYOUT_NOTES;
  return { legend, notes };
}

/** Settings key "layoutSheet" (Linga Bhairavi) or "chakraa:layoutSheet". */
export const layoutSheetKey = (company: CompanyKey) => companySettingKey("layoutSheet", company);

export async function getLayoutSheetSettings(db: DB, company: CompanyKey = "lbe"): Promise<LayoutSheetSettings> {
  try {
    const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, layoutSheetKey(company)));
    return parseLayoutSheetSettings(row?.value);
  } catch {
    return parseLayoutSheetSettings(undefined);
  }
}

/**
 * Settings form to stored value: rows `key_<i>`, `label_<i>`, `show_<i>` (checkbox) and `pos_<i>` (position
 * number); sorted by position, ties keep the form order. Notes: one per line.
 */
export function layoutSettingsFromForm(form: FormData): LayoutSheetSettings {
  const rows: { row: LegendRow; pos: number; i: number }[] = [];
  const count = Math.min(Number(form.get("count")) || 0, LEGEND_SYMBOLS.length);
  for (let i = 0; i < count; i++) {
    const key = form.get(`key_${i}`);
    if (!isLegendKey(key)) continue;
    const pos = Number(form.get(`pos_${i}`));
    rows.push({
      row: { key, label: str(form.get(`label_${i}`), LEGEND_LABEL_MAX) || legendDefaultLabel(key), visible: form.get(`show_${i}`) === "on" },
      pos: Number.isFinite(pos) ? pos : i + 1,
      i,
    });
  }
  rows.sort((a, b) => a.pos - b.pos || a.i - b.i);
  const notes = String(form.get("notes") ?? "").split(/\r?\n/);
  return parseLayoutSheetSettings({ legend: rows.map((r) => r.row), notes });
}

// ---------------------------------------------------------------- per-print fields (query string)
export const PAPERS = ["a3", "a4"] as const;
export type Paper = (typeof PAPERS)[number];
export const ROTATIONS = [0, 90, 180, 270] as const;
export type Rotation = (typeof ROTATIONS)[number];

export type LayoutPrint = {
  paper: Paper;
  rotate: Rotation;
  title: string;
  dwg: string;
  scale: string;
  rev: string;
  /** YYYY-MM-DD */
  date: string;
  drawn: string;
  checked: string;
  approved: string;
  /** extra notes for this print only, one per line */
  notes: string;
};

export const DEFAULT_LAYOUT_TITLE = "Fire Protection Layout";
export const PRINT_FIELD_MAX = { title: 80, dwg: 60, scale: 20, rev: 10, drawn: 60, checked: 60, approved: 60, notes: 600 } as const;

export type LayoutDefaults = { dwg: string; date: string; drawn: string; checked: string; approved: string };

/** Drawing number: the survey number with the sheet number, "LBE/SS/2026-27/0005-L1". */
export const drawingNumber = (surveyNumber: string, sheet: number) => `${surveyNumber}-L${Math.max(1, Math.trunc(sheet) || 1)}`;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const field = (v: string | string[] | undefined, max: number, fallback: string) => {
  const x = one(v);
  return x == null ? fallback : x.slice(0, max);
};

/** Query string to per-print fields; anything missing takes the default for this survey and file. */
export function parseLayoutPrint(sp: Record<string, string | string[] | undefined>, d: LayoutDefaults): LayoutPrint {
  const paper = one(sp.paper) === "a4" ? "a4" : "a3";
  const r = Number(one(sp.rot));
  const rotate = (ROTATIONS as readonly number[]).includes(r) ? (r as Rotation) : 0;
  const date = one(sp.date);
  return {
    paper,
    rotate,
    title: field(sp.title, PRINT_FIELD_MAX.title, DEFAULT_LAYOUT_TITLE),
    dwg: field(sp.dwg, PRINT_FIELD_MAX.dwg, d.dwg),
    scale: field(sp.scale, PRINT_FIELD_MAX.scale, "NTS"),
    rev: field(sp.rev, PRINT_FIELD_MAX.rev, "R0"),
    date: date && ISO_DATE.test(date) ? date : d.date,
    drawn: field(sp.drawn, PRINT_FIELD_MAX.drawn, d.drawn),
    checked: field(sp.checked, PRINT_FIELD_MAX.checked, d.checked),
    approved: field(sp.approved, PRINT_FIELD_MAX.approved, d.approved),
    notes: field(sp.notes, PRINT_FIELD_MAX.notes, ""),
  };
}

/** Per-print fields to a query string (every field, so the URL alone reproduces the print). */
export function layoutPrintQuery(p: LayoutPrint): string {
  const q = new URLSearchParams();
  q.set("paper", p.paper);
  q.set("rot", String(p.rotate));
  for (const k of ["title", "dwg", "scale", "rev", "date", "drawn", "checked", "approved", "notes"] as const) q.set(k, p[k]);
  return q.toString();
}

export const rotateBy = (r: Rotation, step: 90 | -90): Rotation => (((r + step) % 360 + 360) % 360) as Rotation;

/** Typed notes for this print: one per line, blanks dropped. */
export const printNotes = (notes: string) => notes.split(/\r?\n/).map((n) => n.trim()).filter(Boolean);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-17" to "17 Dec 2026"; the same text on the server and in the browser. */
export function sheetDate(iso: string): string {
  if (!ISO_DATE.test(iso)) return iso;
  const [y, m, d] = iso.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${MONTHS[m - 1] ?? ""} ${y}`;
}

/** Survey files that can go on a layout sheet: photos and image exports. PDFs are not drawn (no PDF renderer on the server). */
export const LAYOUT_MIMES = ["image/jpeg", "image/png", "image/webp"];
export const canPrintLayout = (mime: string) => LAYOUT_MIMES.includes(mime);
