import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq, gt, isNotNull, ne } from "drizzle-orm";
import { priceHistory, quotationLines, quotations } from "@/db/schema";
import { customerLastPrices } from "@/app/(app)/quotations/_lib/data";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
beforeAll(async () => { t = await freshSeededDb(); });
afterAll(async () => { await t?.close(); });

const lastQuoted = () => t.db.select({ customerId: quotations.customerId, quoteId: quotations.id, number: quotations.number, itemId: quotationLines.itemId, rate: quotationLines.supplyRate })
  .from(quotationLines).innerJoin(quotations, eq(quotations.id, quotationLines.quotationId))
  .where(and(ne(quotations.status, "draft"), isNotNull(quotationLines.itemId), gt(quotationLines.supplyRate, 0)))
  .orderBy(desc(quotations.quoteDate), desc(quotationLines.id)).limit(1);

describe("customerLastPrices (REQ-009): the customer's own last quoted and sold rate on the quote line", () => {
  it("gives the latest quoted rate for the item, with the quote number", async () => {
    const [q] = await lastQuoted();
    const prices = await customerLastPrices(t.db, q.customerId);
    expect(prices[q.itemId!].quoted).toMatchObject({ rate: Number(q.rate), number: q.number });
  });

  it("leaves out the quotation being edited and draft quotations", async () => {
    const [q] = await lastQuoted();
    expect((await customerLastPrices(t.db, q.customerId, q.quoteId))[q.itemId!]?.quoted?.number).not.toBe(q.number);
    await t.db.update(quotations).set({ status: "draft" }).where(eq(quotations.id, q.quoteId));
    expect((await customerLastPrices(t.db, q.customerId))[q.itemId!]?.quoted?.number).not.toBe(q.number);
  });

  it("gives the last sold rate from sales price history", async () => {
    const [s] = await t.db.select().from(priceHistory).where(and(eq(priceHistory.kind, "sale"), isNotNull(priceHistory.customerId)))
      .orderBy(desc(priceHistory.date), desc(priceHistory.id)).limit(1);
    const prices = await customerLastPrices(t.db, s.customerId!);
    expect(prices[s.itemId].sold).toEqual({ rate: Number(s.rate), date: s.date });
  });
});
