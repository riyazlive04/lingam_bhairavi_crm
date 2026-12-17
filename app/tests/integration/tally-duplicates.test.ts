/**
 * Hand-entered invoices that look like ones already brought in from Tally: the popup check finds them, the save is
 * refused until the user confirms ("Save anyway"), and the confirmation is kept in the audit log.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { auditLog, customers, items, purchaseInvoices, salesInvoices, tallyLinks, users, vendors } from "@/db/schema";
import { addDays, round2, todayIST } from "@/lib/format";
import { findTallyPurchaseDuplicates, findTallySalesDuplicates } from "@/lib/tally-duplicates";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));

const { createInvoice } = await import("@/app/(app)/billing/actions");
const { checkSalesTallyDuplicates } = await import("@/app/(app)/billing/tally-check-actions");
const { createPurchase, updatePurchase } = await import("@/app/(app)/purchases/actions");
const { checkPurchaseTallyDuplicates } = await import("@/app/(app)/purchases/tally-check-actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

const today = todayIST();
const tenDaysAgo = addDays(today, -10);
let customerId: number;
let vendorId: number;
let itemId: number;
let pulledSalesId: number;
let pulledBillId: number;

function salesForm(confirm = false, rate = 1000) {
  const f = new FormData();
  f.set("customerId", String(customerId));
  f.set("invoiceDate", today);
  f.set("docType", "tax_invoice");
  f.set("lines", JSON.stringify([{ orderLineId: null, itemId: null, description: "Hydrant servicing", qty: 1, rate, gstRate: 18 }]));
  if (confirm) f.set("confirmTallyDuplicate", "1");
  return f;
}
function billForm(invoiceNo: string, opts: { confirm?: boolean; rate?: number; date?: string } = {}) {
  const f = new FormData();
  f.set("vendorId", String(vendorId));
  f.set("invoiceNo", invoiceNo);
  f.set("invoiceDate", opts.date ?? today);
  f.set("intent", "draft");
  f.set("lines", JSON.stringify([{ itemId, description: "", qty: 1, rate: opts.rate ?? 2000, gstRate: 18 }]));
  if (opts.confirm) f.set("confirmTallyDuplicate", "1");
  return f;
}

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" };
  const [c] = await t.db.insert(customers).values({ name: "Tally Dup Test Customer", paymentTermsDays: 30 }).returning({ id: customers.id });
  customerId = c.id;
  const [v] = await t.db.insert(vendors).values({ name: "Tally Dup Test Vendor", paymentTermsDays: 30 }).returning({ id: vendors.id });
  vendorId = v.id;
  const [it] = await t.db.select({ id: items.id }).from(items).limit(1);
  itemId = it.id;

  // a sales invoice and a purchase bill brought in from Tally ten days ago, ₹1,180 and ₹2,360
  const [si] = await t.db.insert(salesInvoices).values({
    number: "TALLY-S-0007", customerId, invoiceDate: tenDaysAgo, dueDate: addDays(tenDaysAgo, 30), subtotal: 1000, taxAmount: 180, total: 1180, status: "issued",
  }).returning({ id: salesInvoices.id });
  pulledSalesId = si.id;
  await t.db.insert(tallyLinks).values({ entityType: "sales_invoice", entityId: si.id, tallyVoucherNo: "S/0007", hash: "pulled:sales" });
  const [pi] = await t.db.insert(purchaseInvoices).values({
    vendorId, invoiceNo: "VB/0091", invoiceDate: tenDaysAgo, dueDate: addDays(tenDaysAgo, 30), subtotal: 2000, taxAmount: 360, total: 2360, status: "posted",
  }).returning({ id: purchaseInvoices.id });
  pulledBillId = pi.id;
  await t.db.insert(tallyLinks).values({ entityType: "purchase_invoice", entityId: pi.id, tallyVoucherNo: "P-91", hash: "pulled:purchase" });
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("sales invoices already brought in from Tally", () => {
  it("finds the Tally invoice for the same customer, total within ₹1 and date within 15 days", async () => {
    const m = await findTallySalesDuplicates(t.db, { customerId, invoiceDate: today, total: 1180.6 });
    expect(m.map((x) => [x.id, x.tallyVoucherNo, x.total])).toEqual([[pulledSalesId, "S/0007", 1180]]);
    expect(await findTallySalesDuplicates(t.db, { customerId, invoiceDate: today, total: 1182 })).toEqual([]);
    expect(await findTallySalesDuplicates(t.db, { customerId, invoiceDate: addDays(tenDaysAgo, 16), total: 1180 })).toEqual([]);
  });

  it("ignores invoices that were not pulled from Tally, or are cancelled", async () => {
    const [own] = await t.db.insert(salesInvoices).values({
      number: "LBE-OWN-1", customerId, invoiceDate: tenDaysAgo, dueDate: today, subtotal: 2000, taxAmount: 0, total: 2000, status: "issued",
    }).returning({ id: salesInvoices.id });
    await t.db.insert(tallyLinks).values({ entityType: "sales_invoice", entityId: own.id, hash: "abc123" }); // pushed to Tally, not pulled
    expect(await findTallySalesDuplicates(t.db, { customerId, invoiceDate: today, total: 2000 })).toEqual([]);
    await t.db.update(salesInvoices).set({ status: "cancelled" }).where(eq(salesInvoices.id, pulledSalesId));
    expect(await findTallySalesDuplicates(t.db, { customerId, invoiceDate: today, total: 1180 })).toEqual([]);
    await t.db.update(salesInvoices).set({ status: "issued" }).where(eq(salesInvoices.id, pulledSalesId));
  });

  it("the popup check works out the total from the form lines", async () => {
    expect((await checkSalesTallyDuplicates(salesForm())).matches.map((x) => x.id)).toEqual([pulledSalesId]);
    expect((await checkSalesTallyDuplicates(salesForm(false, 1500))).matches).toEqual([]);
  });

  it("refuses to issue without confirmation, then issues with it and records it in the audit log", async () => {
    const refused = await redirectOf(createInvoice(salesForm()));
    expect(refused).toContain("/billing/invoices/new");
    expect(refused).toContain("already brought in from Tally");
    expect(refused).toContain("Tally voucher S/0007");
    expect(refused).not.toMatch(/\u2014/);

    const ok = await redirectOf(createInvoice(salesForm(true)));
    const id = Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(ok)?.[1]);
    expect(id).toBeGreaterThan(0);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "sales_invoice"), eq(auditLog.entityId, id), eq(auditLog.action, "create")));
    expect((a.details as { tallyDuplicateConfirmed?: number[] }).tallyDuplicateConfirmed).toEqual([pulledSalesId]);
  });

  it("issues a different invoice without asking", async () => {
    const ok = await redirectOf(createInvoice(salesForm(false, 4321)));
    expect(ok).toMatch(/\/billing\/invoices\/\d+\?ok=/);
  });
});

describe("purchase bills already brought in from Tally", () => {
  it("finds the bill by number written differently, or by total and close date", async () => {
    const byNo = await findTallyPurchaseDuplicates(t.db, { vendorId, invoiceNo: "vb-91", invoiceDate: addDays(today, -200), total: 1 });
    expect(byNo.map((x) => [x.id, x.tallyVoucherNo])).toEqual([[pulledBillId, "P-91"]]);
    const byAmount = await findTallyPurchaseDuplicates(t.db, { vendorId, invoiceNo: "OTHER-1", invoiceDate: today, total: round2(2360.5) });
    expect(byAmount.map((x) => x.id)).toEqual([pulledBillId]);
    expect(await findTallyPurchaseDuplicates(t.db, { vendorId, invoiceNo: "OTHER-1", invoiceDate: today, total: 2400 })).toEqual([]);
    expect(await findTallyPurchaseDuplicates(t.db, { vendorId, invoiceNo: "vb-91", invoiceDate: today, total: 1, exceptId: pulledBillId })).toEqual([]);
  });

  it("keeps the hard block on the same number and says it came from Tally", async () => {
    const r = await redirectOf(createPurchase(billForm("vb/0091", { confirm: true })));
    expect(r).toContain("/purchases/new");
    expect(r).toMatch(/Bill VB\/0091 from this vendor was already brought in from Tally on .+; open it instead/);
    // the popup stays out of the way so this message is what the user sees
    expect((await checkPurchaseTallyDuplicates(billForm("VB/0091"))).matches).toEqual([]);
  });

  it("asks before saving a near match, saves with confirmation and audits it", async () => {
    expect((await checkPurchaseTallyDuplicates(billForm("VB-91"))).matches.map((x) => x.id)).toEqual([pulledBillId]);
    const refused = await redirectOf(createPurchase(billForm("VB-91")));
    expect(refused).toContain("/purchases/new");
    expect(refused).toContain("already brought in from Tally: bill VB/0091");

    const ok = await redirectOf(createPurchase(billForm("VB-91", { confirm: true })));
    const id = Number(/\/purchases\/(\d+)\?ok=/.exec(ok)?.[1]);
    expect(id).toBeGreaterThan(0);
    const [a] = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "purchase_invoice"), eq(auditLog.entityId, id))).orderBy(desc(auditLog.id)).limit(1);
    expect((a.details as { tallyDuplicateConfirmed?: number[] }).tallyDuplicateConfirmed).toEqual([pulledBillId]);

    // editing that draft asks again, and leaves the draft itself out of the check
    const fd = billForm("VB-91");
    fd.set("invoiceId", String(id));
    expect((await checkPurchaseTallyDuplicates(fd)).matches.map((x) => x.id)).toEqual([pulledBillId]);
    expect(await redirectOf(updatePurchase(id, billForm("VB-91")))).toContain(`/purchases/${id}/edit?err=`);
    expect(await redirectOf(updatePurchase(id, billForm("VB-91", { confirm: true })))).toContain(`/purchases/${id}?ok=`);
  });

  it("saves an unrelated bill without asking", async () => {
    const ok = await redirectOf(createPurchase(billForm("NEW-555", { rate: 777 })));
    expect(ok).toMatch(/\/purchases\/\d+\?ok=/);
  });
});
