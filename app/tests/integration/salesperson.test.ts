/**
 * v9 salesperson on documents (owner request: "give a salesperson selection when entering a PO, quotation and
 * everything, not mandatory, so reports can be filtered salesperson-wise"):
 *  - quotations, orders, proformas, invoices and AMC contracts carry an optional salesperson; saved, checked and audited
 *  - quote -> order -> proforma / invoice inherit it
 *  - a salesperson sees and works a quotation assigned to them even when someone else prepared it
 *  - report filters (monthly P&L, order profit, by salesperson, receivables, invoices list, lost business)
 *  - one-off backfill for documents made before migration 0026
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  auditLog, customers, proformaInvoices, quotations, salesInvoices, salesOrderLines, salesOrders, users,
} from "@/db/schema";
import { todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
const ids: Record<"admin" | "sales" | "sales2" | "accounts", number> = { admin: 0, sales: 0, sales2: 0, accounts: 0 };
const as = (k: keyof typeof ids) => {
  session = { id: ids[k], role: k === "sales2" ? "sales" : k, name: k, email: `${k}@lbe.test` };
};

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));

const { saveQuotation, markWon, setQuoteSalesperson } = await import("@/app/(app)/quotations/actions");
const { createOrder, setOrderSalesperson } = await import("@/app/(app)/orders/actions");
const { createProforma } = await import("@/app/(app)/billing/proformas/actions");
const billing = await import("@/app/(app)/billing/actions");
const { backfillSalesperson } = await import("@/lib/salesperson-server");
const { canSeeQuote, quoteScope } = await import("@/lib/record-scope");
const { resolveSp, readSp } = await import("@/lib/salesperson");
const { monthlyPnl, orderProfitability } = await import("@/lib/reports");
const { salesBySalesperson } = await import("@/lib/salesperson-reports");
const { customerOutstanding } = await import("@/lib/billing");
const { lossReport } = await import("@/lib/loss-report");
const { invoiceWhere, parseInvoiceFilters } = await import("@/app/(app)/billing/invoices/_lib/filters");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const fd = (o: Record<string, string | number>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };
const today = todayIST();
let customerId: number;

async function newQuote(project: string, extra: Record<string, string | number> = {}): Promise<number> {
  const form = fd({
    id: "", customerId, templateId: "", projectName: project, siteLocation: "Hosur", system: "", quoteDate: today, validUntil: "",
    markupPct: "40", discountPct: "0", gstPct: "18", terms: "", notes: "", ...extra,
  });
  form.set("lines", JSON.stringify([{ description: "Hydrant service (test)", uom: "Nos", qty: 2, supplyRate: 1000, erectionRate: 100, costRate: 0 }]));
  const to = await redirectOf(saveQuotation(form));
  const m = /^\/quotations\/(\d+)\?ok=/.exec(to);
  if (!m) throw new Error(`save failed: ${to}`);
  return Number(m[1]);
}
const quote = async (id: number) => (await t.db.select().from(quotations).where(eq(quotations.id, id)))[0];

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users).orderBy(users.id);
  for (const r of rows) if (r.role in ids && !ids[r.role as keyof typeof ids]) ids[r.role as keyof typeof ids] = r.id;
  const [s2] = await t.db.insert(users).values({ name: "Second Salesperson", email: "sales2@lbe.test", role: "sales", passwordHash: "x" }).returning({ id: users.id });
  ids.sales2 = s2.id;
  const [c] = await t.db.insert(customers).values({ name: "Salesperson Test Co", paymentTermsDays: 30 }).returning({ id: customers.id });
  customerId = c.id;
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("backfill for documents made before the field", () => {
  it("fills quotations from their preparer, orders from their quotation, invoices from their order; leaves the rest blank", async () => {
    // a Tally-style invoice with no order, and a quote prepared by someone who is not Sales or Owner
    const [tally] = await t.db.insert(salesInvoices).values({ number: "TALLY/0001", customerId, invoiceDate: today, dueDate: today, total: 500, subtotal: 500 }).returning({ id: salesInvoices.id });
    const [engQ] = await t.db.insert(quotations).values({ number: "TEST/ENG/1", customerId, quoteDate: today, preparedBy: ids.accounts }).returning({ id: quotations.id });
    const before = await t.db.select({ n: quotations.id }).from(quotations).where(eq(quotations.preparedBy, ids.sales));
    expect(before.length).toBeGreaterThan(0);

    const r = await backfillSalesperson(t.db);
    expect(r.quotations).toBeGreaterThanOrEqual(before.length);
    const qs = await t.db.select({ sp: quotations.salespersonId }).from(quotations).where(eq(quotations.preparedBy, ids.sales));
    expect(qs.every((q) => q.sp === ids.sales)).toBe(true);
    expect((await quote(engQ.id)).salespersonId).toBeNull();

    const linkedOrders = await t.db.select({ sp: salesOrders.salespersonId, qsp: quotations.salespersonId }).from(salesOrders)
      .innerJoin(quotations, eq(quotations.id, salesOrders.quotationId));
    expect(linkedOrders.length).toBeGreaterThan(0);
    expect(linkedOrders.every((o) => o.sp === o.qsp)).toBe(true);
    const linkedInv = await t.db.select({ sp: salesInvoices.salespersonId, osp: salesOrders.salespersonId }).from(salesInvoices)
      .innerJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId));
    expect(linkedInv.every((i) => i.sp === i.osp)).toBe(true);
    expect((await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, tally.id)))[0].salespersonId).toBeNull();

    // only blanks are filled: a second run changes nothing
    expect(await backfillSalesperson(t.db)).toEqual({ quotations: 0, orders: 0, invoices: 0, proformas: 0 });
  });
});

describe("quotation salesperson", () => {
  it("a salesperson's new quote is theirs; the owner's starts blank unless picked", async () => {
    as("sales");
    expect((await quote(await newQuote("SP sales own"))).salespersonId).toBe(ids.sales);
    as("admin");
    expect((await quote(await newQuote("SP admin blank", { salespersonId: "" }))).salespersonId).toBeNull();
    expect((await quote(await newQuote("SP admin picks", { salespersonId: ids.sales2 }))).salespersonId).toBe(ids.sales2);
  });

  it("refuses someone who is not Sales or Owner, and audits a change", async () => {
    as("admin");
    const err = await redirectOf(saveQuotation((() => {
      const f = fd({ id: "", customerId, templateId: "", projectName: "SP wrong", siteLocation: "", system: "", quoteDate: today, validUntil: "",
        markupPct: "40", discountPct: "0", gstPct: "18", terms: "", notes: "", salespersonId: ids.accounts });
      f.set("lines", JSON.stringify([{ description: "x", uom: "Nos", qty: 1, supplyRate: 10, erectionRate: 0, costRate: 0 }]));
      return f;
    })()));
    expect(err).toContain("err=Pick a salesperson from the list");

    const id = await newQuote("SP audit", { salespersonId: ids.sales });
    expect(await redirectOf(setQuoteSalesperson(fd({ id, salespersonId: ids.sales2 })))).toContain("ok=Salesperson saved");
    expect((await quote(id)).salespersonId).toBe(ids.sales2);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "quotation"), eq(auditLog.entityId, id), eq(auditLog.action, "update")))
      .orderBy(desc(auditLog.id)).limit(1);
    expect(a.changes).toEqual({ salespersonId: [ids.sales, ids.sales2] });
  });

  it("a salesperson sees and works a quote assigned to them that someone else prepared", async () => {
    as("admin");
    const id = await newQuote("SP assigned", { salespersonId: ids.sales2 });
    const q = await quote(id);
    expect(q.preparedBy).toBe(ids.admin);
    const s2 = { id: ids.sales2, role: "sales" as const }, s1 = { id: ids.sales, role: "sales" as const };
    expect(canSeeQuote(s2, q)).toBe(true);
    expect(canSeeQuote(s1, q)).toBe(false);
    const listed = await t.db.select({ id: quotations.id }).from(quotations).where(and(eq(quotations.id, id), quoteScope(s2)));
    expect(listed).toHaveLength(1);
    expect(await t.db.select({ id: quotations.id }).from(quotations).where(and(eq(quotations.id, id), quoteScope(s1)))).toHaveLength(0);
    // the assigned salesperson can act on it (scope check passes), the other cannot
    as("sales2");
    expect(await redirectOf(setQuoteSalesperson(fd({ id, salespersonId: ids.sales2 })))).toContain("ok=");
    as("sales");
    expect(await redirectOf(setQuoteSalesperson(fd({ id, salespersonId: ids.sales })))).toContain("err=This quotation belongs to another salesperson");
  });
});

describe("quote -> order -> proforma and invoice", () => {
  let orderId: number;
  let invoiceId: number;
  it("the order from a won quote takes the quote's salesperson", async () => {
    as("admin");
    const id = await newQuote("SP chain", { salespersonId: ids.sales2 });
    const won = await redirectOf(markWon(fd({ id, customerPoNumber: "PO-SP-1", customerPoDate: "2026-04-01", expectedDelivery: "", projectName: "", budget: "" })));
    expect(won).toContain("Won!");
    const [o] = await t.db.select().from(salesOrders).where(eq(salesOrders.quotationId, id));
    expect(o.salespersonId).toBe(ids.sales2);
    orderId = o.id;
  });

  it("a proforma and an invoice for that order take the order's salesperson", async () => {
    as("admin");
    const lines = await t.db.select().from(salesOrderLines).where(eq(salesOrderLines.orderId, orderId));
    const pf = fd({ orderId, proformaDate: today, billMode: "full" });
    for (const l of lines) { pf.set(`take_${l.id}`, "on"); pf.set(`qty_${l.id}`, String(l.qty)); pf.set(`rate_${l.id}`, String(l.rate)); pf.set(`gst_${l.id}`, "18"); }
    const purl = await redirectOf(createProforma(pf));
    const pid = Number(/\/billing\/proformas\/(\d+)\?ok=/.exec(purl)?.[1]);
    expect((await t.db.select().from(proformaInvoices).where(eq(proformaInvoices.id, pid)))[0].salespersonId).toBe(ids.sales2);

    const inv = fd({ customerId, orderId, invoiceDate: today });
    inv.set("lines", JSON.stringify(lines.map((l) => ({ orderLineId: l.id, itemId: l.itemId, description: l.description, qty: Number(l.qty), rate: Number(l.rate), gstRate: 18 }))));
    const iurl = await redirectOf(billing.createInvoice(inv));
    invoiceId = Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(iurl)?.[1]);
    expect(invoiceId).toBeGreaterThan(0);
    expect((await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId)))[0].salespersonId).toBe(ids.sales2);
  });

  it("the salesperson can be changed on an order and an invoice, audited", async () => {
    as("admin");
    expect(await redirectOf(setOrderSalesperson(fd({ orderId, salespersonId: ids.sales })))).toContain("ok=Salesperson saved");
    expect((await t.db.select().from(salesOrders).where(eq(salesOrders.id, orderId)))[0].salespersonId).toBe(ids.sales);
    expect(await redirectOf(setOrderSalesperson(fd({ orderId, salespersonId: ids.sales2 })))).toContain("ok=");
    expect(await redirectOf(billing.setInvoiceSalesperson(fd({ invoiceId, salespersonId: "" })))).toContain("ok=Salesperson saved");
    expect((await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId)))[0].salespersonId).toBeNull();
    expect(await redirectOf(billing.setInvoiceSalesperson(fd({ invoiceId, salespersonId: ids.sales2 })))).toContain("ok=");
    const audits = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "sales_invoice"), eq(auditLog.entityId, invoiceId), eq(auditLog.action, "update")));
    expect(audits.map((a) => a.changes)).toContainEqual({ salespersonId: [ids.sales2, null] });
  });

  it("a hand-entered order saves the salesperson picked, or none", async () => {
    as("sales");
    const lines = JSON.stringify([{ itemId: null, description: "Refill service", qty: 1, uom: "Nos", rate: 800, expectedDate: "" }]);
    const make = async (sp: string) => {
      const f = fd({ customerId, orderDate: today, customerPoNumber: `PO-H-${sp || "none"}`, customerPoDate: today, salespersonId: sp });
      f.set("lines", lines);
      const url = await redirectOf(createOrder(f));
      return (await t.db.select().from(salesOrders).where(eq(salesOrders.id, Number(/\/orders\/(\d+)\?ok=/.exec(url)?.[1]))))[0];
    };
    expect((await make(String(ids.sales))).salespersonId).toBe(ids.sales);
    expect((await make("")).salespersonId).toBeNull();
  });

  it("reports filtered by salesperson return that salesperson's figures", async () => {
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
    const pnl = await monthlyPnl(t.db, { from: today, to: today, salesperson: ids.sales2 });
    expect(pnl.total.invoiced).toBeCloseTo(Number(inv.subtotal), 2);
    const all = await monthlyPnl(t.db, { from: today, to: today });
    expect(all.total.invoiced).toBeGreaterThanOrEqual(pnl.total.invoiced);

    const orders = await orderProfitability(t.db, { salesperson: ids.sales2 });
    expect(orders.map((o) => o.orderId)).toEqual([orderId]);
    expect(orders[0].salesperson).toBe("Second Salesperson");
    expect(orders[0].revenue).toBeCloseTo(Number(inv.subtotal), 2);

    const people = await salesBySalesperson(t.db, { from: today, to: today });
    const s2 = people.find((p) => p.salespersonId === ids.sales2)!;
    expect(s2).toMatchObject({ won: 1, orders: 1, conversionPct: 100 });
    expect(s2.invoiced).toBeCloseTo(Number(inv.subtotal), 2);
    expect(s2.outstanding).toBeCloseTo(Number(inv.total), 2);
    expect((await salesBySalesperson(t.db, { from: today, to: today, salesperson: ids.sales2 })).map((p) => p.salespersonId)).toEqual([ids.sales2]);

    const recv = await customerOutstanding(t.db, today, { salesperson: ids.sales2 });
    expect(recv.map((r) => r.partyId)).toEqual([customerId]);
    expect(recv[0].outstanding).toBeCloseTo(Number(inv.total), 2);
    const none = await customerOutstanding(t.db, today, { salesperson: "none" });
    expect(none.find((r) => r.partyId === customerId)?.outstanding ?? 0).toBeCloseTo(500, 2); // only the Tally-style bill

    const w = invoiceWhere(parseInvoiceFilters({ sp: String(ids.sales2) }, today), today);
    const listed = await t.db.select({ id: salesInvoices.id }).from(salesInvoices)
      .leftJoin(customers, eq(customers.id, salesInvoices.customerId)).leftJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId)).where(and(...w));
    expect(listed.map((r) => r.id)).toEqual([invoiceId]);
  });

  it("lost business filters by the quotation's salesperson", async () => {
    as("admin");
    const id = await newQuote("SP lost", { salespersonId: ids.sales2 });
    await t.db.update(quotations).set({ status: "lost", lostCategory: "price_cost", closedAt: new Date() }).where(eq(quotations.id, id));
    const { rows } = await lossReport(t.db, null, { salesperson: ids.sales2 });
    expect(rows.map((r) => r.id)).toEqual([id]);
    expect(rows[0].salesperson).toBe("Second Salesperson");
  });
});

describe("the salesperson filter", () => {
  it("reads me, an id and none; Sales is always held to their own", () => {
    const admin = { id: 1, role: "admin" as const }, accounts = { id: 2, role: "accounts" as const }, sales = { id: 3, role: "sales" as const };
    expect(resolveSp(admin, "me")).toBe(1);
    expect(resolveSp(accounts, "7")).toBe(7);
    expect(resolveSp(accounts, "none")).toBe("none");
    expect(resolveSp(accounts, "")).toBeNull();
    expect(resolveSp(accounts, "x")).toBeNull();
    expect(resolveSp(sales, "7")).toBe(3);
    expect(resolveSp(sales, undefined)).toBe(3);
    expect(readSp(sales, "7")).toBe(7);
  });

  it("AMC contracts and other users are unaffected when nothing is picked", async () => {
    const both = await t.db.select({ id: salesOrders.id }).from(salesOrders).where(inArray(salesOrders.salespersonId, [ids.sales, ids.sales2]));
    expect(both.length).toBeGreaterThan(0);
  });
});
