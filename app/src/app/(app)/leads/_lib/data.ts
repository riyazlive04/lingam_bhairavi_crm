/** Leads module: shared page queries. Maintainer: Sirah Digital. */
import "server-only";
import { and, asc, eq, inArray, or } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, leads, users } from "@/db/schema";
import { OPEN_LEAD_STATUSES } from "@/lib/leads";

/** Sales people and admins who can own a lead. */
export function leadOwners(db: DB) {
  return db.select({ id: users.id, name: users.name }).from(users)
    .where(and(eq(users.active, true), or(eq(users.role, "sales"), eq(users.role, "admin"))))
    .orderBy(asc(users.name));
}

/** Everyone a lead can belong to (Lead of): all active staff, with their role. */
export function leadOfOptions(db: DB) {
  return db.select({ id: users.id, name: users.name, role: users.role }).from(users).where(eq(users.active, true)).orderBy(asc(users.name));
}

/** What the capture form needs for customer matching and the duplicate warning. */
export async function leadFormOptions(db: DB) {
  const [customerList, openLeads, owners, staff] = await Promise.all([
    db.select({ id: customers.id, name: customers.name, phone: customers.phone, email: customers.email, city: customers.city })
      .from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name)),
    db.select({ id: leads.id, number: leads.number, name: leads.name, phone: leads.phone })
      .from(leads).where(inArray(leads.status, [...OPEN_LEAD_STATUSES])),
    leadOwners(db),
    leadOfOptions(db),
  ]);
  return { customers: customerList, openLeads, owners, staff };
}
