/** Estimate, negotiation room, price re-check and estimated vs actual maths. Maintainer: Sirah Digital. */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_ESTIMATE_SETTINGS, computeEstimate, costAtPrice, detailChanged, diffPriceCheck, itemLabel, marginGap, marginOfPrice, movers,
  negotiationRoom, parseCheckDetails, parseEstimateSettings, pctChange, priceCheckHeadline, priceForMargin, recheckEstimate, sortByGap,
  whatIfDiscount, type PriceCheckInput,
} from "@/lib/estimate";

// ₹10 lakh job: supply ₹8,00,000 (cost ₹5,60,000) + erection ₹2,00,000, no discount.
const LINES = [
  { id: 1, qty: 100, supplyRate: 6000, erectionRate: 1500, costRate: 4200 },   // pipe: supply 6L, erection 1.5L, cost 4.2L
  { id: 2, qty: 10, supplyRate: 20000, erectionRate: 5000, costRate: 14000 },  // pump: supply 2L, erection 0.5L, cost 1.4L
  { id: 3, qty: 0, supplyRate: 999, erectionRate: 999, costRate: 999 },        // qty 0 is ignored (rule 3)
];
const S = { labourCostPctOfErection: 60, overheadPct: 3 };

describe("settings", () => {
  it("defaults to 60% labour and 3% overheads", () => {
    expect(parseEstimateSettings(undefined)).toEqual(DEFAULT_ESTIMATE_SETTINGS);
    expect(parseEstimateSettings({ labourCostPctOfErection: "55", overheadPct: 4.5 })).toEqual({ labourCostPctOfErection: 55, overheadPct: 4.5 });
  });
  it("ignores out of range or junk values", () => {
    expect(parseEstimateSettings({ labourCostPctOfErection: -1, overheadPct: "abc" })).toEqual(DEFAULT_ESTIMATE_SETTINGS);
    expect(parseEstimateSettings({ overheadPct: 80 }).overheadPct).toBe(3);
  });
});

describe("computeEstimate", () => {
  it("builds the project cost from materials, labour and overheads", () => {
    const e = computeEstimate(LINES, 0, S);
    expect(e.quoted).toBe(1_000_000);
    expect(e.materials).toBe(560_000);
    expect(e.labour).toBe(120_000);        // 60% of 2L erection
    expect(e.overheads).toBe(30_000);      // 3% of 10L
    expect(e.fixedCost).toBe(680_000);
    expect(e.totalCost).toBe(710_000);
    expect(e.profit).toBe(290_000);
    expect(e.marginPct).toBe(29);
  });
  it("takes the discount off the quoted value but not off our labour cost", () => {
    const e = computeEstimate(LINES, 10, S);
    expect(e.discount).toBe(100_000);
    expect(e.quoted).toBe(900_000);
    expect(e.labour).toBe(120_000);
    expect(e.overheads).toBe(27_000);
    expect(e.totalCost).toBe(707_000);
    expect(e.marginPct).toBe(marginOfPrice(900_000, 707_000));
  });
  it("is zero safe", () => {
    const e = computeEstimate([], 0, S);
    expect(e.quoted).toBe(0);
    expect(e.marginPct).toBe(0);
    expect(negotiationRoom(e, 15)).toMatchObject({ maxDiscountPct: 0, belowMinimum: false, loss: false });
  });
});

describe("negotiation room", () => {
  const e = computeEstimate(LINES, 0, S);
  it("finds the lowest price for the minimum margin and the break-even price", () => {
    const r = negotiationRoom(e, 15);
    // P = 680000 / (1 − 0.03 − 0.15) = 829268.29
    expect(r.minPrice).toBe(829_268.29);
    expect(r.breakEven).toBe(701_030.93);  // 680000 / 0.97
    expect(r.maxDiscountPct).toBe(17.07);
    expect(r.maxDiscountAmount).toBe(170_731.71);
    expect(r.headroomPts).toBe(14);
    expect(r.belowMinimum).toBe(false);
  });
  it("the lowest price really gives the minimum margin and break-even gives zero", () => {
    const r = negotiationRoom(e, 15);
    expect(marginOfPrice(r.minPrice!, costAtPrice(e, r.minPrice!))).toBeCloseTo(15, 1);
    expect(marginOfPrice(r.breakEven!, costAtPrice(e, r.breakEven!))).toBeCloseTo(0, 1);
  });
  it("gives no room when the quote is already under the minimum", () => {
    const r = negotiationRoom(e, 35);
    expect(r.maxDiscountPct).toBe(0);
    expect(r.belowMinimum).toBe(true);
    expect(r.headroomPts).toBe(-6);
  });
  it("returns null when the margin cannot be reached at any price", () => {
    expect(priceForMargin(e, 97)).toBeNull();
  });
});

describe("what-if discount", () => {
  const e = computeEstimate(LINES, 0, S);
  it("shows the margin after the client squeezes 10%", () => {
    const w = whatIfDiscount(e, 10);
    expect(w.price).toBe(900_000);
    expect(w.cost).toBe(707_000);
    expect(w.profit).toBe(193_000);
    expect(w.marginPct).toBe(21.44);
    expect(w.totalDiscountPct).toBe(10);
  });
  it("0% changes nothing, and the max discount lands on the minimum margin", () => {
    expect(whatIfDiscount(e, 0).marginPct).toBe(e.marginPct);
    const r = negotiationRoom(e, 15);
    expect(whatIfDiscount(e, r.maxDiscountPct).marginPct).toBeCloseTo(15, 1);
  });
  it("clamps silly inputs", () => {
    expect(whatIfDiscount(e, -5).extraDiscountPct).toBe(0);
    expect(whatIfDiscount(e, 500).price).toBe(0);
  });
});

describe("re-check today's prices", () => {
  const inputs: PriceCheckInput[] = [
    { lineId: 1, itemId: 11, description: "GI pipe 80NB heavy", label: "Pipe GI 80NB", qty: 100, oldRate: 4200, newRate: 4376.4,
      oldDate: "2026-10-28", newDate: "2026-11-29", oldVendorId: 1, newVendorId: 2, newSource: "purchase" },
    { lineId: 2, itemId: 12, description: "Fire pump", label: "Pump", qty: 10, oldRate: 14000, newRate: 13720,
      oldDate: "2026-10-01", newDate: "2026-11-20", oldVendorId: 3, newVendorId: 3, newSource: "purchase" },
  ];
  it("works out change % and rupee impact per line, biggest movers first", () => {
    const d = diffPriceCheck(inputs);
    expect(d[0].lineId).toBe(1);
    expect(d[0].changePct).toBe(4.2);
    expect(d[0].impact).toBe(17_640);
    expect(d[1].changePct).toBe(-2);
    expect(d[1].impact).toBe(-2_800);
    expect(pctChange(0, 100)).toBe(0);
  });
  it("moves total cost and margin, selling price unchanged", () => {
    const r = recheckEstimate(LINES, 0, S, inputs);
    expect(r.before.quoted).toBe(r.after.quoted);
    expect(r.costChange).toBe(14_840);
    expect(r.after.materials).toBe(574_840);
    expect(r.after.marginPct).toBe(27.52);
    expect(r.marginChangePts).toBe(-1.48);
    expect(r.headline).toBe("Pipe GI 80NB up 4.2% and 1 more item changed. Margin 29.0% → 27.5%");
  });
  it("headline when nothing moved", () => {
    expect(priceCheckHeadline([], 18.1, 18.1)).toBe("No cost changes. Margin stays 18.1%");
    const one = diffPriceCheck([{ ...inputs[1] }]);
    expect(priceCheckHeadline(one, 18.1, 18.4)).toBe("Pump down 2.0%. Margin 18.1% → 18.4%");
  });
  it("tells changed lines and movers apart", () => {
    const d = diffPriceCheck([...inputs, { ...inputs[0], lineId: 9, oldRate: 50, newRate: 50, newDate: "2026-11-30" }]);
    expect(movers(d)).toHaveLength(2);
    expect(d.filter(detailChanged)).toHaveLength(3);
  });
  it("round-trips the saved JSON and drops junk", () => {
    const saved = JSON.parse(JSON.stringify(diffPriceCheck(inputs)));
    expect(parseCheckDetails([...saved, null, { lineId: "x" }])).toEqual(diffPriceCheck(inputs));
    expect(parseCheckDetails("nope")).toEqual([]);
  });
  it("labels items by group and size", () => {
    expect(itemLabel({ groupName: "Pipe GI", size: "80NB", name: "GI pipe" })).toBe("Pipe GI 80NB");
    expect(itemLabel({ groupName: null, size: null, name: "Fire pump" })).toBe("Fire pump");
  });
});

describe("estimated vs actual", () => {
  it("gap is actual minus estimated, worst first, unbooked jobs last", () => {
    expect(marginGap(22.5, 15)).toBe(-7.5);
    const rows = sortByGap([{ id: 1, gapPts: 2 }, { id: 2, gapPts: null }, { id: 3, gapPts: -9 }, { id: 4, gapPts: -1 }]);
    expect(rows.map((r) => r.id)).toEqual([3, 4, 1, 2]);
  });
});
