/**
 * Reports > Sales by item group: invoiced lines grouped by the item's Group, items inside each group, a Not grouped
 * bucket, Tally-pulled bills counted only for item lines, filters (period, customer, salesperson) and the Excel export.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import {
  customers, deliveries, deliveryLines, items, salesInvoiceLines, salesInvoices, salesOrderLines, salesOrders, tallyLinks, users,
} from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { groupSales, salesByItemGroup, NOT_GROUPED } = await import("@/lib/sales-by-group");
const { GET } = await import("@/app/(app)/reports/export/route");

const D = "2031-05-10"; // a date no seeded invoice uses
let custA: number, custB: number, spId: number;

describe("groupSales (pure)", () => {
  const line = (o: Partial<Parameters<typeof groupSales>[0][number]>) => ({
    invoiceId: 1, itemId: 1, description: "x", qty: 1, amount: 100, unitCost: null, code: "C", name: "Item", size: null, make: null, uom: "Nos", groupName: "Valves", ...o,
  });
  it("groups by item group, sorts by value, puts lines without an item or group under Not grouped last", () => {
    const r = groupSales([
      line({ itemId: 1, amount: 100, qty: 2, unitCost: 30 }),
      line({ itemId: 2, amount: 500, groupName: "Pipes", invoiceId: 2 }),
      line({ itemId: 1, amount: 50, qty: 1, invoiceId: 3 }),
      line({ itemId: null, description: "Labour", amount: 900, groupName: null }),
      line({ itemId: 3, amount: 40, groupName: "  " }),
    ]);
    expect(r.groups.map((g) => g.group)).toEqual(["Pipes", "Valves", NOT_GROUPED]);
    const valves = r.groups[1];
    expect(valves).toMatchObject({ value: 150, qty: 3, invoices: 2, cost: 60, costedValue: 100, marginPct: 40 });
    expect(valves.items).toHaveLength(1);
    expect(r.groups[0].cost).toBeNull();
    expect(r.groups[0].marginPct).toBeNull();
    expect(r.groups[2].items.map((i) => i.name).sort()).toEqual(["Item", "Labour"]);
    expect(r.total.value).toBe(1590);
  });
});

describe("salesByItemGroup", () => {
  beforeAll(async () => {
    t = await freshSeededDb();
    const [a] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
    const [s] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "sales")).limit(1);
    session = { id: a.id, role: "admin", name: "Owner", email: "o@x" };
    spId = s.id;
    [{ id: custA }] = await t.db.insert(customers).values({ name: "Group Co A" }).returning({ id: customers.id });
    [{ id: custB }] = await t.db.insert(customers).values({ name: "Group Co B" }).returning({ id: customers.id });
    const [valve] = await t.db.insert(items).values({ code: "GRP-V1", name: "Butterfly valve", system: "general", groupName: "GRP Valves", size: "100NB", make: "Audco" }).returning({ id: items.id });
    const [pipe] = await t.db.insert(items).values({ code: "GRP-P1", name: "GI pipe", system: "general", groupName: "GRP Pipes", uom: "Mtr" }).returning({ id: items.id });
    // order-linked valve line, delivered at cost 600 a unit
    const [o] = await t.db.insert(salesOrders).values({ number: "GRP-SO-1", customerId: custA, orderDate: D }).returning({ id: salesOrders.id });
    const [ol] = await t.db.insert(salesOrderLines).values({ orderId: o.id, sortOrder: 1, itemId: valve.id, description: "Butterfly valve", qty: 2, rate: 1000 }).returning({ id: salesOrderLines.id });
    const [d] = await t.db.insert(deliveries).values({ number: "GRP-DC-1", orderId: o.id, date: D }).returning({ id: deliveries.id });
    await t.db.insert(deliveryLines).values({ deliveryId: d.id, orderLineId: ol.id, qty: 2, costRate: 600 });

    const inv = async (number: string, customerId: number, salespersonId: number | null, status = "issued") =>
      (await t.db.insert(salesInvoices).values({ number, customerId, invoiceDate: D, dueDate: D, status, salespersonId }).returning({ id: salesInvoices.id }))[0].id;
    const i1 = await inv("GRP-INV-1", custA, spId);
    await t.db.insert(salesInvoiceLines).values([
      { invoiceId: i1, orderLineId: ol.id, itemId: valve.id, description: "Butterfly valve", qty: 2, rate: 1000, amount: 2000 },
      { invoiceId: i1, itemId: null, description: "Erection", qty: 1, rate: 300, amount: 300 },
    ]);
    const i2 = await inv("GRP-INV-2", custB, null);
    await t.db.insert(salesInvoiceLines).values({ invoiceId: i2, itemId: pipe.id, description: "GI pipe", qty: 10, rate: 50, amount: 500 });
    const cancelled = await inv("GRP-INV-X", custB, null, "cancelled");
    await t.db.insert(salesInvoiceLines).values({ invoiceId: cancelled, itemId: pipe.id, description: "GI pipe", qty: 99, rate: 50, amount: 4950 });
    // pulled from Tally: its free-text line is left out, its item line counts
    const tally = await inv("GRP-TALLY-1", custB, null);
    await t.db.insert(salesInvoiceLines).values([
      { invoiceId: tally, itemId: null, description: "Opening balance", qty: 1, rate: 7000, amount: 7000 },
      { invoiceId: tally, itemId: pipe.id, description: "GI pipe", qty: 4, rate: 50, amount: 200 },
    ]);
    await t.db.insert(tallyLinks).values({ entityType: "sales_invoice", entityId: tally, tallyName: "Group Co B", hash: "pulled:1" });
  }, 120_000);
  afterAll(async () => { await t?.close(); });

  it("groups invoiced lines, with cost from delivery and a Not grouped bucket", async () => {
    const r = await salesByItemGroup(t.db, { from: D, to: D });
    expect(r.groups.map((g) => [g.group, g.value])).toEqual([["GRP Valves", 2000], ["GRP Pipes", 700], [NOT_GROUPED, 300]]);
    const valves = r.groups[0];
    expect(valves).toMatchObject({ qty: 2, invoices: 1, cost: 1200, marginPct: 40 });
    expect(valves.items[0]).toMatchObject({ code: "GRP-V1", name: "Butterfly valve", size: "100NB", make: "Audco", unit: "Nos" });
    const pipes = r.groups[1];
    expect(pipes).toMatchObject({ qty: 14, invoices: 2, cost: null, marginPct: null });
    expect(pipes.items[0].unit).toBe("Mtr");
    expect(r.groups[2].items.map((i) => i.name)).toEqual(["Erection"]);
    expect(r.total.value).toBe(3000);
  });

  it("filters by customer and salesperson", async () => {
    expect((await salesByItemGroup(t.db, { from: D, to: D, customerId: custB })).groups.map((g) => g.group)).toEqual(["GRP Pipes"]);
    expect((await salesByItemGroup(t.db, { from: D, to: D, salesperson: spId })).total.value).toBe(2300);
    expect((await salesByItemGroup(t.db, { from: D, to: D, salesperson: "none" })).total.value).toBe(700);
    expect((await salesByItemGroup(t.db, { from: "2031-05-11", to: "2031-05-31" })).groups).toEqual([]);
  });

  it("exports the groups and their items to Excel", async () => {
    const res = await GET(new Request(`http://x/reports/export?tab=groups&from=${D}&to=${D}`));
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["By item group", "Items"]);
    const g = wb.getWorksheet("By item group")!;
    const vals = (ws: ExcelJS.Worksheet) => { const out: unknown[][] = []; ws.eachRow((r) => out.push((r.values as unknown[]).slice(1))); return out; };
    const gRows = vals(g);
    expect(gRows.find((r) => r[0] === "GRP Valves")?.slice(0, 7)).toEqual(["GRP Valves", 1, 2, 1, 2000, 1200, 40]);
    expect(gRows.at(-1)?.[0]).toBe("Total");
    const iRows = vals(wb.getWorksheet("Items")!);
    expect(iRows.find((r) => r[1] === "GRP-V1")?.slice(0, 6)).toEqual(["GRP Valves", "GRP-V1", "Butterfly valve", "100NB", "Audco", "Nos"]);
  });
});
