/**
 * v6 With / Without GST: a bill of supply has its own LBE/BOS number series and no GST on any line, even when the
 * form sends a rate; a tax invoice is unchanged. The invoice filter, payment filter and GST reports split them.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { customers, payments, salesInvoiceLines, salesInvoices, users } from "@/db/schema";
import { todayIST } from "@/lib/format";
import { loadOpenInvoices, loadReceipts, loadRegister, paymentsSplit, receivablesSplit, registerTotals } from "@/lib/gst-reports";
import { invoiceWhere, parseInvoiceFilters } from "@/app/(app)/billing/invoices/_lib/filters";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));

const { createInvoice, recordPayment } = await import("@/app/(app)/billing/actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}
const idFrom = (url: string) => Number(/\/billing\/invoices\/(\d+)\?ok=/.exec(url)?.[1]);
const today = todayIST();
let customerId: number;

function form(docType: string | null, gstRate = 18) {
  const f = new FormData();
  f.set("customerId", String(customerId));
  f.set("invoiceDate", today);
  if (docType) f.set("docType", docType);
  f.set("lines", JSON.stringify([{ orderLineId: null, itemId: null, description: "Fire extinguisher refilling", qty: 2, rate: 500, gstRate }]));
  return f;
}

beforeAll(async () => {
  t = await freshSeededDb();
  const [admin] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  session = { id: admin.id, role: "admin", name: "Owner", email: "owner@x" };
  const [c] = await t.db.insert(customers).values({ name: "Without GST Test Co", paymentTermsDays: 30 }).returning({ id: customers.id });
  customerId = c.id;
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("bill of supply (without GST)", () => {
  let bosId: number;
  let taxId: number;

  it("issues on the LBE/BOS series with no GST, even if a line says 18%", async () => {
    bosId = idFrom(await redirectOf(createInvoice(form("bill_of_supply", 18))));
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, bosId));
    expect(inv.docType).toBe("bill_of_supply");
    expect(inv.number).toMatch(/^LBE\/BOS\/\d{4}-\d{2}\/0001$/);
    expect([inv.subtotal, inv.taxAmount, inv.total]).toEqual([1000, 0, 1000]);
    const lines = await t.db.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, bosId));
    expect(lines.every((l) => Number(l.gstRate) === 0)).toBe(true);
  });

  it("a tax invoice (and a form with no type) still adds GST on the LBE tax invoice series", async () => {
    taxId = idFrom(await redirectOf(createInvoice(form(null, 18))));
    const [inv] = await t.db.select().from(salesInvoices).where(eq(salesInvoices.id, taxId));
    expect(inv.docType).toBe("tax_invoice");
    expect(inv.number).toMatch(/^LBE\/\d{2}-\d{2}\/\d+$/);
    expect([inv.taxAmount, inv.total]).toEqual([180, 1180]);
  });

  it("rejects an unknown bill type", async () => {
    expect(await redirectOf(createInvoice(form("cash_memo")))).toMatch(/err=/);
  });

  it("the invoice list filter and the GST reports split the two", async () => {
    const mine = async (gst: string) => {
      const w = invoiceWhere(parseInvoiceFilters({ gst, customer: String(customerId) }, today), today);
      const { and } = await import("drizzle-orm");
      return (await t.db.select({ id: salesInvoices.id }).from(salesInvoices).where(and(...w))).map((r) => r.id);
    };
    expect(await mine("without")).toEqual([bosId]);
    expect(await mine("with")).toEqual([taxId]);

    await redirectOf(recordPayment((() => { const f = new FormData(); f.set("invoiceId", String(bosId)); f.set("amount", "400"); f.set("date", today); f.set("mode", "cash"); return f; })()));
    const reg = (await loadRegister(t.db, { from: today, to: today })).filter((r) => r.customerId === customerId);
    const tot = registerTotals(reg);
    expect(tot.without).toMatchObject({ count: 1, total: 1000, received: 400, outstanding: 600, gst: 0 });
    expect(tot.with).toMatchObject({ count: 1, total: 1180, gst: 180 });

    const split = receivablesSplit((await loadOpenInvoices(t.db)).filter((r) => r.customerId === customerId), today);
    expect(split.rows[0]).toMatchObject({ with: 1180, without: 600, total: 1780 });

    const rec = (await loadReceipts(t.db, { from: today, to: today, docType: "bill_of_supply" }));
    const [p] = await t.db.select().from(payments).where(eq(payments.salesInvoiceId, bosId));
    expect(rec.map((r) => r.id)).toContain(p.id);
    expect(paymentsSplit(rec.filter((r) => r.id === p.id)).byKind.without).toBe(400);
  });
});
