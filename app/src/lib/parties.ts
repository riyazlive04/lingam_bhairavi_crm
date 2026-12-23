/**
 * Creating customers and vendors: one set of rules for the Customers and Vendors screens and for the "+ New customer"
 * and "+ New supplier" panels on invoices, cash bills, orders, purchase orders and supplier bills.
 * Maintainer: Sirah Digital.
 *
 * Rules: the name is unique (case does not matter; Tally matches ledgers by name), a GSTIN must pass the check
 * character (lib/gstin) and its state wins for a customer, a new customer gets the owner's default credit limit unless
 * the owner types one, and every new party is audited.
 */
import "server-only";
import { and, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { customers, vendors } from "@/db/schema";
import { audit } from "@/lib/audit";
import { getCustomerDefaults } from "@/lib/document-settings";
import { checkGstin } from "@/lib/gstin";
import { stateFromGstin } from "@/lib/tally/xml";
import { SYSTEMS, type Role } from "@/lib/constants";
import { optStr, partyBase } from "@/app/(app)/vendors/_components/party-schema";

/** A refusal the user can act on; `field` names the input it is about. */
export class PartyError extends Error {
  constructor(message: string, readonly field?: string) { super(message); }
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

type Who = { id: number; role: Role };
export type NewParty = { id: number; name: string; city: string | null; gstin: string | null; state: string | null; paymentTermsDays: number; phone: string | null };

/**
 * Creates a customer. `raw` is the form as a plain object (strings). A blank credit limit, or one typed by anyone but
 * the owner, becomes the owner's default for new customers.
 * @throws z.ZodError or PartyError with a message for the user
 */
export async function createCustomerRecord(db: DB, user: Who, raw: Record<string, unknown>, opts: { via?: string; autoReminders?: boolean } = {}): Promise<NewParty> {
  const d = customerSchema.parse(raw);
  assertGstin(d.gstin);
  await assertUniqueName(db, customers, d.name, "customer");
  const typed = String(raw.creditLimit ?? "").trim();
  const creditLimit = typed === "" || !canSetCreditLimit(user.role) ? (await getCustomerDefaults(db)).creditLimit : d.creditLimit;
  const [c] = await db.insert(customers).values({ ...d, creditLimit, autoReminders: opts.autoReminders ?? true }).returning({ id: customers.id });
  await audit(db, user.id, "create", "customer", c.id, { name: d.name, gstin: d.gstin, creditLimit, creditLimitFromDefault: typed === "", ...(opts.via ? { via: opts.via } : {}) });
  return { id: c.id, name: d.name, city: d.city, gstin: d.gstin, state: d.state, paymentTermsDays: d.paymentTermsDays, phone: d.phone };
}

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
