/**
 * v5 audit diffs (Quotation Reference Pack, "record user, timestamp, old/new values"). Pure helpers, no server imports,
 * so pages, actions and tests can all use them. Maintainer: Sirah Digital.
 *
 * Stored shape in audit_log.changes: { field: [before, after] }, e.g. { discountPct: [2, 4] }.
 */

export type FieldChange = [before: unknown, after: unknown];
export type AuditChanges = Record<string, FieldChange>;

/** Normalises values so 2 vs "2", null vs undefined and Date vs ISO string do not count as changes. */
function norm(v: unknown): unknown {
  if (v === undefined || v === "") return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "number" && !Number.isFinite(v)) return null;
  if (typeof v === "string" && v.trim() !== "" && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
  if (typeof v === "object" && v !== null) return JSON.stringify(v);
  return v;
}

/** The fields among `keys` whose value differs between `before` and `after`. Empty object = nothing changed. */
export function diffFields<T extends object>(before: Partial<T> | null | undefined, after: Partial<T>, keys: readonly (keyof T & string)[]): AuditChanges {
  const out: AuditChanges = {};
  for (const k of keys) {
    if (!(k in after)) continue; // a field the update did not touch
    const b = before ? (before as Record<string, unknown>)[k] : undefined;
    const a = (after as Record<string, unknown>)[k];
    if (norm(b) === norm(a)) continue;
    out[k] = [b instanceof Date ? b.toISOString() : b ?? null, a instanceof Date ? a.toISOString() : a ?? null];
  }
  return out;
}

export const hasChanges = (c: AuditChanges | null | undefined): c is AuditChanges => !!c && Object.keys(c).length > 0;

/** Reads audit_log.changes defensively (it is jsonb and may hold anything). */
export function parseChanges(v: unknown): AuditChanges | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: AuditChanges = {};
  for (const [k, pair] of Object.entries(v as Record<string, unknown>)) {
    if (Array.isArray(pair) && pair.length === 2) out[k] = [pair[0], pair[1]];
  }
  return Object.keys(out).length ? out : null;
}

/** Field names a user without buying-cost access must never see in a diff. */
export const COST_FIELDS = new Set(["markupPct", "costTotal", "costRate", "fixedOverheadAmount", "targetMarginPct", "lineFloor", "landedCost"]);

/** Drops cost fields for roles that may not see buying cost. */
export function visibleChanges(c: AuditChanges | null, showCost: boolean): AuditChanges | null {
  if (!c) return null;
  if (showCost) return c;
  const out: AuditChanges = {};
  for (const [k, v] of Object.entries(c)) if (!COST_FIELDS.has(k)) out[k] = v;
  return Object.keys(out).length ? out : null;
}

/** Fields that hold a user id: the history shows the person's name instead of the number. */
export const PERSON_FIELDS: Record<string, string> = { ownerId: "Owner", leadOfId: "Lead of", salespersonId: "Salesperson" };
/** Coded values shown with their label in the history. */
const VALUE_LABELS: Record<string, Record<string, string>> = { leadType: { introduction: "Introduction", enquiry: "Enquiry" } };

/** Puts names and labels in place of user ids and codes, using the given id to name lookup. */
export function readableChanges(c: AuditChanges | null, names: ReadonlyMap<number, string>): AuditChanges | null {
  if (!c) return null;
  const out: AuditChanges = {};
  for (const [k, [b, a]] of Object.entries(c)) {
    const fix = (v: unknown) => (PERSON_FIELDS[k] && typeof v === "number" ? names.get(v) ?? `User ${v}`
      : VALUE_LABELS[k] && typeof v === "string" ? VALUE_LABELS[k][v] ?? v : v);
    out[k] = [fix(b), fix(a)];
  }
  return out;
}

/** "discountPct" → "Discount pct", "lostVerificationStatus" → "Lost verification status". */
export function fieldLabel(k: string): string {
  if (PERSON_FIELDS[k]) return PERSON_FIELDS[k];
  const s = k.replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Short display text for one side of a change. */
export function changeValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "(empty)";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  if (typeof v === "boolean") return v ? "Yes" : "No";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 79)}…` : s;
}
