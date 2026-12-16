/**
 * Fixes from the role simulations:
 * - a supply-only delivery cannot take more than the free stock (on hand less what is reserved for other orders)
 * - "Duplicate" copies a quotation without its discount, so a discount must be approved again on the copy
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { customers, deliveries, items, quotations, salesOrderLines, salesOrders, stockAllocations, stockMovements, users } from "@/db/schema";
import { todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));

const { recordDelivery } = await import("@/app/(app)/orders/actions");
const { duplicateQuotation } = await import("@/app/(app)/quotations/actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const today = todayIST();

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" };
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("delivery stock check", () => {
  it("refuses more than the free stock and allows what is free", async () => {
    const [c] = await t.db.insert(customers).values({ name: "Stock Check Co" }).returning({ id: customers.id });
    const [it] = await t.db.insert(items).values({ code: "SIM-STOCK-1", name: "Sim stock item", system: "general", groupName: "Sim" }).returning({ id: items.id });
    await t.db.insert(stockMovements).values({ itemId: it.id, qty: 3, type: "opening", date: today });
    const [older] = await t.db.insert(salesOrders).values({ number: "SIM-SO-OLD", customerId: c.id, orderDate: today }).returning({ id: salesOrders.id });
    await t.db.insert(stockAllocations).values({ itemId: it.id, qty: 2, orderId: older.id, customerId: c.id });
    const [o] = await t.db.insert(salesOrders).values({ number: "SIM-SO-NEW", customerId: c.id, orderDate: today }).returning({ id: salesOrders.id });
    const [line] = await t.db.insert(salesOrderLines).values({ orderId: o.id, sortOrder: 1, itemId: it.id, description: "Sim stock item", qty: 5, rate: 100 }).returning({ id: salesOrderLines.id });

    const f = (q: number) => { const x = new FormData(); x.set("orderId", String(o.id)); x.set("date", today); x.set(`qty_${line.id}`, String(q)); return x; };
    const refused = await redirectOf(recordDelivery(f(3)));
    expect(refused).toMatch(/err=/);
    expect(refused).toMatch(/only 1 Nos free in stock \(2 more is kept for older orders\)/);
    expect(await t.db.select().from(deliveries).where(eq(deliveries.orderId, o.id))).toHaveLength(0);

    expect(await redirectOf(recordDelivery(f(1)))).not.toMatch(/err=/);
    expect(await t.db.select().from(deliveries).where(eq(deliveries.orderId, o.id))).toHaveLength(1);
  });
});

describe("duplicate quotation", () => {
  it("does not copy the discount", async () => {
    const [q] = await t.db.select().from(quotations).limit(1);
    await t.db.update(quotations).set({ discountPct: 4, approvalStatus: "approved" }).where(eq(quotations.id, q.id));
    const f = new FormData();
    f.set("id", String(q.id));
    const url = await redirectOf(duplicateQuotation(f));
    const newId = Number(/\/quotations\/(\d+)\/edit/.exec(url)?.[1]);
    expect(newId).toBeGreaterThan(0);
    const [copy] = await t.db.select().from(quotations).where(eq(quotations.id, newId));
    expect(copy.discountPct).toBe(0);
    expect(copy.approvalStatus).toBe("not_required");
    expect(url).toMatch(/discount was not copied/);
  });
});
