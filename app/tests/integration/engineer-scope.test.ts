/**
 * v10 (client, 26 Dec 2026): the site engineer's "PO lines to deliver" and order lists show only the orders won from
 * technical BOQs he created (or their revisions); AMC, item, stock and buying alerts never reach him.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { alerts, auditLog, customers, quotations, salesOrderLines, salesOrders, users } from "@/db/schema";
import { pendingDeliveryCounts, pendingDeliveryLines as dashLines } from "@/lib/agents/queries";
import { alertScope } from "@/lib/agents/scope";
import { pendingDeliveryLines } from "@/lib/orders";
import { engineerOrderScope, orderScope } from "@/lib/record-scope";
import { todayIST } from "@/lib/format";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let engineerId: number;
let salesId: number;
let mineOrder: number, otherOrder: number, directOrder: number;
const today = todayIST();

beforeAll(async () => {
  t = await freshSeededDb();
  [{ id: engineerId }] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "engineer")).limit(1);
  [{ id: salesId }] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "sales")).limit(1);
  const [{ id: customerId }] = await t.db.select({ id: customers.id }).from(customers).limit(1);
  const q = (number: string, revision = 0) => ({ company: "lbe", number, revision, customerId, quoteDate: today, status: "won", preparedBy: salesId });
  // the engineer's BOQ (built from a survey: prepared_by is the salesperson, the audit row names the engineer), its revision
  // won by Sales, and a quotation Sales made on its own
  const [boq, rev, salesQuote] = await t.db.insert(quotations)
    .values([q("ENG/TEST/1"), q("ENG/TEST/1-R1", 1), q("ENG/TEST/2")]).returning({ id: quotations.id });
  await t.db.insert(auditLog).values([
    { userId: engineerId, action: "create", entityType: "quotation", entityId: boq.id, details: { fromSurvey: "SV/TEST" } },
    { userId: salesId, action: "create", entityType: "quotation", entityId: rev.id, details: { revisionOf: boq.id } },
    { userId: salesId, action: "create", entityType: "quotation", entityId: salesQuote.id },
  ]);
  const o = (number: string, quotationId: number | null) => ({ company: "lbe", number, customerId, quotationId, status: "open", orderDate: today, expectedDelivery: "2020-01-01" });
  [{ id: mineOrder }, { id: otherOrder }, { id: directOrder }] = await t.db.insert(salesOrders)
    .values([o("ENG/SO/1", rev.id), o("ENG/SO/2", salesQuote.id), o("ENG/SO/3", null)]).returning({ id: salesOrders.id });
  await t.db.insert(salesOrderLines).values([
    { orderId: mineOrder, sortOrder: 1, description: "Hydrant valve", qty: 4 },
    { orderId: mineOrder, sortOrder: 2, description: "Hose reel drum", qty: 2 },
    { orderId: otherOrder, sortOrder: 1, description: "Extinguisher 6 kg", qty: 10 },
    { orderId: directOrder, sortOrder: 1, description: "Sprinkler head", qty: 50 },
  ]);
});
afterAll(async () => { await t?.close(); });

describe("engineer order scope", () => {
  it("only other roles keep every order", () => {
    expect(orderScope({ id: salesId, role: "sales" })).toBeUndefined();
    expect(orderScope({ id: 1, role: "admin" })).toBeUndefined();
    expect(orderScope({ id: 1, role: "store" })).toBeUndefined();
    expect(orderScope({ id: engineerId, role: "engineer" })).toBeDefined();
  });

  it("lists only orders from the BOQ he created, its revisions included", async () => {
    const rows = await t.db.select({ id: salesOrders.id }).from(salesOrders).where(engineerOrderScope(engineerId));
    expect(rows.map((r) => r.id)).toEqual([mineOrder]);
  });

  it("the Home tile counts only his PO lines, and 0 for an engineer with no BOQs", async () => {
    const mine = await pendingDeliveryCounts(t.db, today, "lbe", orderScope({ id: engineerId, role: "engineer" }));
    expect(mine).toEqual({ total: 2, overdue: 2, orders: 1 });
    const none = await pendingDeliveryCounts(t.db, today, "lbe", engineerOrderScope(987654));
    expect(none).toEqual({ total: 0, overdue: 0, orders: 0 });
    const all = await pendingDeliveryCounts(t.db, today, "lbe");
    expect(all.orders).toBeGreaterThan(1);
    const dash = await dashLines(t.db, 50, "lbe", engineerOrderScope(engineerId));
    expect(new Set(dash.map((l) => l.orderId))).toEqual(new Set([mineOrder]));
  });

  it("the orders page pending lines follow the same scope", async () => {
    const lines = await pendingDeliveryLines(t.db, { today, scope: engineerOrderScope(engineerId) });
    expect(lines.map((l) => l.description).sort()).toEqual(["Hose reel drum", "Hydrant valve"]);
    const all = await pendingDeliveryLines(t.db, { today });
    expect(all.some((l) => l.orderId === otherOrder) && all.some((l) => l.orderId === directOrder)).toBe(true);
  });
});

describe("engineer alerts", () => {
  it("drops AMC, item, stock and buying alerts, keeps his projects and service calls", async () => {
    const base = { agent: "test_agent", severity: "warning", status: "open", assignedRole: "engineer" as const };
    const ids = (await t.db.insert(alerts).values([
      { ...base, title: "AMC visit due", link: "/amc/1/visits/2", entityType: "amc_contract", dedupeKey: "eng:t:1" },
      { ...base, title: "Item price old", link: "/items/5", dedupeKey: "eng:t:2" },
      { ...base, title: "Low stock", link: "/stock?low=1", dedupeKey: "eng:t:3" },
      { ...base, title: "Project not started", link: "/projects/3", entityType: "project", dedupeKey: "eng:t:4" },
      { ...base, title: "Service call late", link: "/service-calls/9", entityType: "service_call", dedupeKey: "eng:t:5" },
      { ...base, title: "No link", link: null, dedupeKey: "eng:t:6" },
    ]).returning({ id: alerts.id })).map((r) => r.id);
    const seen = async (role: "engineer" | "sales") => (await t.db.select({ title: alerts.title }).from(alerts)
      .where(and(inArray(alerts.id, ids), alertScope({ id: engineerId, role })))).map((r) => r.title).sort();
    expect(await seen("engineer")).toEqual(["No link", "Project not started", "Service call late"]);
    // admin is unscoped; another role's view is unchanged by the engineer rule (these are assigned to engineers)
    expect(alertScope({ id: 1, role: "admin" })).toBeUndefined();
    expect(await seen("sales")).toEqual([]);
  });
});
