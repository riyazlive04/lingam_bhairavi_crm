/**
 * Meeting 31 Dec 2026: the same customer was invoiced three times for the same amount, and an invoice raised on the
 * wrong customer stayed issued next to the right one. Repeat invoices are refused until "This is a separate invoice"
 * is ticked, and the owner can move an invoice to the right customer. All names and numbers are made up.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { auditLog, customers, extinguisherAssets, items, payments, priceHistory, refillServices, salesInvoices, salesOrders, tallyLinks, users } from "@/db/schema";
import { addDays, todayIST } from "@/lib/format";
import { findInvoiceDuplicates } from "@/lib/billing-duplicates";
import { isInterState, splitGst } from "@/lib/tally/xml";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
let admin: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));

const { createInvoice, changeInvoiceCustomer } = await import("@/app/(app)/billing/actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const idOf = (url: string) => Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(url)?.[1]);

const today = todayIST();
let itemId: number;
const cust: Record<string, number> = {};

async function addCustomer(key: string, name: string, extra: Partial<typeof customers.$inferInsert> = {}) {
  const [c] = await t.db.insert(customers).values({ name, paymentTermsDays: 30, state: "Tamil Nadu", ...extra }).returning({ id: customers.id });
  cust[key] = c.id;
}

/** One line, 18% GST: rate 3525 gives ₹4,159.50. */
function invForm(customerId: number, rate: number, opts: { confirm?: boolean; date?: string; withItem?: boolean } = {}) {
  const f = new FormData();
  f.set("customerId", String(customerId));
  f.set("invoiceDate", opts.date ?? today);
  f.set("docType", "tax_invoice");
  f.set("lines", JSON.stringify([{ orderLineId: null, itemId: opts.withItem ? itemId : null, description: "Hydrant servicing", qty: 1, rate, gstRate: 18 }]));
  if (opts.confirm) f.set("confirmDuplicate", "1");
  return f;
}
async function issue(customerId: number, rate: number, opts: { confirm?: boolean; date?: string; withItem?: boolean } = {}) {
  const url = await redirectOf(createInvoice(invForm(customerId, rate, opts)));
  const id = idOf(url);
  if (!id) throw new Error(`not issued: ${url}`);
  const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, id));
  return inv;
}
function changeForm(invoiceId: number, customerId: number, reason = "Raised on the wrong customer by mistake") {
  const f = new FormData();
  f.set("invoiceId", String(invoiceId));
  f.set("customerId", String(customerId));
  f.set("reason", reason);
  return f;
}

beforeAll(async () => {
  t = await freshSeededDb();
  const [a] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  admin = { id: a.id, role: "admin", name: "Owner", email: "owner@x" };
  session = admin;
  const [it] = await t.db.select({ id: items.id }).from(items).limit(1);
  itemId = it.id;
  await addCustomer("kumar", "Kumaran Weaves Test");
  await addCustomer("other", "Selvam Mills Test");
  await addCustomer("cancelled", "Arul Prints Test");
  await addCustomer("wrongA", "Meena Dyes Test");
  await addCustomer("wrongB", "Meenakshi Dyeing Test");
  await addCustomer("tn", "Velan Spinners Test", { paymentTermsDays: 30, state: "Tamil Nadu" });
  await addCustomer("ka", "Kaveri Looms Test", { paymentTermsDays: 45, state: "Karnataka" });
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("repeat invoice guard", () => {
  it("refuses an identical invoice for the same customer, then issues it once confirmed and audits it", async () => {
    const first = await issue(cust.kumar, 3525);
    expect(first.total).toBeCloseTo(4159.5, 2);

    const refused = await redirectOf(createInvoice(invForm(cust.kumar, 3525)));
    expect(refused).toContain("/billing/invoices/new");
    expect(refused).toContain(`dup=${first.id}`);
    expect(refused).toContain(`Invoice ${first.number} for this customer has the same amount (₹4,159.50)`);
    expect(refused).toContain('tick "This is a separate invoice"');
    expect(refused).not.toMatch(/[\u2013\u2014]/);

    // within ₹1 is still the same amount
    expect(await redirectOf(createInvoice(invForm(cust.kumar, 3525.5)))).toContain("has the same amount");

    const second = await issue(cust.kumar, 3525, { confirm: true });
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "sales_invoice"), eq(auditLog.entityId, second.id), eq(auditLog.action, "create")));
    expect((a.details as { confirmedDuplicate?: string[] }).confirmedDuplicate).toEqual([first.number]);
  });

  it("issues a different amount, or the same amount more than 7 days apart, without asking", async () => {
    await issue(cust.kumar, 3600);
    // 8 days before the earlier ₹4,159.50 invoices: not a repeat
    await issue(cust.kumar, 3525, { date: addDays(today, -8) });
  });

  it("ignores a cancelled earlier invoice", async () => {
    const first = await issue(cust.cancelled, 1500);
    await t.db.update(salesInvoices).set({ status: "cancelled" }).where(eq(salesInvoices.id, first.id));
    const again = await issue(cust.cancelled, 1500);
    expect(again.id).not.toBe(first.id);
  });

  it("asks when the same user raised the same amount on another customer minutes ago", async () => {
    const wrong = await issue(cust.wrongA, 2222);
    const refused = await redirectOf(createInvoice(invForm(cust.wrongB, 2222)));
    expect(refused).toContain(`dup=${wrong.id}`);
    expect(refused).toMatch(new RegExp(`You raised ${wrong.number.replace(/\//g, "\\/")} for ₹2,621.96 on Meena Dyes Test \\d+ minutes? ago`));
    expect(refused).toContain("use Change customer on it instead of a new invoice");

    // someone else's invoice is not a hint for this user
    const [other] = await t.db.select({ id: users.id }).from(users).where(and(eq(users.role, "accounts"))).limit(1);
    if (other) {
      session = { id: other.id, role: "accounts", name: "Accounts", email: "acc@x" };
      try { await issue(cust.wrongB, 2222); } finally { session = admin; }
    }
    await issue(cust.other, 2222, { confirm: true });
  });

  it("finds an earlier invoice on the same order at any date, and never another period of the same AMC", async () => {
    const [o] = await t.db.insert(salesOrders).values({ number: "SO-DUP-TEST-1", customerId: cust.other, orderDate: addDays(today, -60) }).returning({ id: salesOrders.id });
    const [old] = await t.db.insert(salesInvoices).values({
      number: "DUP-ORDER-OLD", customerId: cust.other, orderId: o.id, invoiceDate: addDays(today, -40), dueDate: today, subtotal: 5000, taxAmount: 900, total: 5900, status: "issued",
    }).returning({ id: salesInvoices.id });
    const m = await findInvoiceDuplicates(t.db, { customerId: cust.other, orderId: o.id, invoiceDate: today, total: 5900.4 });
    expect(m.map((x) => [x.id, x.kind])).toEqual([[old.id, "same_order"]]);
    expect(await findInvoiceDuplicates(t.db, { customerId: cust.other, invoiceDate: today, total: 5900 })).toEqual([]);

    await t.db.insert(salesInvoices).values({
      number: "DUP-AMC-P1", customerId: cust.other, invoiceDate: today, dueDate: today, subtotal: 1000, taxAmount: 180, total: 1180, status: "issued", amcContractId: 987654, amcPeriodIndex: 1,
    });
    expect(await findInvoiceDuplicates(t.db, { customerId: cust.other, amcContractId: 987654, invoiceDate: today, total: 1180 })).toEqual([]);
    expect((await findInvoiceDuplicates(t.db, { customerId: cust.other, invoiceDate: today, total: 1180 })).length).toBe(1);
  });
});

describe("change customer", () => {
  it("moves the invoice: GST split follows the new state, totals stay, due date and price history follow", async () => {
    const inv = await issue(cust.tn, 1000, { withItem: true });
    expect(inv.dueDate).toBe(addDays(today, 30));
    const [tn] = await t.db.select().from(customers).where(eq(customers.id, cust.tn));
    const [ka] = await t.db.select().from(customers).where(eq(customers.id, cust.ka));
    expect(isInterState("Tamil Nadu", tn)).toBe(false);

    const ok = await redirectOf(changeInvoiceCustomer(changeForm(inv.id, cust.ka)));
    expect(ok).toContain(`/billing/invoices/${inv.id}?ok=`);
    expect(ok).toContain("moved from Velan Spinners Test to Kaveri Looms Test");

    const [after] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, inv.id));
    expect(after.customerId).toBe(cust.ka);
    expect(after.number).toBe(inv.number);
    expect([after.subtotal, after.taxAmount, after.total]).toEqual([inv.subtotal, inv.taxAmount, inv.total]);
    expect(after.dueDate).toBe(addDays(today, 45));
    // the split is worked out from the customer, exactly as the invoice page and print do
    expect(isInterState("Tamil Nadu", ka)).toBe(true);
    expect(splitGst(Number(after.taxAmount), isInterState("Tamil Nadu", ka))).toEqual({ cgst: 0, sgst: 0, igst: 180 });
    expect(splitGst(Number(inv.taxAmount), isInterState("Tamil Nadu", tn))).toEqual({ cgst: 90, sgst: 90, igst: 0 });

    const ph = await t.db.select({ customerId: priceHistory.customerId }).from(priceHistory).where(and(eq(priceHistory.refType, "sales_invoice"), eq(priceHistory.refId, inv.id)));
    expect(ph.length).toBeGreaterThan(0);
    expect(ph.every((r) => r.customerId === cust.ka)).toBe(true);

    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "sales_invoice"), eq(auditLog.entityId, inv.id), eq(auditLog.action, "change_customer"))).orderBy(desc(auditLog.id));
    expect(a.details).toMatchObject({
      number: inv.number, from: { id: cust.tn, name: "Velan Spinners Test" }, to: { id: cust.ka, name: "Kaveri Looms Test" },
      reason: "Raised on the wrong customer by mistake", dueDate: { from: addDays(today, 30), to: addDays(today, 45) },
    });
  });

  it("keeps a due date that came from typed terms", async () => {
    const f = invForm(cust.tn, 1111);
    f.set("paymentTerms", "15 days");
    const inv = (await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, idOf(await redirectOf(createInvoice(f))))))[0];
    expect(inv.dueDate).toBe(addDays(today, 15));
    await redirectOf(changeInvoiceCustomer(changeForm(inv.id, cust.ka)));
    const [after] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, inv.id));
    expect([after.customerId, after.dueDate]).toEqual([cust.ka, addDays(today, 15)]);
  });

  it("moves the extinguishers the invoice added to the new customer's refill tracker", async () => {
    const [ext] = await t.db.select({ id: items.id }).from(items).where(and(eq(items.system, "extinguisher_new"), eq(items.groupName, "ABC Extinguisher"), eq(items.size, "4 Kg"), eq(items.make, "Safex")));
    expect(ext).toBeTruthy();
    const f = new FormData();
    f.set("customerId", String(cust.tn));
    f.set("invoiceDate", today);
    f.set("docType", "tax_invoice");
    f.set("lines", JSON.stringify([{ orderLineId: null, itemId: ext.id, description: "ABC fire extinguisher 4 kg", qty: 2, rate: 1717, gstRate: 18 }]));
    const id = idOf(await redirectOf(createInvoice(f)));
    const active = (customerId: number) => t.db.select().from(extinguisherAssets).where(and(eq(extinguisherAssets.customerId, customerId), eq(extinguisherAssets.status, "active")));
    const tnBefore = (await active(cust.tn)).reduce((s, a) => s + a.qty, 0);
    expect(tnBefore).toBe(2);
    const kaBefore = (await active(cust.ka)).reduce((s, a) => s + a.qty, 0);

    await redirectOf(changeInvoiceCustomer(changeForm(id, cust.ka)));
    expect((await active(cust.tn)).reduce((s, a) => s + a.qty, 0)).toBe(0);
    expect((await active(cust.ka)).reduce((s, a) => s + a.qty, 0)).toBe(kaBefore + 2);
    const rows = await t.db.select({ assetId: refillServices.assetId }).from(refillServices).where(eq(refillServices.salesInvoiceId, id));
    expect(rows.length).toBeGreaterThan(0);

    // once a unit from the invoice is serviced on its own, the invoice can no longer move
    await t.db.insert(refillServices).values({ assetId: rows[0].assetId, date: today, kind: "service", notes: "Checked on site" });
    expect(await redirectOf(changeInvoiceCustomer(changeForm(id, cust.tn)))).toContain("serviced since in the refill tracker");
  });

  it("refuses when a payment is recorded", async () => {
    const inv = await issue(cust.tn, 1200);
    await t.db.insert(payments).values({ direction: "in", customerId: cust.tn, salesInvoiceId: inv.id, amount: 100, date: today, mode: "bank" });
    await t.db.update(salesInvoices).set({ paidAmount: 100, status: "partially_paid" }).where(eq(salesInvoices.id, inv.id));
    const err = await redirectOf(changeInvoiceCustomer(changeForm(inv.id, cust.ka)));
    expect(err).toContain(`/billing/invoices/${inv.id}?customer=1&err=`);
    expect(err).toContain("A payment is recorded against this invoice");
    expect((await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, inv.id)))[0].customerId).toBe(cust.tn);
  });

  it("refuses when the invoice is linked to Tally", async () => {
    const inv = await issue(cust.tn, 1300);
    await t.db.insert(tallyLinks).values({ entityType: "sales_invoice", entityId: inv.id, hash: "pushed-hash-1" });
    expect(await redirectOf(changeInvoiceCustomer(changeForm(inv.id, cust.ka)))).toContain("linked to Tally");
  });

  it("refuses an invoice on a customer order", async () => {
    const [o] = await t.db.insert(salesOrders).values({ number: "SO-DUP-TEST-2", customerId: cust.tn, orderDate: today }).returning({ id: salesOrders.id });
    const [inv] = await t.db.insert(salesInvoices).values({
      number: "DUP-ON-ORDER", customerId: cust.tn, orderId: o.id, invoiceDate: today, dueDate: today, subtotal: 100, taxAmount: 18, total: 118, status: "issued",
    }).returning({ id: salesInvoices.id });
    const err = await redirectOf(changeInvoiceCustomer(changeForm(inv.id, cust.ka)));
    expect(err).toContain("on customer order SO-DUP-TEST-2, so it keeps the order's customer");
  });

  it("refuses anyone but the owner, and a missing reason", async () => {
    const inv = await issue(cust.tn, 1400);
    session = { ...admin, role: "accounts" };
    try {
      expect(await redirectOf(changeInvoiceCustomer(changeForm(inv.id, cust.ka)))).toContain("Only the owner can change an invoice's customer");
    } finally { session = admin; }
    expect(await redirectOf(changeInvoiceCustomer(changeForm(inv.id, cust.ka, "")))).toContain("Say why the customer is being changed");
    expect((await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, inv.id)))[0].customerId).toBe(cust.tn);
  });
});
