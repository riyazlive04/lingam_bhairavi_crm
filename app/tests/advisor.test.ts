/** Purchase advisor maths: shortfall allocation, soft demand, vendor scoring and reasons, stock plan. Maintainer: Sirah Digital. */
import { describe, expect, it } from "vitest";
import {
  SCORE_WEIGHTS, allocateItem, describeOrderLine, describeQuoteLine, parsePrefillLines, poPrefillHref, rankVendors, scoreOf, scoreParts,
  softDemand, stockPlan, trendPct, vendorReason, vendorStats, type DemandLine, type PoReceipt, type PurchasePoint, type VendorInput,
} from "@/lib/advisor-core";

const d = (orderId: number, orderDate: string, need: number, lineId = orderId * 10): DemandLine =>
  ({ lineId, orderId, orderNumber: `SO-${String(orderId).padStart(4, "0")}`, orderDate, need });

describe("allocateItem: shortfall across orders", () => {
  it("gives stock to the oldest order first and says which order goes short (3 NRVs, 3 orders need 4)", () => {
    const a = allocateItem({ onHand: 3 }, [d(13, "2026-11-20", 1), d(12, "2026-11-10", 2), d(14, "2026-11-28", 1)]);
    expect(a.demand).toBe(4);
    expect(a.short).toBe(1);
    expect(a.lines.map((l) => l.orderNumber)).toEqual(["SO-0012", "SO-0013", "SO-0014"]);
    expect(a.lines.map((l) => l.short)).toEqual([0, 0, 1]);
    expect(a.freeAfter).toBe(0);
  });

  it("orders on the same date go by order id", () => {
    const a = allocateItem({ onHand: 1 }, [d(8, "2026-11-10", 1), d(7, "2026-11-10", 1)]);
    expect(a.lines.find((l) => l.orderId === 7)!.short).toBe(0);
    expect(a.lines.find((l) => l.orderId === 8)!.short).toBe(1);
  });

  it("counts vendor POs not yet received as supply", () => {
    const a = allocateItem(
      { onHand: 2, incoming: [{ poLineId: 1, poId: 1, poNumber: "PO-1", qty: 3 }] },
      [d(1, "2026-11-01", 2), d(2, "2026-11-02", 2), d(3, "2026-11-03", 2)],
    );
    expect(a.incoming).toBe(3);
    expect(a.short).toBe(1);
    expect(a.lines[0]).toMatchObject({ fromStock: 2, fromIncoming: 0, short: 0 });
    expect(a.lines[1]).toMatchObject({ fromStock: 0, fromIncoming: 2, short: 0 });
    expect(a.lines[2]).toMatchObject({ fromIncoming: 1, short: 1 });
  });

  it("a PO bought for a specific order line goes to that line, even if it is the newest order", () => {
    const a = allocateItem(
      { onHand: 0, incoming: [{ poLineId: 1, poId: 1, poNumber: "PO-1", qty: 2, salesOrderLineId: 20 }] },
      [d(1, "2026-11-01", 2, 10), d(2, "2026-11-05", 2, 20)],
    );
    expect(a.lines.find((l) => l.lineId === 20)!.short).toBe(0);
    expect(a.lines.find((l) => l.lineId === 10)!.short).toBe(2);
  });

  it("stock reserved for an order is used by that order first; reserved for others is not available", () => {
    const a = allocateItem(
      { onHand: 5, reservations: [{ orderId: 2, qty: 2 }, { orderId: null, qty: 1 }] },
      [d(1, "2026-11-01", 3), d(2, "2026-11-05", 2)],
    );
    expect(a.blocked).toBe(1);
    expect(a.lines.find((l) => l.orderId === 2)).toMatchObject({ fromStock: 2, short: 0 });
    expect(a.lines.find((l) => l.orderId === 1)).toMatchObject({ fromStock: 2, short: 1 });
  });

  it("unused reservation goes back to the pool; negative stock counts as zero", () => {
    const a = allocateItem({ onHand: 4, reservations: [{ orderId: 2, qty: 3 }] }, [d(1, "2026-11-01", 3), d(2, "2026-11-05", 1)]);
    expect(a.short).toBe(0);
    expect(allocateItem({ onHand: -2 }, [d(1, "2026-11-01", 1)]).short).toBe(1);
  });

  it("no demand means nothing short and everything free", () => {
    const a = allocateItem({ onHand: 3, incoming: [{ poLineId: 1, poId: 1, poNumber: "PO-1", qty: 2 }] }, []);
    expect(a).toMatchObject({ short: 0, demand: 0, freeAfter: 5 });
  });

  it("describes a short line in plain English", () => {
    const a = allocateItem({ onHand: 3 }, [d(12, "2026-11-10", 2), d(13, "2026-11-12", 1), d(14, "2026-11-28", 2)]);
    const text = describeOrderLine("NRV 150NB", a, a.lines[2], "Nos");
    expect(text).toBe("NRV 150NB: 3 in stock, 3 already blocked for SO-0012 and SO-0013. This order needs 2 Nos, short by 2 Nos.");
    expect(text).not.toMatch(/[–—]/);
  });

  it("names earlier BOQ sections of the same order that blocked the stock (12 needed in 3 sections, 8 in stock)", () => {
    const a = allocateItem({ onHand: 8 }, [d(5, "2026-12-01", 4, 51), d(5, "2026-12-01", 4, 52), d(5, "2026-12-01", 4, 53)]);
    expect(a.short).toBe(4);
    const third = a.lines.find((l) => l.lineId === 53)!;
    expect(describeOrderLine("Fire extinguisher ABC 6 kg", a, third, "Nos"))
      .toBe("Fire extinguisher ABC 6 kg: 8 in stock, 8 already blocked for earlier lines of this order. This line needs 4 Nos, short by 4 Nos.");
  });
});

describe("soft demand from quotes", () => {
  const q = (id: number, need: number) => ({ quotationId: id, quotationNumber: `Q-${id}`, quoteDate: `2026-11-0${id}`, status: "sent", need });
  it("is kept apart from the hard shortfall and only shows the extra needed", () => {
    const a = allocateItem({ onHand: 5 }, [d(1, "2026-11-01", 3)]);
    expect(a.short).toBe(0);
    const s = softDemand(a.freeAfter, [q(2, 2), q(1, 3)]);
    expect(s.total).toBe(5);
    expect(s.extraNeeded).toBe(3);
    expect(s.quotes.map((x) => x.quotationId)).toEqual([1, 2]);
  });
  it("quote wording mentions other quotes", () => {
    const a = allocateItem({ onHand: 1 }, [d(1, "2026-11-01", 1)]);
    expect(describeQuoteLine("Hose reel drum", a, 2, 4)).toBe(
      "Hose reel drum: 1 in stock, 1 needed by open orders. This quote needs 2, short by 2 if won. Other open quotes also need 4.",
    );
  });
});

describe("vendor scoring", () => {
  const today = "2026-12-01";
  const vendors: VendorInput[] = [
    { vendorId: 1, vendorName: "Cheap but slow" },
    { vendorId: 2, vendorName: "Reliable" },
  ];
  const buys: PurchasePoint[] = [
    { vendorId: 1, date: "2026-07-01", rate: 1200 }, { vendorId: 1, date: "2026-09-01", rate: 1240 }, { vendorId: 1, date: "2026-11-01", rate: 1240 },
    { vendorId: 2, date: "2026-08-01", rate: 1300 }, { vendorId: 2, date: "2026-10-01", rate: 1310 }, { vendorId: 2, date: "2026-11-12", rate: 1320 },
  ];
  const rec: PoReceipt[] = [
    { vendorId: 1, poId: 1, poDate: "2026-06-15", expectedDate: "2026-06-22", firstReceiptDate: "2026-07-01", open: false },
    { vendorId: 1, poId: 2, poDate: "2026-08-15", expectedDate: "2026-08-22", firstReceiptDate: "2026-09-01", open: false },
    { vendorId: 1, poId: 3, poDate: "2026-11-10", expectedDate: "2026-11-17", firstReceiptDate: null, open: true },
    { vendorId: 2, poId: 4, poDate: "2026-07-28", expectedDate: "2026-08-02", firstReceiptDate: "2026-08-01", open: false },
    { vendorId: 2, poId: 5, poDate: "2026-09-28", expectedDate: "2026-10-03", firstReceiptDate: "2026-10-01", open: false },
    { vendorId: 2, poId: 6, poDate: "2026-11-08", expectedDate: "2026-11-13", firstReceiptDate: "2026-11-12", open: false },
  ];
  const stats = vendorStats(vendors, buys, rec, today);
  const s1 = stats.find((s) => s.vendorId === 1)!, s2 = stats.find((s) => s.vendorId === 2)!;

  it("weights add up to 1", () => {
    expect(Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it("computes average, trend, lead time and on-time (open late PO counts as late)", () => {
    expect(s1.avgRate).toBeCloseTo(1226.67, 1);
    expect(s1.lastRate).toBe(1240);
    expect(s1.onTime).toBe(0);
    expect(s1.rated).toBe(3);
    expect(s1.leadDays).toBe(17);
    expect(s2.onTime).toBe(3);
    expect(s2.rated).toBe(3);
    expect(s2.leadDays).toBe(4);
    expect(trendPct([{ date: "2026-01-01", rate: 100 }, { date: "2026-02-01", rate: 100 }, { date: "2026-03-01", rate: 110 }])).toBe(10);
    expect(trendPct([{ date: "2026-01-01", rate: 100 }])).toBeNull();
  });

  it("price is cheapest/own rate; reliability is smoothed", () => {
    const p1 = scoreParts(s1, stats), p2 = scoreParts(s2, stats);
    expect(p1.price).toBe(1);
    expect(p2.price).toBeLessThan(1);
    expect(p1.reliability).toBeCloseTo(1 / 5);
    expect(p2.reliability).toBeCloseTo(4 / 5);
    expect(scoreOf({ price: 1, reliability: 1, trust: 1, recency: 1 })).toBe(100);
  });

  it("a reliable vendor a little dearer beats a cheap one that is always late", () => {
    const ranked = rankVendors(stats, { showCost: true });
    expect(ranked[0].vendorName).toBe("Reliable");
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].cheapest).toBe(true);
  });

  it("writes a plain-English reason, and hides rupees without cost access", () => {
    const r1 = vendorReason(s1, stats, { showCost: true });
    expect(r1).toMatch(/^Cheapest in the last 6 months \(₹1,227, 6% below the next\), delivered on time 0 of 3 times, usually delivers in 17 days, bought 3 times this year\. Last bought /);
    const r2 = vendorReason(s2, stats, { showCost: true });
    expect(r2).toMatch(/^₹1,310, 7% above the cheapest, delivered on time 3 of 3 times/);
    const hidden = vendorReason(s1, stats, { showCost: false });
    expect(hidden).not.toMatch(/₹/);
    expect(hidden).toMatch(/^Cheapest in the last 6 months, delivered on time/);
    for (const t of [r1, r2, hidden]) expect(t).not.toMatch(/[–—]/);
  });

  it("vendors with no purchases still appear, marked clearly", () => {
    const st = vendorStats([{ vendorId: 9, vendorName: "New vendor", leadTimeDays: 5 }], [], [], today);
    expect(st[0]).toMatchObject({ refRate: null, purchases: 0, leadDays: 5, leadFromHistory: false });
    expect(vendorReason(st[0], st, { showCost: true })).toBe("No price on record, no delivery dates on record yet, quotes 5 days lead time.");
  });

  it("one vendor with only an old price reads plainly (was 'Only vendor with a price on the last price')", () => {
    const one = { ...vendorStats([{ vendorId: 9, vendorName: "Old", leadTimeDays: null }], [], [], today)[0], lastRate: 1000, refRate: 1000, avgRate: null };
    expect(vendorReason(one, [one], { showCost: false })).toMatch(/^Only vendor with a price on record,/);
  });
});

describe("stock plan and PO prefill", () => {
  it("average use × 3 less what is free after open orders, rounded up", () => {
    expect(stockPlan({ used: 30, onHand: 4, incoming: 2, openDemand: 3 })).toEqual({ monthly: 5, needHorizon: 15, free: 3, suggest: 12 });
    expect(stockPlan({ used: 6, onHand: 10, incoming: 0, openDemand: 0 }).suggest).toBe(0);
    expect(stockPlan({ used: 7, onHand: 0, incoming: 0, openDemand: 5 }).suggest).toBe(4);
  });
  it("prefill link round-trips", () => {
    const href = poPrefillHref(3, [{ itemId: 12, qty: 4 }, { itemId: 15, qty: 0 }, { itemId: 16, qty: 1.5 }]);
    expect(href).toBe("/purchase-orders/new?vendor=3&lines=12:4,16:1.5");
    expect(parsePrefillLines("12:4,16:1.5,x:2,5:-1")).toEqual([{ itemId: 12, qty: 4 }, { itemId: 16, qty: 1.5 }]);
    expect(poPrefillHref(null, [])).toBe("/purchase-orders/new");
  });
});
