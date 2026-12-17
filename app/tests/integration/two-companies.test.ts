/**
 * v7 two companies: numbering per company (LBE unchanged), letterhead per company, and money lists that keep the
 * two books apart.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { salesInvoices, settings } from "@/db/schema";
import { customerOutstanding, getCompany, openSalesInvoices } from "@/lib/billing";
import { nextNumber } from "@/lib/sequence";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

let t: TestDb;
beforeAll(async () => { t = await freshSeededDb(); }, 120_000);
afterAll(async () => { await t?.close(); });

describe("two companies", () => {
  it("existing records belong to Linga Bhairavi", async () => {
    expect(await scalar(t.client, `SELECT count(*) FROM sales_invoices WHERE company <> 'lbe'`)).toBe(0);
    expect(await scalar(t.client, `SELECT count(*) FROM quotations WHERE company <> 'lbe'`)).toBe(0);
  });

  it("each company has its own number series and LBE numbers do not change", async () => {
    const lbe1 = await nextNumber(t.db, "sales_invoice", "2026-12-17");
    const cf1 = await nextNumber(t.db, "sales_invoice", "2026-12-17", "chakraa");
    const cf2 = await nextNumber(t.db, "sales_invoice", "2026-12-17", "chakraa");
    const lbe2 = await nextNumber(t.db, "sales_invoice", "2026-12-17", "lbe");
    expect(lbe1).toMatch(/^LBE\/INV\/2026-27\/\d{4}$/);
    expect(cf1).toBe("CF/INV/2026-27/0001");
    expect(cf2).toBe("CF/INV/2026-27/0002");
    expect(Number(lbe2.slice(-4))).toBe(Number(lbe1.slice(-4)) + 1);
    expect(await nextNumber(t.db, "expense", "2026-12-17", "chakraa")).toBe("CF-EXP-0001");
    expect(await nextNumber(t.db, "project", "2026-12-17", "chakraa")).toBe("CF-PRJ-2026-001");
  });

  it("letterhead details are kept per company", async () => {
    await t.db.insert(settings).values({ key: "chakraa:company", value: { name: "Chakraa Fire Pvt Ltd", gstin: "33ABCDE1234F1Z5" } })
      .onConflictDoNothing();
    const lbe = await getCompany(t.db);
    const cf = await getCompany(t.db, "chakraa");
    expect(cf).toMatchObject({ name: "Chakraa Fire Pvt Ltd", gstin: "33ABCDE1234F1Z5" });
    expect(lbe.name).not.toBe(cf.name);
  });

  it("open invoices and receivables only count the chosen company", async () => {
    const before = await openSalesInvoices(t.db, { company: "lbe" });
    expect(before.length).toBeGreaterThan(0);
    const moved = before[0];
    await t.db.update(salesInvoices).set({ company: "chakraa" }).where(eq(salesInvoices.id, moved.id));
    const lbe = await openSalesInvoices(t.db, { company: "lbe" });
    const cf = await openSalesInvoices(t.db, { company: "chakraa" });
    expect(lbe.some((d) => d.id === moved.id)).toBe(false);
    expect(cf.map((d) => d.id)).toEqual([moved.id]);
    const all = await openSalesInvoices(t.db);
    expect(all.length).toBe(lbe.length + cf.length);
    const cfDue = (await customerOutstanding(t.db, undefined, { company: "chakraa" })).reduce((s, r) => s + r.invoicesDue, 0);
    expect(cfDue).toBeCloseTo(moved.outstanding, 2);
  });
});
