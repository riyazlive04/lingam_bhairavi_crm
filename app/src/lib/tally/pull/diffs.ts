/**
 * Differences between a Tally master (customer / vendor ledger, stock item) and its CRM copy. Maintainer: Sirah Digital.
 *
 * The one-way pull never overwrites a filled CRM field. When both sides have a value and they differ, the pull keeps one
 * open tally_diffs row per record and field (planDiff + applyDiffAction below). The owner then chooses on
 * /integrations/tally/differences:
 *   - "Use Tally": the Tally value is copied into the CRM column (resolveDiff); the row becomes use_tally.
 *   - "Keep CRM": the row becomes keep_crm. The same Tally value is never flagged again; a new Tally value is.
 * An open row whose two values agree again (someone fixed one side) is deleted by the next pull.
 */
import "server-only";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, items, tallyDiffs, vendors } from "@/db/schema";
import { audit } from "@/lib/audit";
import { isValidGstin } from "../xml";

export type DiffEntity = "customer" | "vendor" | "item";
export type DiffField = "name" | "gstin" | "address" | "city" | "state" | "phone" | "email" | "contactPerson" | "hsn" | "gstRate" | "uom";
export type DiffChoice = "use_tally" | "keep_crm";
export type DiffRow = typeof tallyDiffs.$inferSelect;
type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

/** Fields compared per record type (also the order they are listed in). */
export const DIFF_FIELDS: Record<DiffEntity, readonly DiffField[]> = {
  customer: ["name", "gstin", "address", "city", "state", "phone", "email", "contactPerson"],
  vendor: ["name", "gstin", "address", "city", "phone", "email", "contactPerson"],
  item: ["name", "hsn", "gstRate", "uom"],
};

export const DIFF_FIELD_LABEL: Record<DiffField, string> = {
  name: "Name", gstin: "GSTIN", address: "Address", city: "City", state: "State", phone: "Phone", email: "Email",
  contactPerson: "Contact person", hsn: "HSN code", gstRate: "GST rate (%)", uom: "Unit",
};

export const DIFF_ENTITY_LABEL: Record<DiffEntity, string> = { customer: "Customer", vendor: "Vendor", item: "Stock item" };

export const diffFieldLabel = (field: string) => DIFF_FIELD_LABEL[field as DiffField] ?? field;

export const isDiffEntity = (v: string): v is DiffEntity => v === "customer" || v === "vendor" || v === "item";

/** CRM page of a record that has differences. */
export function diffEntityHref(entityType: string, id: number): string | null {
  return entityType === "customer" ? `/customers/${id}` : entityType === "vendor" ? `/vendors/${id}` : entityType === "item" ? `/items/${id}` : null;
}

/** A reason a difference could not be resolved, safe to show to the user. */
export class DiffError extends Error {}

// ================================================================ normalising and comparing

const squash = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

/** True for null, undefined and text that is only spaces. */
export const isBlankValue = (v: unknown) => squash(v) === "";

/**
 * The form two values are compared in: trimmed, spaces collapsed; names, emails, cities and states ignore case;
 * GSTIN and HSN are upper-case without spaces; phones are digits only (last 10, so +91 / 0 prefixes do not matter);
 * addresses ignore punctuation and PIN codes; units ignore case, dots and a plural "s".
 */
export function normValue(field: string, v: unknown): string {
  const s = squash(v);
  if (!s) return "";
  switch (field) {
    case "gstin": case "hsn": return s.replace(/\s+/g, "").toUpperCase();
    case "phone": { const d = s.replace(/\D/g, ""); return d.length > 10 ? d.slice(-10) : d; }
    case "email": return s.replace(/\s+/g, "").toLowerCase();
    case "name": case "contactPerson": case "city": return s.toLowerCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
    case "address": return s.toLowerCase().replace(/\b\d{6}\b/g, " ").replace(/[\s,.;:#/\\-]+/g, " ").trim();
    case "state": return s.toLowerCase().replace(/\s*&\s*/g, " and ").replace(/\s+/g, " ").trim();
    case "gstRate": {
      const n = Number(s.replace(/%/g, "").trim());
      return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : s.toLowerCase();
    }
    case "uom": { const u = s.toLowerCase().replace(/[^a-z0-9]/g, ""); return u.length > 2 && u.endsWith("s") ? u.slice(0, -1) : u; }
    default: return s.toLowerCase();
  }
}

export const sameValue = (field: string, a: unknown, b: unknown) => normValue(field, a) === normValue(field, b);

// ================================================================ planning (used by the pull)

/** One compared field of one record. `same` is decided by the caller (some fields accept several Tally forms). */
export type FieldCompare = { field: DiffField; crm: string | null; tally: string | null; same: boolean };

/** What is recorded today for one record + field: the open row, and the most recent resolved one. */
export type DiffState = { open?: DiffRow; lastResolved?: DiffRow };

export type DiffAction =
  /** nothing recorded and nothing to record */
  | { kind: "none" }
  /** the open row is no longer a difference (values agree or one side is empty): delete it */
  | { kind: "close"; id: number }
  /** the open row stays open; its values and lastSeenAt are refreshed */
  | { kind: "refresh"; id: number; valuesChanged: boolean }
  /** the owner chose Keep CRM for this same Tally value: stay quiet */
  | { kind: "ignored" }
  /** a new difference */
  | { kind: "open" };

export const diffKey = (entityId: number, field: string) => `${entityId}:${field}`;

/** Decides what to record for one compared field. Pure. */
export function planDiff(state: DiffState | undefined, c: FieldCompare): DiffAction {
  const differs = !isBlankValue(c.crm) && !isBlankValue(c.tally) && !c.same;
  if (!differs) return state?.open ? { kind: "close", id: state.open.id } : { kind: "none" };
  if (state?.open) {
    const valuesChanged = (state.open.crmValue ?? "") !== (c.crm ?? "") || (state.open.tallyValue ?? "") !== (c.tally ?? "");
    return { kind: "refresh", id: state.open.id, valuesChanged };
  }
  const prev = state?.lastResolved;
  if (prev?.status === "keep_crm" && sameValue(c.field, prev.tallyValue, c.tally)) return { kind: "ignored" };
  return { kind: "open" };
}

const newer = (a: DiffRow, b: DiffRow) => {
  const ta = a.resolvedAt ? new Date(a.resolvedAt).getTime() : 0;
  const tb = b.resolvedAt ? new Date(b.resolvedAt).getTime() : 0;
  return ta !== tb ? ta > tb : a.id > b.id;
};

/** Every recorded difference of one record type, by diffKey(entityId, field). */
export async function loadDiffIndex(db: Pick<DB, "select">, entityType: DiffEntity): Promise<Map<string, DiffState>> {
  const rows = await db.select().from(tallyDiffs).where(eq(tallyDiffs.entityType, entityType)).orderBy(asc(tallyDiffs.id));
  const out = new Map<string, DiffState>();
  for (const r of rows) {
    const k = diffKey(r.entityId, r.field);
    const s = out.get(k) ?? {};
    if (r.status === "open") s.open = r;
    else if (!s.lastResolved || newer(r, s.lastResolved)) s.lastResolved = r;
    out.set(k, s);
  }
  return out;
}

/** Writes one planned action (real runs only, inside the record's transaction). Returns the new open row for "open". */
export async function applyDiffAction(tx: Tx, entityType: DiffEntity, entityId: number, tallyName: string | null, c: FieldCompare, a: DiffAction): Promise<DiffRow | null> {
  const name = tallyName ? tallyName.slice(0, 250) : null;
  switch (a.kind) {
    case "close":
      await tx.delete(tallyDiffs).where(and(eq(tallyDiffs.id, a.id), eq(tallyDiffs.status, "open")));
      return null;
    case "refresh":
      await tx.update(tallyDiffs).set({ crmValue: c.crm, tallyValue: c.tally, tallyName: name, lastSeenAt: new Date() })
        .where(and(eq(tallyDiffs.id, a.id), eq(tallyDiffs.status, "open")));
      return null;
    case "open": {
      const [row] = await tx.insert(tallyDiffs).values({ entityType, entityId, tallyName: name, field: c.field, crmValue: c.crm, tallyValue: c.tally, status: "open" })
        .onConflictDoNothing().returning();
      return row ?? null;
    }
    default:
      return null;
  }
}

// ================================================================ resolving (the review page)

export type ResolvedDiff = {
  id: number; entityType: DiffEntity; entityId: number; field: DiffField; recordName: string; choice: DiffChoice;
  /** the value the CRM holds now */
  value: string | null;
};

const LIMIT: Partial<Record<DiffField, number>> = { name: 200, gstin: 20, city: 80, state: 60, phone: 30, email: 160, contactPerson: 120, hsn: 20, uom: 20, address: 2000 };

type PartyRow = { id: number; name: string; gstin: string | null; address: string | null; city: string | null; state: string | null; phone: string | null; email: string | null; contactPerson: string | null };

async function partyRow(tx: Tx, kind: "customer" | "vendor", id: number): Promise<PartyRow | null> {
  if (kind === "customer") {
    const [r] = await tx.select({ id: customers.id, name: customers.name, gstin: customers.gstin, address: customers.address, city: customers.city, state: customers.state, phone: customers.phone, email: customers.email, contactPerson: customers.contactPerson })
      .from(customers).where(eq(customers.id, id));
    return r ?? null;
  }
  const [r] = await tx.select({ id: vendors.id, name: vendors.name, gstin: vendors.gstin, address: vendors.address, city: vendors.city, phone: vendors.phone, email: vendors.email, contactPerson: vendors.contactPerson })
    .from(vendors).where(eq(vendors.id, id));
  return r ? { ...r, state: null } : null;
}

/** Cleans and checks the Tally value of a customer / vendor field before it is copied into the CRM. */
async function partyValue(tx: Tx, kind: "customer" | "vendor", id: number, field: DiffField, raw: string): Promise<string | null> {
  const noun = kind === "customer" ? "customer" : "vendor";
  switch (field) {
    case "name": {
      if (!raw) throw new DiffError("The name in Tally is blank, so it was not copied");
      const value = raw.slice(0, 200);
      const table = kind === "customer" ? customers : vendors;
      const [clash] = await tx.select({ id: table.id }).from(table).where(and(sql`lower(${table.name}) = lower(${value})`, ne(table.id, id))).limit(1);
      if (clash) throw new DiffError(`Another ${noun} is already called “${value}”. Rename or merge one of them first`);
      return value;
    }
    case "gstin": {
      const g = raw.replace(/\s+/g, "").toUpperCase();
      if (!g) return null;
      if (!isValidGstin(g)) throw new DiffError(`The GSTIN in Tally (${g}) does not look valid, so it was not copied. Correct it in Tally first`);
      return g;
    }
    case "state":
      if (kind !== "customer") throw new DiffError("Vendors have no state in the CRM");
      return raw ? raw.slice(0, LIMIT.state) : null;
    case "address": case "city": case "phone": case "email": case "contactPerson":
      return raw ? raw.slice(0, LIMIT[field]) : null;
    default:
      throw new DiffError("This difference cannot be copied automatically. Change the record by hand");
  }
}

/** Copies the Tally value of one difference into the CRM record. Returns the value before and after. */
async function copyTallyValue(tx: Tx, entity: DiffEntity, d: DiffRow): Promise<{ before: unknown; after: string | number | null; recordName: string }> {
  const field = d.field as DiffField;
  const raw = squash(d.tallyValue);
  if (entity === "item") {
    const [row] = await tx.select({ id: items.id, name: items.name, hsn: items.hsn, gstRate: items.gstRate, uom: items.uom }).from(items).where(eq(items.id, d.entityId));
    if (!row) throw new DiffError("This stock item is no longer in the CRM");
    let after: string | number | null;
    if (field === "name") {
      if (!raw) throw new DiffError("The name in Tally is blank, so it was not copied");
      after = raw.slice(0, 200);
    } else if (field === "hsn") {
      after = raw ? raw.replace(/\s+/g, "").slice(0, 20) : null;
    } else if (field === "gstRate") {
      const n = Number(raw.replace(/%/g, "").trim());
      if (!raw || !Number.isFinite(n) || n < 0 || n > 40) throw new DiffError(`The GST rate in Tally (${raw || "blank"}) is not a valid rate, so it was not copied`);
      after = n;
    } else if (field === "uom") {
      if (!raw) throw new DiffError("The unit in Tally is blank, so it was not copied");
      after = raw.slice(0, 20);
    } else {
      throw new DiffError("This difference cannot be copied automatically. Change the item by hand");
    }
    await tx.update(items).set({ [field]: after } as Partial<typeof items.$inferInsert>).where(eq(items.id, d.entityId));
    return { before: row[field as "name" | "hsn" | "gstRate" | "uom"], after, recordName: field === "name" ? String(after) : row.name };
  }
  const row = await partyRow(tx, entity, d.entityId);
  if (!row) throw new DiffError(`This ${entity} is no longer in the CRM`);
  const after = await partyValue(tx, entity, d.entityId, field, raw);
  if (entity === "customer") await tx.update(customers).set({ [field]: after } as Partial<typeof customers.$inferInsert>).where(eq(customers.id, d.entityId));
  else await tx.update(vendors).set({ [field]: after } as Partial<typeof vendors.$inferInsert>).where(eq(vendors.id, d.entityId));
  return { before: row[field as keyof PartyRow], after, recordName: field === "name" && after ? after : row.name };
}

async function recordNameOf(tx: Tx, entity: DiffEntity, id: number): Promise<string | null> {
  if (entity === "item") return (await tx.select({ name: items.name }).from(items).where(eq(items.id, id)))[0]?.name ?? null;
  return (await partyRow(tx, entity, id))?.name ?? null;
}

/**
 * "Use Tally" copies the Tally value into the CRM column (checked: valid GSTIN, numeric GST rate, no name clash with
 * another customer / vendor); "Keep CRM" leaves the CRM as it is. Either way the difference is closed with who and when,
 * and an audit entry is written. Throws DiffError with a user-facing reason.
 */
export async function resolveDiff(db: DB, id: number, choice: DiffChoice, userId: number | null): Promise<ResolvedDiff> {
  return db.transaction(async (tx) => {
    const [d] = await tx.select().from(tallyDiffs).where(eq(tallyDiffs.id, id)).for("update");
    if (!d) throw new DiffError("This difference is no longer on the list. The latest sync may have cleared it");
    if (d.status !== "open") throw new DiffError("This difference was already handled");
    const entity = d.entityType;
    if (!isDiffEntity(entity) || !DIFF_FIELDS[entity].includes(d.field as DiffField)) {
      throw new DiffError("This difference cannot be handled here. Change the record by hand");
    }
    const field = d.field as DiffField;
    const now = new Date();
    if (choice === "keep_crm") {
      const recordName = (await recordNameOf(tx, entity, d.entityId)) ?? d.tallyName ?? "";
      await tx.update(tallyDiffs).set({ status: "keep_crm", resolvedBy: userId, resolvedAt: now }).where(eq(tallyDiffs.id, id));
      await audit(tx as unknown as DB, userId, "update", "tally_diff", id, {
        choice: "keep_crm", entityType: entity, entityId: d.entityId, field, crmValue: d.crmValue, tallyValue: d.tallyValue,
      });
      return { id, entityType: entity, entityId: d.entityId, field, recordName, choice, value: d.crmValue };
    }
    const r = await copyTallyValue(tx, entity, d);
    await tx.update(tallyDiffs).set({ status: "use_tally", resolvedBy: userId, resolvedAt: now }).where(eq(tallyDiffs.id, id));
    await audit(tx as unknown as DB, userId, "update", entity, d.entityId, { source: "tally_diff", diffId: id, field }, { [field]: [r.before ?? null, r.after] });
    return { id, entityType: entity, entityId: d.entityId, field, recordName: r.recordName, choice, value: r.after == null ? null : String(r.after) };
  });
}

/** Resolves several differences one by one; one that cannot be applied does not stop the others. */
export async function resolveDiffs(db: DB, ids: number[], choice: DiffChoice, userId: number | null): Promise<{ done: ResolvedDiff[]; failed: { id: number; message: string }[] }> {
  const done: ResolvedDiff[] = [];
  const failed: { id: number; message: string }[] = [];
  for (const id of [...new Set(ids)]) {
    try {
      done.push(await resolveDiff(db, id, choice, userId));
    } catch (e) {
      if (!(e instanceof DiffError)) console.error("[tally] resolving a difference failed", e);
      failed.push({ id, message: e instanceof DiffError ? e.message : "Could not be applied" });
    }
  }
  return { done, failed };
}

// ================================================================ listing (the review page)

export type DiffListRow = {
  id: number; field: DiffField; label: string;
  /** what the CRM holds now (falls back to the value seen at the last sync when the record is gone) */
  crmValue: string | null;
  tallyValue: string | null;
  /** the CRM was changed by hand since and agrees with Tally now; the next sync clears the row */
  matchesNow: boolean;
  firstSeenAt: Date; lastSeenAt: Date;
};

export type DiffGroup = {
  key: string; entityType: DiffEntity; entityId: number; recordName: string; tallyName: string | null;
  href: string | null; exists: boolean; rows: DiffListRow[];
};

const ENTITY_ORDER: Record<DiffEntity, number> = { customer: 0, vendor: 1, item: 2 };

/** Open differences grouped by record, customers first, then vendors and stock items, each by name. */
export async function listOpenDiffs(db: Pick<DB, "select">, limit = 500): Promise<DiffGroup[]> {
  const rows = (await db.select().from(tallyDiffs).where(eq(tallyDiffs.status, "open"))
    .orderBy(asc(tallyDiffs.entityType), asc(tallyDiffs.entityId), asc(tallyDiffs.id)).limit(limit))
    .filter((r) => isDiffEntity(r.entityType));
  if (!rows.length) return [];
  const idsOf = (t: DiffEntity) => [...new Set(rows.filter((r) => r.entityType === t).map((r) => r.entityId))];
  const [cs, vs, its] = await Promise.all([
    idsOf("customer").length ? db.select().from(customers).where(inArray(customers.id, idsOf("customer"))) : Promise.resolve([]),
    idsOf("vendor").length ? db.select().from(vendors).where(inArray(vendors.id, idsOf("vendor"))) : Promise.resolve([]),
    idsOf("item").length ? db.select().from(items).where(inArray(items.id, idsOf("item"))) : Promise.resolve([]),
  ]);
  const live = new Map<string, Record<string, unknown> & { name: string }>();
  for (const c of cs) live.set(`customer:${c.id}`, c);
  for (const v of vs) live.set(`vendor:${v.id}`, v);
  for (const i of its) live.set(`item:${i.id}`, i);

  const groups = new Map<string, DiffGroup>();
  for (const r of rows) {
    const entityType = r.entityType as DiffEntity;
    const key = `${entityType}:${r.entityId}`;
    const rec = live.get(key);
    let g = groups.get(key);
    if (!g) {
      g = {
        key, entityType, entityId: r.entityId, recordName: rec?.name ?? r.tallyName ?? `${DIFF_ENTITY_LABEL[entityType]} ${r.entityId}`,
        tallyName: r.tallyName, href: rec ? diffEntityHref(entityType, r.entityId) : null, exists: !!rec, rows: [],
      };
      groups.set(key, g);
    }
    const field = r.field as DiffField;
    const now = rec ? rec[field] : undefined;
    const crmValue = rec ? (now == null || now === "" ? null : String(now)) : r.crmValue;
    g.rows.push({
      id: r.id, field, label: diffFieldLabel(field), crmValue, tallyValue: r.tallyValue,
      matchesNow: !!rec && !isBlankValue(crmValue) && sameValue(field, crmValue, r.tallyValue),
      firstSeenAt: r.firstSeenAt, lastSeenAt: r.lastSeenAt,
    });
  }
  const order = (e: DiffEntity) => DIFF_FIELDS[e];
  return [...groups.values()]
    .map((g) => ({ ...g, rows: g.rows.sort((a, b) => order(g.entityType).indexOf(a.field) - order(g.entityType).indexOf(b.field) || a.id - b.id) }))
    .sort((a, b) => ENTITY_ORDER[a.entityType] - ENTITY_ORDER[b.entityType] || a.recordName.localeCompare(b.recordName));
}
