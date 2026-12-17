/**
 * Refill tracker from invoices, end to end on a fresh database: a refill invoice refills the customer's units,
 * adds the missing ones and splits a larger line; a new extinguisher sale adds units due a year later (or on the
 * line's next refill date); a walk-in cash bill keeps the buyer's name and phone on the unit; cancelling puts the
 * register back; an approved edit applies again; a Tally-pulled invoice changes nothing; the reminder agent then
 * raises the alert and e-mail with the invoice and customer details.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { alerts, auditLog, customers, emailOutbox, extinguisherAssets, items, refillServices, salesInvoiceLines, salesInvoices, settings, tallyLinks, users } from "@/db/schema";
import { addDays, addMonths, fmtDate, todayIST } from "@/lib/format";
import { canOpen } from "@/lib/rbac";
import { WALK_IN_CUSTOMER } from "@/lib/cash-bill";
import { assetKeys, extinguisherLine, rankAssets, wholeUnits } from "@/lib/refill-invoice-match";
import { refillDigestEmail } from "@/lib/agents/refill-ladder";
import type { SessionUser } from "@/lib/session";
import type { Tx } from "@/lib/orders";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const { createInvoice, cancelInvoice, saveInvoiceEdit } = await import("@/app/(app)/billing/actions");
const { createCashBill } = await import("@/app/(app)/billing/cash-bill-actions");
const { applyInvoiceRefills, invoiceRefillSummary } = await import("@/lib/refill-invoice");
const { refillsDue, lastInvoiceByAsset } = await import("@/lib/refills");
const { runAgents } = await import("@/lib/agents");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const today = todayIST();
const yearOn = addMonths(today, 12);
let refillAbc6 = 0, refillCo2 = 0, newAbc4 = 0;

type Line = { itemId: number | null; description: string; qty: number; rate: number; nextRefillDate?: string | null };
async function invoice(customerId: number, lines: Line[], date = today): Promise<number> {
  const f = new FormData();
  f.set("customerId", String(customerId));
  f.set("invoiceDate", date);
  f.set("docType", "tax_invoice");
  f.set("lines", JSON.stringify(lines.map((l) => ({ orderLineId: null, gstRate: 18, ...l }))));
  const url = await redirectOf(createInvoice(f));
  const id = Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(url)?.[1]);
  if (!id) throw new Error(url);
  return id;
}
async function newCustomer(name: string, extra: Partial<typeof customers.$inferInsert> = {}) {
  const [c] = await t.db.insert(customers).values({ name, paymentTermsDays: 30, ...extra }).returning({ id: customers.id });
  return c.id;
}
async function asset(customerId: number, v: Partial<typeof extinguisherAssets.$inferInsert>) {
  const [a] = await t.db.insert(extinguisherAssets).values({ customerId, extType: "ABC 6 KG", qty: 1, nextDueDate: addDays(today, 30), status: "active", ...v })
    .returning();
  return a;
}
const assetById = async (id: number) => (await t.db.select().from(extinguisherAssets).where(eq(extinguisherAssets.id, id)))[0];
const assetsOf = (customerId: number) => t.db.select().from(extinguisherAssets).where(eq(extinguisherAssets.customerId, customerId)).orderBy(extinguisherAssets.id);
const servicesOf = (invoiceId: number) => t.db.select().from(refillServices).where(eq(refillServices.salesInvoiceId, invoiceId));

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" } as SessionUser;
  const find = async (system: string, group: string, size: string, make: string) =>
    (await t.db.select({ id: items.id }).from(items).where(and(eq(items.system, system), eq(items.groupName, group), eq(items.size, size), eq(items.make, make))))[0].id;
  refillAbc6 = await find("extinguisher_refill", "ABC Refilling", "6 Kg", "Safex");
  refillCo2 = await find("extinguisher_refill", "CO2 Refilling", "4.5 Kg", "Safex");
  newAbc4 = await find("extinguisher_new", "ABC Extinguisher", "4 Kg", "Safex");
}, 180_000);
afterAll(async () => { await t?.close(); });

describe("matching rules", () => {
  it("reads type, capacity and make from refill and new extinguisher items and free text", () => {
    expect(extinguisherLine({ itemId: 1, system: "extinguisher_refill", name: "Refilling ABC 6 Kg, Safex", groupName: "ABC Refilling", size: "6 Kg", make: "Safex" }))
      .toMatchObject({ mode: "refill", extType: "ABC 6 Kg", make: "Safex", kindKey: "abc", capKey: "6 kg" });
    expect(extinguisherLine({ itemId: 2, system: "extinguisher_new", name: "Fire Extinguisher CO2 4.5 Kg, Chakraa", groupName: "CO2 Extinguisher", size: "4.5 Kg", make: "Chakraa" }))
      .toMatchObject({ mode: "new", extType: "CO2 4.5 Kg", capKey: "4.5 kg" });
    expect(extinguisherLine({ itemId: null, description: "Refilling of Foam 9 Ltr fire extinguisher, Safex (Block A)" })).toMatchObject({ mode: "refill", kindKey: "foam", capKey: "9 l", make: "Safex" });
    expect(extinguisherLine({ itemId: null, description: "ABC 6 kg extinguisher refilling" })).toMatchObject({ mode: "refill", kindKey: "abc", capKey: "6 kg" });
    // Tally item names without the system
    expect(extinguisherLine({ itemId: 3, system: "spares", name: "Clean Agent 2 Kg Fire Extinguisher", groupName: "Primary", size: null, make: null })).toMatchObject({ mode: "new", kindKey: "cleanagent" });
    // not extinguishers
    expect(extinguisherLine({ itemId: 4, system: "extinguisher_new", name: "Fire Extinguisher Stand double", groupName: "ABC Extinguisher", size: null, make: null })).toBeNull();
    expect(extinguisherLine({ itemId: 5, system: "hydrant_sprinkler", name: "GI Pipe 50 NB", groupName: "Pipe GI", size: "50NB", make: null })).toBeNull();
    expect(extinguisherLine({ itemId: null, description: "Transport" })).toBeNull();
    expect(extinguisherLine({ itemId: null, description: "Refilling of extinguishers" })).toBeNull(); // no capacity: left alone
  });
  it("matches units whatever the spelling of the unit, oldest due first, named locations and same make ahead", () => {
    expect(assetKeys("ABC 6 KG", null)).toEqual({ kind: "abc", cap: "6 kg" });
    expect(assetKeys("Foam 9 L", null)).toEqual({ kind: "foam", cap: "9 l" });
    expect(assetKeys("ABC", "6 kgs")).toEqual({ kind: "abc", cap: "6 kg" });
    const r = rankAssets([
      { id: 1, make: "Ceasefire", location: "Office", nextDueDate: "2026-01-01" },
      { id: 2, make: null, location: "Store", nextDueDate: "2026-03-01" },
      { id: 3, make: "Safex", location: "Gate", nextDueDate: "2026-05-01" },
      { id: 4, make: "Safex", location: "Canteen", nextDueDate: "2026-04-01" },
    ], { make: "Safex", description: "Refilling of ABC 6 Kg fire extinguisher, Safex (Store)" });
    expect(r.map((a) => a.id)).toEqual([2, 4, 3, 1]);
    expect(wholeUnits(2)).toBe(2);
    expect(wholeUnits(2.5)).toBe(0);
  });
});

describe("refill invoice", () => {
  let cust = 0, invA = 0;
  let a1: typeof extinguisherAssets.$inferSelect, a2: typeof extinguisherAssets.$inferSelect, co2: typeof extinguisherAssets.$inferSelect;

  it("refills the customer's existing units of the same type and capacity, oldest due first", async () => {
    cust = await newCustomer("Annai Spinning Mills", { email: "plant@annai.example", contactPerson: "Mr. Kannan", phone: "98940 11122" });
    a1 = await asset(cust, { extType: "ABC 6 KG", make: "Safex", location: "Office", lastRefillDate: addDays(today, -340), nextDueDate: addDays(today, 25) });
    a2 = await asset(cust, { extType: "ABC 6 Kg", location: "Store", lastRefillDate: addDays(today, -355), nextDueDate: addDays(today, 10) });
    const a3 = await asset(cust, { extType: "ABC 6 Kg", location: "Gate", nextDueDate: addDays(today, 60) });
    co2 = await asset(cust, { extType: "CO2 4.5 Kg", nextDueDate: addDays(today, 5) });
    invA = await invoice(cust, [{ itemId: refillAbc6, description: "Refilling ABC 6 Kg, Safex", qty: 2, rate: 400 }]);

    const [n1, n2, n3, nc] = await Promise.all([assetById(a1.id), assetById(a2.id), assetById(a3.id), assetById(co2.id)]);
    expect([n1.lastRefillDate, n1.nextDueDate]).toEqual([today, yearOn]);
    expect([n2.lastRefillDate, n2.nextDueDate]).toEqual([today, yearOn]);
    expect(n3.nextDueDate).toBe(a3.nextDueDate); // only 2 units were billed
    expect(nc.nextDueDate).toBe(co2.nextDueDate); // other type untouched
    const svc = await servicesOf(invA);
    expect(svc.map((s) => s.assetId).sort()).toEqual([a1.id, a2.id].sort());
    expect(svc.every((s) => s.kind === "refill" && s.date === today && Number(s.amount) === 400)).toBe(true);
    expect((await assetsOf(cust)).length).toBe(4); // nothing new added

    const summary = await invoiceRefillSummary(t.db, invA);
    expect(summary.map((u) => u.kind)).toEqual(["refilled", "refilled"]);
    const audits = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "sales_invoice"), eq(auditLog.entityId, invA), eq(auditLog.action, "refill_tracker")));
    expect(audits).toHaveLength(1);
    expect((await lastInvoiceByAsset(t.db, [a1.id])).get(a1.id)?.invoiceId).toBe(invA);
  });

  it("cancelling the invoice puts the units' earlier dates back", async () => {
    const f = new FormData();
    f.set("invoiceId", String(invA));
    f.set("reason", "Billed to the wrong branch");
    expect(await redirectOf(cancelInvoice(f))).toContain("cancelled");
    const [n1, n2] = await Promise.all([assetById(a1.id), assetById(a2.id)]);
    expect([n1.lastRefillDate, n1.nextDueDate]).toEqual([a1.lastRefillDate, a1.nextDueDate]);
    expect([n2.lastRefillDate, n2.nextDueDate]).toEqual([a2.lastRefillDate, a2.nextDueDate]);
    expect(await servicesOf(invA)).toHaveLength(0);
    const undo = await t.db.select().from(auditLog).where(and(eq(auditLog.entityId, invA), eq(auditLog.action, "refill_tracker_undo")));
    expect(undo).toHaveLength(1);
  });

  it("adds units missing from the register and splits a larger line, and cancelling takes them back", async () => {
    const c2 = await newCustomer("Hosur Castings");
    const big = await asset(c2, { extType: "ABC 6 Kg", qty: 3, location: "Shop floor", nextDueDate: addDays(today, 3) });
    const many = await asset(c2, { extType: "CO2 4.5 KG", qty: 4, location: "Panel room", nextDueDate: addDays(today, 3) });
    const inv = await invoice(c2, [
      { itemId: refillAbc6, description: "Refilling ABC 6 Kg, Safex", qty: 5, rate: 400 },
      { itemId: refillCo2, description: "Refilling CO2 4.5 Kg, Safex", qty: 1, rate: 900 },
    ]);
    const all = await assetsOf(c2);
    const b = all.find((a) => a.id === big.id)!;
    expect([b.qty, b.lastRefillDate, b.nextDueDate]).toEqual([3, today, yearOn]);
    const [{ number }] = await t.db.select({ number: salesInvoices.number }).from(salesInvoices).where(eq(salesInvoices.id, inv));
    const added = all.find((a) => a.location === `From invoice ${number}`)!;
    expect(added).toMatchObject({ qty: 2, extType: "ABC 6 Kg", lastRefillDate: today, nextDueDate: yearOn, refillIntervalMonths: 12, status: "active" });
    // CO2: 1 of the 4 refilled, split off so the other 3 keep their due date
    expect((await assetById(many.id)).qty).toBe(3);
    const split = all.find((a) => a.id !== many.id && a.extType === "CO2 4.5 KG")!;
    expect([split.qty, split.location, split.nextDueDate]).toEqual([1, "Panel room", yearOn]);
    const summary = await invoiceRefillSummary(t.db, inv);
    expect(summary.filter((u) => u.kind === "added").map((u) => u.qty)).toEqual([2]);
    expect(summary.filter((u) => u.kind === "refilled").reduce((s, u) => s + u.qty, 0)).toBe(4);

    const f = new FormData();
    f.set("invoiceId", String(inv));
    f.set("reason", "Customer refused the job");
    await redirectOf(cancelInvoice(f));
    expect((await assetById(added.id)).status).toBe("retired");
    expect((await assetById(many.id)).qty).toBe(4);
    expect(await assetById(split.id)).toBeUndefined();
    expect((await assetById(big.id)).nextDueDate).toBe(big.nextDueDate);
  });
});

describe("new extinguisher sale", () => {
  it("adds the units installed on the invoice date, first refill a year later (or on the line's date), HPT in 5 years", async () => {
    const c = await newCustomer("Sakthi Garments");
    const custom = addDays(today, 200);
    const inv = await invoice(c, [
      { itemId: newAbc4, description: "Fire Extinguisher ABC 4 Kg, Safex", qty: 2, rate: 2500 },
      { itemId: null, description: "Refilling of CO2 4.5 Kg fire extinguisher", qty: 1, rate: 900, nextRefillDate: custom },
      { itemId: null, description: "Transport", qty: 1, rate: 300 },
    ]);
    const lines = await t.db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, inv)).orderBy(salesInvoiceLines.id);
    expect(lines.map((l) => l.nextRefillDate)).toEqual([null, custom, null]);
    const units = await assetsOf(c);
    const abc = units.find((u) => u.extType === "ABC 4 Kg")!;
    expect(abc).toMatchObject({ qty: 2, make: "Safex", installDate: today, lastRefillDate: null, nextDueDate: yearOn, hptDueDate: addMonths(today, 60), refillIntervalMonths: 12 });
    expect(units.find((u) => u.extType === "CO2 4.5 Kg")?.nextDueDate).toBe(custom);
    const svc = await servicesOf(inv);
    expect(svc.find((s) => s.assetId === abc.id)?.kind).toBe("supply");
    expect((await invoiceRefillSummary(t.db, inv)).map((u) => u.kind).sort()).toEqual(["added", "supplied"]);
  });

  it("a next refill date on or before the invoice date is refused", async () => {
    const c = await newCustomer("Early Date Ltd");
    const f = new FormData();
    f.set("customerId", String(c));
    f.set("invoiceDate", today);
    f.set("lines", JSON.stringify([{ orderLineId: null, itemId: newAbc4, description: "Fire Extinguisher ABC 4 Kg", qty: 1, rate: 2500, gstRate: 18, nextRefillDate: today }]));
    expect(await redirectOf(createInvoice(f))).toContain("next refill date must be after the invoice date");
  });

  it("an approved edit applies the new lines again", async () => {
    const c = await newCustomer("Edit Me Ltd");
    const inv = await invoice(c, [{ itemId: newAbc4, description: "Fire Extinguisher ABC 4 Kg, Safex", qty: 2, rate: 2500 }]);
    const later = addDays(today, 300);
    const f = new FormData();
    f.set("invoiceId", String(inv));
    f.set("invoiceDate", today);
    f.set("dueDate", addDays(today, 30));
    f.set("reason", "Three units were supplied");
    f.set("lines", JSON.stringify([{ orderLineId: null, itemId: newAbc4, description: "Fire Extinguisher ABC 4 Kg, Safex", qty: 3, rate: 2500, gstRate: 18, nextRefillDate: later }]));
    expect(await redirectOf(saveInvoiceEdit(f))).toContain("updated");
    const units = (await assetsOf(c)).filter((u) => u.status === "active");
    expect(units.map((u) => [u.qty, u.nextDueDate])).toEqual([[3, later]]);
    expect(await assetsOf(c)).toHaveLength(1); // the first version's unit was removed, not left behind
  });
});

describe("walk-in cash bill", () => {
  it("keeps the buyer's name and phone on the unit under the walk-in customer", async () => {
    const f = new FormData();
    f.set("invoiceDate", today);
    f.set("customerMode", "walk_in");
    f.set("walkInName", "Ravi Kumar");
    f.set("walkInPhone", "98765 43210");
    f.set("lines", JSON.stringify([{ itemId: null, description: "ABC 6 kg extinguisher refilling", qty: 1, unit: "Nos", rate: 450 }]));
    const url = await redirectOf(createCashBill(f));
    const id = Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(url)?.[1]);
    const [walk] = await t.db.select().from(customers).where(eq(customers.name, WALK_IN_CUSTOMER));
    expect(walk.autoReminders).toBe(false);
    const svc = await servicesOf(id);
    expect(svc).toHaveLength(1);
    const unit = await assetById(svc[0].assetId);
    expect(unit.customerId).toBe(walk.id);
    expect(unit.location).toContain("Walk-in: Ravi Kumar, 98765 43210");
    expect(unit.notes).toContain("cannot go to a walk-in buyer");
    expect(unit.nextDueDate).toBe(yearOn);
  });
});

describe("Tally-pulled invoices", () => {
  it("change nothing unless the setting is on", async () => {
    const c = await newCustomer("From Tally Pvt Ltd");
    const [inv] = await t.db.insert(salesInvoices).values({
      number: "TALLY/0099", customerId: c, invoiceDate: today, dueDate: today, subtotal: 400, taxAmount: 72, total: 472, status: "issued",
    }).returning({ id: salesInvoices.id });
    await t.db.insert(salesInvoiceLines).values({ invoiceId: inv.id, itemId: refillAbc6, description: "Refilling ABC 6 Kg", qty: 1, rate: 400, gstRate: 18, amount: 400 });
    await t.db.insert(tallyLinks).values({ entityType: "sales_invoice", entityId: inv.id, tallyVoucherNo: "0099", hash: "pulled:sales" });
    const r = await t.db.transaction((tx) => applyInvoiceRefills(tx as unknown as Tx, inv.id, null));
    expect(r.skipped).toBe("tally");
    expect(await assetsOf(c)).toHaveLength(0);
    await t.db.insert(settings).values({ key: "refills.fromTallyInvoices", value: true });
    const on = await t.db.transaction((tx) => applyInvoiceRefills(tx as unknown as Tx, inv.id, null));
    expect(on.addedUnits).toBe(1);
    await t.db.delete(settings).where(eq(settings.key, "refills.fromTallyInvoices"));
  });
});

describe("reminder agent", () => {
  it("picks up units from an invoice when due, with the invoice and customer details", async () => {
    const c = await newCustomer("Reminder Foods", { email: "maint@reminderfoods.example", contactPerson: "Ms. Priya", phone: "98400 55566", autoReminders: true });
    const due = addDays(today, 2);
    const inv = await invoice(c, [{ itemId: refillAbc6, description: "Refilling ABC 6 Kg, Safex", qty: 1, rate: 400, nextRefillDate: due }]);
    const [row] = await t.db.select({ number: salesInvoices.number }).from(salesInvoices).where(eq(salesInvoices.id, inv));
    // Home shows refills due within 10 days
    expect((await refillsDue(t.db, 10)).some((r) => r.customerId === c && r.nextDueDate === due)).toBe(true);

    const res = await runAgents(t.db, { trigger: "manual", only: "refill_due" });
    expect(res.totals.errors).toBe(0);
    const [alert] = await t.db.select().from(alerts).where(eq(alerts.dedupeKey, `rf:${c}:${due}`));
    expect(alert.message).toContain(row.number);
    expect(alert.message).toContain("Reminder Foods (Ms. Priya, 98400 55566)");
    expect(alert.message).toContain("ABC 6 Kg");
    expect(alert.message).toContain(`invoice ${row.number} of ${fmtDate(today)}`);
    // the sales to-do opens the invoice when sales may open invoices, else the customer's units (where Last invoice shows)
    expect(alert.link).toBe(canOpen("sales", `/billing/invoices/${inv}`) ? `/billing/invoices/${inv}` : `/refills?customer=${c}`);
    const mails = await t.db.select().from(emailOutbox).where(and(eq(emailOutbox.agent, "refill_due"), eq(emailOutbox.entityId, c)));
    expect(mails).toHaveLength(1);
    expect(mails[0].body).toContain(row.number);
    expect(mails[0].body).toContain("Our invoice");
  });

  it("the owner's expired alert for an overdue unit opens the invoice", async () => {
    const c = await newCustomer("Overdue Works", { phone: "90000 11111" });
    const old = addDays(today, -400);
    const inv = await invoice(c, [{ itemId: refillCo2, description: "Refilling CO2 4.5 Kg, Safex", qty: 1, rate: 900 }], old);
    const due = addMonths(old, 12);
    await runAgents(t.db, { trigger: "manual", only: "refill_due" });
    const [alert] = await t.db.select().from(alerts).where(eq(alerts.dedupeKey, `rfx:refill:${c}:${due}`));
    expect(alert.link).toBe(`/billing/invoices/${inv}`);
    expect(alert.message).toContain("Overdue Works (90000 11111)");
  });

  it("the digest e-mail lists the invoice for each unit", () => {
    const company = { name: "Linga Bhairavi Enterprise", phone: "1", email: "a@b", address: "" } as Parameters<typeof refillDigestEmail>[0]["company"];
    const m = refillDigestEmail({ customerName: "X", company, groups: [
      { kind: "refill", dueDate: "2027-01-10", daysLeft: 10, stage: 15, units: [{ extType: "ABC 6 Kg", make: "Safex", qty: 2, location: "Store", invoiceNumber: "LBE/INV/1", invoiceDate: "2026-01-10" }] },
      { kind: "hpt", dueDate: "2027-02-10", daysLeft: 40, stage: 45, units: [{ extType: "CO2 4.5 Kg", qty: 1, location: null }] },
    ] });
    expect(m.html).toContain("LBE/INV/1 dated 10 Jan 2026");
    expect(m.text).toContain("ABC 6 Kg, Safex");
  });
});
