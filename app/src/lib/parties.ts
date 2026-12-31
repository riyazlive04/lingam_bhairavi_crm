/**
 * Creating customers and vendors: one set of rules for the Customers and Vendors screens and for the "+ New customer"
 * and "+ New supplier" panels on invoices, cash bills, orders, purchase orders and supplier bills.
 * Maintainer: Sirah Digital.
 *
 * Rules: the name is unique (case does not matter; Tally matches ledgers by name), a GSTIN must pass the check
 * character (lib/gstin) and its state wins for a customer, a new customer gets the owner's default credit limit unless
 * the owner types one, and every new party is audited.
 * A new customer's name is saved without trailing commas or spaces, a GSTIN already on another customer is refused,
 * and a name like an existing customer's (lib/party-similar) needs "Create anyway" (`confirmSimilar`), so a short or
 * misspelt name typed on a quotation or invoice does not become a second customer (client meeting, 31 Dec 2026).
 */
import "server-only";
import { and, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { customers, vendors } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getCustomerDefaults } from "@/lib/document-settings";
import { checkGstin, normalizeGstin } from "@/lib/gstin";
import { cleanPartyName, similarParties } from "@/lib/party-similar";
import { stateFromGstin } from "@/lib/tally/xml";
import { SYSTEMS, type Role } from "@/lib/constants";
import { optStr, partyBase } from "@/app/(app)/vendors/_components/party-schema";

/** A refusal the user can act on; `field` names the input it is about. */
export class PartyError extends Error {
  constructor(message: string, readonly field?: string) { super(message); }
}

export type SimilarParty = { id: number; name: string; city: string | null };

/** The name is like an existing customer's: the form shows them and offers "Create anyway" (`confirmSimilar`). */
export class SimilarPartyError extends PartyError {
  constructor(readonly matches: SimilarParty[]) {
    const names = matches.slice(0, 3).map((m) => `“${m.name}”${m.city ? ` (${m.city})` : ""}`).join(", ");
    super(`${matches.length === 1 ? "A customer with a similar name already exists" : "Customers with similar names already exist"}: ${names}. Pick the existing customer, or use “Create anyway” if this is a different company.`, "name");
  }
}

export const customerSchema = z.object({
  ...partyBase,
  type: z.enum(["customer", "consultant", "builder"]).default("customer"),
  state: optStr(60),
  creditLimit: z.coerce.number().min(0).default(0),
}).transform((d) => ({ ...d, state: stateFromGstin(d.gstin) ?? d.state })); // GST: the state in the GSTIN decides the place of supply

export const vendorSchema = z.object({ ...partyBase });

/** Only the owner sets credit limits: an over-limit order needs the owner's confirmation, so no other role may move the limit. */
export const canSetCreditLimit = (role: string) => role === "admin";

/**
 * A new or changed GSTIN must pass the check character. A GSTIN already saved on the record (from Tally or an older
 * screen) may stay as it is, so editing other fields of that party still works.
 */
export function assertGstin(gstin: string | null | undefined, saved?: string | null) {
  if (!gstin || (saved && saved.trim().toUpperCase() === gstin.trim().toUpperCase())) return;
  const c = checkGstin(gstin);
  if (!c.ok) throw new PartyError(c.problem || "Enter a valid GSTIN", "gstin");
}

async function assertUniqueName(db: DB, table: typeof customers | typeof vendors, name: string, kind: string, exceptId?: number) {
  const dup = await db.select({ id: table.id }).from(table)
    .where(and(sql`lower(${table.name}) = lower(${name})`, exceptId ? ne(table.id, exceptId) : undefined)).limit(1);
  if (dup.length) throw new PartyError(`A ${kind} named “${name}” already exists`, "name");
}

/** A GSTIN already on another customer is refused (one GSTIN, one customer). */
async function assertUniqueCustomerGstin(db: DB, gstin: string | null | undefined, exceptId?: number) {
  const g = normalizeGstin(gstin);
  if (!g) return;
  const [dup] = await db.select({ id: customers.id, name: customers.name }).from(customers)
    .where(and(sql`upper(replace(${customers.gstin}, ' ', '')) = ${g}`, exceptId ? ne(customers.id, exceptId) : undefined)).limit(1);
  if (dup) throw new PartyError(`This GSTIN is already on customer “${dup.name}”. Pick that customer instead.`, "gstin");
}

/**
 * Existing customers whose name is like `name` (lib/party-similar). A customer whose own GSTIN differs from the new
 * one is a different registered business and is left out.
 */
export async function findSimilarCustomers(db: DB, name: string, gstin?: string | null, limit = 5): Promise<SimilarParty[]> {
  const g = normalizeGstin(gstin);
  const all = await db.select({ id: customers.id, name: customers.name, city: customers.city, gstin: customers.gstin }).from(customers);
  const pool = g ? all.filter((c) => !normalizeGstin(c.gstin) || normalizeGstin(c.gstin) === g) : all;
  return similarParties(name, pool, limit).map(({ id, name: n, city }) => ({ id, name: n, city }));
}

type Who = { id: number; role: Role };
export type NewParty = { id: number; name: string; city: string | null; gstin: string | null; state: string | null; paymentTermsDays: number; phone: string | null };

/**
 * Creates a customer. `raw` is the form as a plain object (strings). A blank credit limit, or one typed by anyone but
 * the owner, becomes the owner's default for new customers.
 * @throws z.ZodError or PartyError with a message for the user
 */
export async function createCustomerRecord(
  db: DB, user: Who, raw: Record<string, unknown>, opts: { via?: string; autoReminders?: boolean; confirmSimilar?: boolean } = {},
): Promise<NewParty> {
  const d = customerSchema.parse({ ...raw, name: cleanPartyName(String(raw.name ?? "")) });
  assertGstin(d.gstin);
  await assertUniqueName(db, customers, d.name, "customer");
  await assertUniqueCustomerGstin(db, d.gstin);
  if (!opts.confirmSimilar) {
    const similar = await findSimilarCustomers(db, d.name, d.gstin);
    if (similar.length) throw new SimilarPartyError(similar);
  }
  const typed = String(raw.creditLimit ?? "").trim();
  const creditLimit = typed === "" || !canSetCreditLimit(user.role) ? (await getCustomerDefaults(db)).creditLimit : d.creditLimit;
  const [c] = await db.insert(customers).values({ ...d, creditLimit, autoReminders: opts.autoReminders ?? true }).returning({ id: customers.id });
  await audit(db, user.id, "create", "customer", c.id, {
    name: d.name, gstin: d.gstin, creditLimit, creditLimitFromDefault: typed === "", ...(opts.via ? { via: opts.via } : {}), ...(opts.confirmSimilar ? { confirmedSimilar: true } : {}),
  });
  return { id: c.id, name: d.name, city: d.city, gstin: d.gstin, state: d.state, paymentTermsDays: d.paymentTermsDays, phone: d.phone };
}

/**
 * One-click conversions (a lead, or a site survey's lead, becoming a customer): reuse the customer with the same name
 * instead of making a duplicate; otherwise create one with the cleaned name. Similar names are returned so the screen
 * can warn (these flows have no form to confirm on), not blocked.
 */
export async function findOrCreateCustomerFrom(
  db: DB, user: Who,
  v: { name: string; contactPerson?: string | null; phone?: string | null; email?: string | null; city?: string | null; notes?: string | null },
  via: string, extraAudit: Record<string, unknown> = {},
): Promise<{ id: number; created: boolean; similar: SimilarParty[] }> {
  const name = cleanPartyName(v.name).slice(0, 200);
  if (!name) throw new PartyError("Name is required", "name");
  const [same] = await db.select({ id: customers.id }).from(customers).where(sql`lower(trim(${customers.name})) = lower(${name})`).limit(1);
  if (same) return { id: same.id, created: false, similar: [] };
  const similar = await findSimilarCustomers(db, name);
  const [c] = await db.insert(customers).values({
    name, contactPerson: v.contactPerson ? v.contactPerson.slice(0, 120) : null, phone: v.phone ?? null, email: v.email ?? null, city: v.city ?? null,
    notes: v.notes ?? null, type: "customer", creditLimit: (await getCustomerDefaults(db)).creditLimit,
  }).returning({ id: customers.id });
  await audit(db, user.id, "create", "customer", c.id, { name, via, ...extraAudit, ...(similar.length ? { similarTo: similar.map((x) => x.name) } : {}) });
  return { id: c.id, created: true, similar };
}

/** "Check it is not the same as X, Y" for a flash message, or "". */
export const similarWarning = (similar: SimilarParty[]) =>
  similar.length ? `. Check it is not the same as ${similar.slice(0, 3).map((x) => `“${x.name}”`).join(", ")}: if it is, pick that customer instead` : "";

const systemKeys = Object.keys(SYSTEMS);

/**
 * Creates a vendor (supplier). `systems` are the system keys the vendor supplies (unknown keys are dropped).
 * @throws z.ZodError or PartyError with a message for the user
 */
export async function createVendorRecord(db: DB, user: Who, raw: Record<string, unknown>, systems: string[] = [], opts: { via?: string } = {}): Promise<NewParty> {
  const d = vendorSchema.parse(raw);
  assertGstin(d.gstin);
  await assertUniqueName(db, vendors, d.name, "vendor");
  const [v] = await db.insert(vendors).values({ ...d, systems: systems.filter((s) => systemKeys.includes(s)) }).returning({ id: vendors.id });
  await audit(db, user.id, "create", "vendor", v.id, { name: d.name, gstin: d.gstin, ...(opts.via ? { via: opts.via } : {}) });
  return { id: v.id, name: d.name, city: d.city, gstin: d.gstin, state: stateFromGstin(d.gstin), paymentTermsDays: d.paymentTermsDays, phone: d.phone };
}

/** Same unique-name rule for an edit. */
export const assertUniqueCustomerName = (db: DB, name: string, exceptId: number) => assertUniqueName(db, customers, name, "customer", exceptId);
export const assertUniqueVendorName = (db: DB, name: string, exceptId: number) => assertUniqueName(db, vendors, name, "vendor", exceptId);
