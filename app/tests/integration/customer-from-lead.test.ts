/**
 * v10 (meeting 31 Dec 2026, customer names not matching Tally): a lead or site survey becoming a customer reuses the
 * customer with the same name instead of making a duplicate, saves a cleaned name, and reports similar names.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { auditLog, customers, users } from "@/db/schema";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
const { findOrCreateCustomerFrom, similarWarning } = await import("@/lib/parties");

let who = { id: 0, role: "sales" as const };
let existingId = 0;

beforeAll(async () => {
  t = await freshSeededDb();
  const [u] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "sales")).limit(1);
  who = { id: u.id, role: "sales" };
  [{ id: existingId }] = await t.db.insert(customers).values({ name: "Lotus Fields Club Pvt Ltd", paymentTermsDays: 30 }).returning({ id: customers.id });
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("findOrCreateCustomerFrom", () => {
  it("reuses the customer with the same name (case and outer spaces ignored)", async () => {
    const r = await findOrCreateCustomerFrom(t.db, who, { name: "  lotus fields club pvt ltd " }, "lead");
    expect(r).toEqual({ id: existingId, created: false, similar: [] });
  });

  it("creates a customer with the cleaned name and reports similar names", async () => {
    const r = await findOrCreateCustomerFrom(t.db, who, { name: "lotus  flied,", phone: "9876543210", city: "Hosur" }, "lead", { leadId: 7 });
    expect(r.created).toBe(true);
    expect(r.similar.map((s) => s.name)).toContain("Lotus Fields Club Pvt Ltd");
    const [c] = await t.db.select().from(customers).where(eq(customers.id, r.id));
    expect([c.name, c.city]).toEqual(["lotus flied", "Hosur"]);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "customer"), eq(auditLog.entityId, r.id))).orderBy(desc(auditLog.id));
    expect(a.details).toMatchObject({ name: "lotus flied", via: "lead", leadId: 7, similarTo: ["Lotus Fields Club Pvt Ltd"] });
    expect(similarWarning(r.similar)).toContain("Check it is not the same as “Lotus Fields Club Pvt Ltd”");
  });

  it("an unrelated new name has no warning", async () => {
    const r = await findOrCreateCustomerFrom(t.db, who, { name: "Harbour View Textiles" }, "site survey");
    expect(r.created).toBe(true);
    expect(similarWarning(r.similar)).toBe("");
  });
});
