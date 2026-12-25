/**
 * v7 two companies: numbering per company (LBE tax invoices continue the Tally series), letterhead per company, and money lists that keep the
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
    expect(lbe1).toMatch(/^LBE\/26-27\/\d+$/);
    expect(cf1).toBe("CF/INV/2026-27/0001");
    expect(cf2).toBe("CF/INV/2026-27/0002");
    expect(Number(lbe2.split("/").pop())).toBe(Number(lbe1.split("/").pop()) + 1);
    // other LBE documents keep their series
    expect(await nextNumber(t.db, "quotation", "2026-12-17")).toMatch(/^LBE\/Q\/2026-27\/\d{4}$/);
    expect(await nextNumber(t.db, "expense", "2026-12-17", "chakraa")).toBe("CF-EXP-0001");
    expect(await nextNumber(t.db, "project", "2026-12-17", "chakraa")).toBe("CF-PRJ-2026-001");
  });

  it("LBE tax invoices continue the Tally series and never reuse an imported number", async () => {
    const customerId = Number(await scalar(t.client, `SELECT min(id) FROM customers`));
    const add = (number: string) => t.db.insert(salesInvoices).values({ number, customerId, invoiceDate: "2027-05-01", dueDate: "2027-05-01", subtotal: 1, total: 1 });
    await add("LBE/27-28/414"); // Tally's last invoice of the year, brought in by the import
    await add("LBE/27-28/99");
    await add("LBE/INV/2027-28/0500"); // the old CRM series does not count
    expect(await nextNumber(t.db, "sales_invoice", "2027-05-02")).toBe("LBE/27-28/415");
    expect(await nextNumber(t.db, "sales_invoice", "2027-05-02")).toBe("LBE/27-28/416");
    await add("LBE/27-28/420"); // a later Tally import jumps ahead
    expect(await nextNumber(t.db, "sales_invoice", "2027-05-03")).toBe("LBE/27-28/421");
    // a year with no Tally invoices starts at 1; bills of supply and Chakraa Fire keep their own series
    expect(await nextNumber(t.db, "sales_invoice", "2028-04-01")).toBe("LBE/28-29/1");
    expect(await nextNumber(t.db, "bill_of_supply", "2027-05-02")).toMatch(/^LBE\/BOS\/2027-28\/\d{4}$/);
    expect(await nextNumber(t.db, "sales_invoice", "2027-05-02", "chakraa")).toBe("CF/INV/2027-28/0001");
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
