import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { salesInvoiceLines, salesInvoices, salesReturnLines, salesReturns, users } from "@/db/schema";
import { RETURN_REASON_KEYS, returnableInvoiceLines } from "@/lib/returns";
import { todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let admin: SessionUser;
vi.mock("@/db", () => ({ getDb: async () => t.db }));
vi.mock("@/lib/auth", () => ({ getSession: async () => admin, requireWrite: async () => admin }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); } }));
const { saveSalesReturn } = await import("@/app/(app)/returns/actions");

beforeAll(async () => {
  t = await freshSeededDb();
  const [u] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  admin = { id: u.id, role: "admin", name: "a", email: "a@x" };
});
afterAll(async () => { await t?.close(); });

describe("returns (REQ-049, BR-17): credit note GST follows the invoice line", () => {
  it("a GST rate sent from the form is ignored; the draft carries the original rate", async () => {
    const invs = await t.db.select({ id: salesInvoices.id }).from(salesInvoices)
      .innerJoin(salesInvoiceLines, eq(salesInvoiceLines.invoiceId, salesInvoices.id))
      .where(and(inArray(salesInvoices.status, ["issued", "partially_paid", "paid"]), gt(salesInvoiceLines.gstRate, 0)));
    let pick: { invoiceId: number; key: string; rate: number; gstRate: number } | undefined;
    for (const { id } of invs) {
      const l = (await returnableInvoiceLines(t.db, id)).find((x) => x.returnable >= 1 && x.gstRate > 0);
      if (l) { pick = { invoiceId: id, key: l.key, rate: l.rate, gstRate: l.gstRate }; break; }
    }
    expect(pick, "a seeded invoice line with GST that can be returned").toBeTruthy();

    const fd = new FormData();
    fd.set("salesInvoiceId", String(pick!.invoiceId));
    fd.set("date", todayIST());
    fd.set("reason", RETURN_REASON_KEYS[0]);
    fd.set("lines", JSON.stringify([{ key: pick!.key, qty: 1, rate: pick!.rate, gstRate: 0, restock: false }]));
    await expect(saveSalesReturn(fd)).rejects.toThrow(/REDIRECT \/returns\/\d+\?ok=/);

    const [r] = await t.db.select().from(salesReturns).orderBy(desc(salesReturns.id)).limit(1);
    const [line] = await t.db.select().from(salesReturnLines).where(eq(salesReturnLines.returnId, r.id));
    expect(Number(line.gstRate)).toBe(pick!.gstRate);
    expect(Number(r.taxAmount)).toBeGreaterThan(0);
  });
});
