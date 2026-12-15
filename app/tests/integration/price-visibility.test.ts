/**
 * Price visibility gaps (Dec 2026): Store and the Site Engineer must not see selling values, and only the Owner,
 * Accounts and Purchase see vendor rates. The pages hide the columns; these tests pin the server side:
 * - a role that cannot see the price records returns by quantity only, and the server keeps the real rate
 *   (original rate for a new line, the draft's saved rate when re-saving), so a hidden form cannot zero a credit;
 * - printed credit and debit notes are refused to roles that may not see their values;
 * - Store cannot open the New order page (it lists won quotation values and selling rates).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { purchaseInvoices, purchaseReturnLines, purchaseReturns, salesInvoiceLines, salesInvoices, salesReturnLines, salesReturns, users } from "@/db/schema";
import { RETURN_REASON_KEYS, returnableInvoiceLines, returnablePurchaseLines } from "@/lib/returns";
import { canCreateOrders, canSeeSellingValues, canSeeVendorRates } from "@/lib/rbac";
import { todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import type { Role } from "@/lib/constants";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;
const ids: Partial<Record<Role, number>> = {};
const as = (role: Role) => { session = { id: ids[role] ?? ids.admin!, role, name: role, email: `${role}@x` }; };

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const { saveSalesReturn, saveVendorReturn } = await import("@/app/(app)/returns/actions");
const { default: PrintCreditNotePage } = await import("@/app/(app)/returns/[id]/print/page");
const { default: PrintDebitNotePage } = await import("@/app/(app)/returns/vendor/[id]/print/page");
const { default: NewOrderPage } = await import("@/app/(app)/orders/new/page");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

/** A returnable invoice line with a rate above 0. */
async function pickInvoiceLine() {
  const invs = await t.db.select({ id: salesInvoices.id }).from(salesInvoices)
    .innerJoin(salesInvoiceLines, eq(salesInvoiceLines.invoiceId, salesInvoices.id))
    .where(and(inArray(salesInvoices.status, ["issued", "partially_paid", "paid"]), gt(salesInvoiceLines.rate, 0)));
  for (const { id } of invs) {
    const l = (await returnableInvoiceLines(t.db, id)).find((x) => x.returnable >= 2 && x.rate > 0);
    if (l) return { invoiceId: id, key: l.key, rate: Number(l.rate) };
  }
  throw new Error("no seeded invoice line that can be returned");
}

/** A returnable line on a posted vendor bill (in stock) with a rate above 0. */
async function pickBillLine() {
  const bills = await t.db.select({ id: purchaseInvoices.id }).from(purchaseInvoices).where(eq(purchaseInvoices.status, "posted"));
  for (const { id } of bills) {
    const l = (await returnablePurchaseLines(t.db, id)).find((x) => x.returnable >= 1 && x.rate > 0);
    if (l) return { billId: id, key: l.key, rate: Number(l.rate) };
  }
  throw new Error("no seeded vendor bill line that can be returned");
}

const creditForm = (invoiceId: number, lines: object[], returnId?: number) => {
  const fd = new FormData();
  if (returnId) fd.set("returnId", String(returnId)); else fd.set("salesInvoiceId", String(invoiceId));
  fd.set("date", todayIST());
  fd.set("reason", RETURN_REASON_KEYS[0]);
  fd.set("lines", JSON.stringify(lines));
  return fd;
};
const debitForm = (billId: number, lines: object[], returnId?: number) => {
  const fd = new FormData();
  if (returnId) fd.set("returnId", String(returnId)); else fd.set("purchaseInvoiceId", String(billId));
  fd.set("date", todayIST());
  fd.set("lines", JSON.stringify(lines));
  return fd;
};

beforeAll(async () => {
  t = await freshSeededDb();
  const rows = await t.db.select({ id: users.id, role: users.role }).from(users);
  for (const r of rows) ids[r.role as Role] ??= r.id;
});
afterAll(async () => { await t?.close(); });

describe("role rules", () => {
  it("store and engineer see no selling values; only owner, accounts and purchase see vendor rates", () => {
    expect(canSeeSellingValues("store")).toBe(false);
    expect(canSeeSellingValues("engineer")).toBe(false);
    for (const r of ["sales", "operations", "store", "engineer", "coordinator"] as Role[]) expect(canSeeVendorRates(r)).toBe(false);
    for (const r of ["admin", "accounts", "purchase"] as Role[]) expect(canSeeVendorRates(r)).toBe(true);
  });
  it("only sales and the owner create orders", () => {
    expect(canCreateOrders("admin")).toBe(true);
    expect(canCreateOrders("sales")).toBe(true);
    for (const r of ["store", "operations", "engineer", "accounts", "purchase", "coordinator"] as Role[]) expect(canCreateOrders(r)).toBe(false);
  });
});

describe("credit note by Store (quantities only)", () => {
  it("a rate sent by Store is ignored: a new line takes the original invoice rate", async () => {
    const pick = await pickInvoiceLine();
    as("store");
    expect(await redirectOf(saveSalesReturn(creditForm(pick.invoiceId, [{ key: pick.key, qty: 1, rate: 0, restock: false }])))).toMatch(/^\/returns\/\d+\?ok=/);
    const [r] = await t.db.select().from(salesReturns).orderBy(desc(salesReturns.id)).limit(1);
    const [line] = await t.db.select().from(salesReturnLines).where(eq(salesReturnLines.returnId, r.id));
    expect(Number(line.rate)).toBe(pick.rate);
    expect(Number(r.subtotal)).toBeGreaterThan(0);
  });

  it("Store re-saving a draft keeps the rate Sales set (for example a free replacement at 0)", async () => {
    const pick = await pickInvoiceLine();
    as("sales");
    await redirectOf(saveSalesReturn(creditForm(pick.invoiceId, [{ key: pick.key, qty: 1, rate: 0, restock: false }])));
    const [r] = await t.db.select().from(salesReturns).orderBy(desc(salesReturns.id)).limit(1);
    expect(Number((await t.db.select().from(salesReturnLines).where(eq(salesReturnLines.returnId, r.id)))[0].rate)).toBe(0);

    as("store");
    await redirectOf(saveSalesReturn(creditForm(pick.invoiceId, [{ key: pick.key, qty: 2, rate: pick.rate, restock: false }], r.id)));
    const [line] = await t.db.select().from(salesReturnLines).where(eq(salesReturnLines.returnId, r.id));
    expect(Number(line.qty)).toBe(2);
    expect(Number(line.rate)).toBe(0);
  });

  it("a role that sees prices still sets its own rate", async () => {
    const pick = await pickInvoiceLine();
    as("accounts");
    await redirectOf(saveSalesReturn(creditForm(pick.invoiceId, [{ key: pick.key, qty: 1, rate: 0, restock: false }])));
    const [r] = await t.db.select().from(salesReturns).orderBy(desc(salesReturns.id)).limit(1);
    expect(Number((await t.db.select().from(salesReturnLines).where(eq(salesReturnLines.returnId, r.id)))[0].rate)).toBe(0);
  });
});

describe("debit note by Store, Sales or Operations (quantities only)", () => {
  it("their rate is ignored and the bill rate is kept; Purchase still sets its own", async () => {
    const pick = await pickBillLine();
    for (const role of ["store", "sales"] as Role[]) {
      as(role);
      expect(await redirectOf(saveVendorReturn(debitForm(pick.billId, [{ key: pick.key, qty: 1, rate: 0 }])))).toMatch(/^\/returns\/vendor\/\d+\?ok=/);
      const [dn] = await t.db.select().from(purchaseReturns).orderBy(desc(purchaseReturns.id)).limit(1);
      const [line] = await t.db.select().from(purchaseReturnLines).where(eq(purchaseReturnLines.returnId, dn.id));
      expect(Number(line.rate)).toBe(pick.rate);
    }
    as("purchase");
    await redirectOf(saveVendorReturn(debitForm(pick.billId, [{ key: pick.key, qty: 1, rate: 0 }])));
    const [dn] = await t.db.select().from(purchaseReturns).orderBy(desc(purchaseReturns.id)).limit(1);
    expect(Number((await t.db.select().from(purchaseReturnLines).where(eq(purchaseReturnLines.returnId, dn.id)))[0].rate)).toBe(0);
  });
});

describe("printouts and the New order page", () => {
  it("printed credit notes are refused to Store, printed debit notes to Store, Sales and Operations", async () => {
    const [cn] = await t.db.select({ id: salesReturns.id }).from(salesReturns).limit(1);
    const [dn] = await t.db.select({ id: purchaseReturns.id }).from(purchaseReturns).limit(1);
    as("store");
    expect(await redirectOf(PrintCreditNotePage({ params: Promise.resolve({ id: String(cn.id) }) }))).toBe("/forbidden");
    for (const role of ["store", "sales", "operations"] as Role[]) {
      as(role);
      expect(await redirectOf(PrintDebitNotePage({ params: Promise.resolve({ id: String(dn.id) }) }))).toBe("/forbidden");
    }
  });

  it("Store is sent back from New order; Sales gets through the gate", async () => {
    as("store");
    expect(await redirectOf(NewOrderPage({ searchParams: Promise.resolve({}) }))).toMatch(/^\/orders\?err=Only Sales or the Owner/);
    as("sales");
    const r = await NewOrderPage({ searchParams: Promise.resolve({}) }).then(() => "rendered", (e: Error) => e.message);
    expect(r).not.toMatch(/^REDIRECT/);
  });
});
