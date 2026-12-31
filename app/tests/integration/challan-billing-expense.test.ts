/**
 * v8 (meeting 17 Dec 2026):
 *  - delivery challan before invoice: goods are invoiced once the order is fully delivered; earlier needs the owner
 *    (admin after a confirmation, others with an approval that covers one invoice); service-only orders never wait
 *  - invoice edits need the owner: a request with before and after, applied on approval; blocked once paid
 *  - expense vouchers go on the cost of a project, supply order, AMC contract or service call, or overhead;
 *    an order inside a project books to the project; order P&L counts approved vouchers only
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  alerts, amcContracts, customers, expenseAllocations, expenses, items, projects, salesInvoices, salesOrderLines, salesOrders, serviceCalls, users,
} from "@/db/schema";
import { todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
let admin: SessionUser;
let sales: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));

const billing = await import("@/app/(app)/billing/actions");
const exp = await import("@/app/(app)/expenses/actions");
const { readyToInvoiceOrderIds } = await import("@/lib/invoice-readiness-server");
const { orderPnl } = await import("@/lib/reports");
const { targetExpenses, amcCallExpenses, expensesByTarget } = await import("@/lib/expense-targets-server");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | number>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };
const today = todayIST();
let customerId: number, itemId: number;

async function makeOrder(opts: { goods?: number; erection?: boolean; projectId?: number } = {}) {
  const [o] = await t.db.insert(salesOrders).values({ number: `SO-T-${Math.random().toString(36).slice(2, 8)}`, customerId, orderDate: today, status: "open", projectId: opts.projectId ?? null })
    .returning({ id: salesOrders.id });
  const lines: (typeof salesOrderLines.$inferInsert)[] = [];
  if (opts.goods) lines.push({ orderId: o.id, sortOrder: 1, itemId, description: "ABC extinguisher 6 kg", qty: opts.goods, rate: 1000 });
  if (opts.erection) lines.push({ orderId: o.id, sortOrder: 2, itemId: null, description: "Erection and commissioning", qty: 1, rate: 2000 });
  const ids = await t.db.insert(salesOrderLines).values(lines).returning({ id: salesOrderLines.id, itemId: salesOrderLines.itemId });
  return { id: o.id, goodsLine: ids.find((l) => l.itemId)?.id, serviceLine: ids.find((l) => !l.itemId)?.id };
}
async function deliver(lineId: number, delivered: number, qty: number) {
  await t.db.update(salesOrderLines).set({ deliveredQty: delivered, deliveryStatus: delivered >= qty ? "delivered" : "partial" }).where(eq(salesOrderLines.id, lineId));
}
function invoiceForm(orderId: number, lines: { orderLineId: number | null; itemId: number | null; description: string; qty: number; rate: number }[], extra: Record<string, string> = {}) {
  const f = fd({ customerId, orderId, invoiceDate: today, ...extra });
  f.set("lines", JSON.stringify(lines.map((l) => ({ ...l, gstRate: 18 }))));
  return f;
}

beforeAll(async () => {
  t = await freshSeededDb();
  const [a] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  const [s] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "sales")).limit(1);
  admin = { id: a.id, role: "admin", name: "Owner", email: "owner@x" };
  sales = { id: s.id, role: "sales", name: "Sales person", email: "sales@x" };
  const [c] = await t.db.insert(customers).values({ name: "Challan Test Co", paymentTermsDays: 30 }).returning({ id: customers.id });
  customerId = c.id;
  const [it] = await t.db.insert(items).values({ code: "T-EXT-6", name: "ABC extinguisher 6 kg", system: "extinguisher_new", groupName: "Extinguisher", lastPurchaseRate: 600 }).returning({ id: items.id });
  itemId = it.id;
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("delivery challan before invoice", () => {
  let order: Awaited<ReturnType<typeof makeOrder>>;
  const goods = (q: number) => ({ orderLineId: order.goodsLine!, itemId, description: "ABC extinguisher 6 kg", qty: q, rate: 1000 });

  beforeAll(async () => {
    order = await makeOrder({ goods: 10, erection: true });
    await deliver(order.goodsLine!, 7, 10);
  });

  it("stops anyone but the owner invoicing a part-delivered order, and says why", async () => {
    session = sales;
    const url = await redirectOf(billing.createInvoice(invoiceForm(order.id, [goods(7)])));
    expect(url).toContain("err=7 of 10 delivered. Invoice after the remaining 3 are delivered");
    expect(await readyToInvoiceOrderIds(t.db, { orderIds: [order.id] })).toEqual([]);
  });

  it("the owner is asked to confirm, then can invoice early", async () => {
    session = admin;
    expect(await redirectOf(billing.createInvoice(invoiceForm(order.id, [goods(1)])))).toMatch(/err=.*Confirm that you want to invoice early/);
    const ok = await redirectOf(billing.createInvoice(invoiceForm(order.id, [goods(1)], { earlyConfirmed: "1" })));
    expect(ok).toMatch(/\/billing\/invoices\/\d+\?ok=/);
  });

  it("staff ask the owner; one approval allows one early invoice", async () => {
    session = sales;
    expect(await redirectOf(billing.requestEarlyInvoice(fd({ orderId: order.id, reason: "Customer wants the bill for the 7 delivered" })))).toContain("ok=");
    const [a] = await t.db.select().from(alerts).where(and(eq(alerts.dedupeKey, `approve:invoice-early:${order.id}`), eq(alerts.status, "open")));
    expect(a?.assignedRole).toBe("admin");
    // not allowed to decide their own request
    expect(await redirectOf(billing.approveEarlyInvoice(fd({ orderId: order.id })))).toContain("err=Only the owner");

    session = admin;
    expect(await redirectOf(billing.approveEarlyInvoice(fd({ orderId: order.id })))).toContain("ok=Early invoice approved");

    session = sales;
    expect(await redirectOf(billing.createInvoice(invoiceForm(order.id, [goods(6)])))).toMatch(/\/billing\/invoices\/\d+\?ok=/);
    const [o] = await t.db.select().from(salesOrders).where(eq(salesOrders.id, order.id));
    expect(o.earlyInvoiceApprovedAt).toBeNull();
    // the approval is used up
    expect(await redirectOf(billing.createInvoice(invoiceForm(order.id, [goods(0.5)])))).toContain("err=7 of 10 delivered");
  });

  it("once the rest is delivered it is ready to invoice, with the erection line billed alongside", async () => {
    await deliver(order.goodsLine!, 10, 10);
    expect(await readyToInvoiceOrderIds(t.db, { orderIds: [order.id] })).toEqual([order.id]);
    session = sales;
    const url = await redirectOf(billing.createInvoice(invoiceForm(order.id, [goods(3), { orderLineId: order.serviceLine!, itemId: null, description: "Erection and commissioning", qty: 1, rate: 2000 }])));
    expect(url).toMatch(/\/billing\/invoices\/\d+\?ok=/);
    expect(await readyToInvoiceOrderIds(t.db, { orderIds: [order.id] })).toEqual([]);
  });

  it("a service-only order never waits for a challan", async () => {
    const svc = await makeOrder({ erection: true });
    expect(await readyToInvoiceOrderIds(t.db, { orderIds: [svc.id] })).toEqual([svc.id]);
    session = sales;
    const url = await redirectOf(billing.createInvoice(invoiceForm(svc.id, [{ orderLineId: svc.serviceLine!, itemId: null, description: "Erection and commissioning", qty: 1, rate: 2000 }])));
    expect(url).toMatch(/\/billing\/invoices\/\d+\?ok=/);
  });
});

describe("invoice edits need the owner", () => {
  let invoiceId: number;
  const editForm = (rate: number, reason = "Rate was entered wrong") => {
    const f = fd({ invoiceId, invoiceDate: today, dueDate: today, reason });
    f.set("lines", JSON.stringify([{ orderLineId: null, itemId: null, description: "Refilling", qty: 2, rate, gstRate: 18 }]));
    return f;
  };

  beforeAll(async () => {
    session = sales;
    // same customer and amount as an order invoice above: a separate bill on purpose (repeat-invoice guard, 31 Dec)
    const f = fd({ customerId, invoiceDate: today, dueDate: today, confirmDuplicate: "1" });
    f.set("lines", JSON.stringify([{ orderLineId: null, itemId: null, description: "Refilling", qty: 2, rate: 500, gstRate: 18 }]));
    invoiceId = Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(await redirectOf(billing.createInvoice(f)))?.[1]);
  });

  it("a staff edit waits for the owner and changes nothing yet", async () => {
    session = sales;
    expect(await redirectOf(billing.saveInvoiceEdit(editForm(450)))).toContain("ok=Change sent to the owner");
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
    expect(Number(inv.total)).toBe(1180);
    expect(await redirectOf(billing.saveInvoiceEdit(editForm(400)))).toContain("already waiting");
  });

  it("the owner approves: lines and totals are updated", async () => {
    session = admin;
    expect(await redirectOf(billing.approveInvoiceEdit(fd({ invoiceId })))).toContain("ok=Change approved");
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
    expect([Number(inv.subtotal), Number(inv.taxAmount), Number(inv.total)]).toEqual([900, 162, 1062]);
  });

  it("the owner edits directly; nobody can edit once a payment is recorded", async () => {
    session = admin;
    expect(await redirectOf(billing.saveInvoiceEdit(editForm(480, "")))).toContain("ok=Invoice");
    await redirectOf(billing.recordPayment(fd({ invoiceId, amount: 100, date: today, mode: "cash" })));
    expect(await redirectOf(billing.saveInvoiceEdit(editForm(470)))).toContain("err=A payment or advance is applied");
  });
});

describe("expense vouchers on the cost", () => {
  it("books shares to a supply order, AMC, service call and overhead, and moves a project order to its project", async () => {
    session = sales;
    const supply = await makeOrder({ goods: 2 });
    const [pr] = await t.db.select({ id: projects.id }).from(projects).where(eq(projects.status, "active")).limit(1);
    const inProject = await makeOrder({ goods: 1, projectId: pr.id });
    const [k] = await t.db.insert(amcContracts).values({ number: "AMC-T-1", customerId, startDate: today, endDate: today, value: 10000 }).returning({ id: amcContracts.id });
    const [sc] = await t.db.insert(serviceCalls).values({ number: "SC-T-1", customerId, contractId: k.id, description: "Panel fault" }).returning({ id: serviceCalls.id });

    const f = fd({ date: today, category: "travel", amount: 1000 });
    f.set("allocations", JSON.stringify([
      { target: `o:${supply.id}`, amount: 400 }, { target: `a:${k.id}`, amount: 200 }, { target: `s:${sc.id}`, amount: 100 },
      { target: `o:${inProject.id}`, amount: 150 }, { target: "overhead", amount: 150 },
    ]));
    const url = await redirectOf(exp.saveExpense(f));
    expect(url).toMatch(/\/expenses\/\d+\?ok=/);
    const expenseId = Number(/\/expenses\/(\d+)/.exec(url)?.[1]);
    const rows = await t.db.select().from(expenseAllocations).where(eq(expenseAllocations.expenseId, expenseId));
    expect(rows).toHaveLength(5);
    expect(rows.find((r) => r.orderId === inProject.id)).toBeUndefined();
    expect(rows.find((r) => r.projectId === pr.id)?.amount).toBe(150);
    expect(rows.filter((r) => !r.projectId && !r.orderId && !r.amcContractId && !r.serviceCallId)).toHaveLength(1);

    // pending: shown, not counted
    let pnl = await orderPnl(t.db, { orderId: supply.id });
    expect([pnl?.expenses, pnl?.pendingExpenses]).toEqual([0, 400]);

    await t.db.update(expenses).set({ status: "approved" }).where(eq(expenses.id, expenseId));
    pnl = await orderPnl(t.db, { orderId: supply.id });
    expect(pnl?.expenses).toBe(400);
    expect(pnl?.netProfit).toBe(pnl!.grossProfit - 400);
    expect((await targetExpenses(t.db, "amc", [k.id])).get(k.id)).toEqual({ approved: 200, pending: 0 });
    expect(await amcCallExpenses(t.db, k.id)).toEqual({ approved: 100, pending: 0 });

    const report = await expensesByTarget(t.db, { from: today, to: today, category: "travel" });
    const kinds = new Map(report.map((r) => [`${r.kind}:${r.targetId ?? 0}`, r.approved]));
    expect(kinds.get(`order:${supply.id}`)).toBe(400);
    expect(kinds.get(`project:${pr.id}`)).toBeGreaterThanOrEqual(150);
  });

  it("rejects shares that do not add up, or the same target twice", async () => {
    session = sales;
    const f = fd({ date: today, category: "travel", amount: 500 });
    f.set("allocations", JSON.stringify([{ target: "overhead", amount: 100 }]));
    expect(await redirectOf(exp.saveExpense(f))).toContain("err=The shares add up to");
    f.set("allocations", JSON.stringify([{ target: "overhead", amount: 250 }, { target: "overhead", amount: 250 }]));
    expect(await redirectOf(exp.saveExpense(f))).toContain("err=The same cost target is selected twice");
    f.set("allocations", JSON.stringify([{ target: "x:1", amount: 500 }]));
    expect(await redirectOf(exp.saveExpense(f))).toContain("err=Pick what each share is for");
  });
});
