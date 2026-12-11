import { describe, expect, it } from "vitest";
import { allocateLandedCost, allocatePaise, effectiveCost, extrasTotal } from "@/lib/landed-cost";

const paise = (xs: number[]) => xs.reduce((s, x) => s + Math.round(x * 100), 0);

describe("allocatePaise", () => {
  it("splits pro rata and sums exactly to the paisa", () => {
    const a = allocatePaise(100, [1, 1, 1]);
    expect(paise(a)).toBe(10000);
    expect(a).toEqual([33.34, 33.33, 33.33]);
  });
  it("gives the leftover paise to the largest remainders", () => {
    // 10 paise over weights 3:3:4 -> 3, 3, 4
    expect(allocatePaise(0.1, [3, 3, 4])).toEqual([0.03, 0.03, 0.04]);
    // 0.05 over 1:1 -> 0.03, 0.02 (tie to the earlier line)
    expect(allocatePaise(0.05, [1, 1])).toEqual([0.03, 0.02]);
  });
  it("sums exactly for awkward totals and weights", () => {
    for (const total of [0.01, 1234.57, 999.99, 7.77]) {
      const w = [12345.67, 0.01, 333.33, 98765.43, 1];
      expect(paise(allocatePaise(total, w))).toBe(Math.round(total * 100));
    }
  });
  it("zero total gives zeros; zero weights split evenly; empty is empty", () => {
    expect(allocatePaise(0, [5, 10])).toEqual([0, 0]);
    expect(allocatePaise(1, [0, 0, 0])).toEqual([0.34, 0.33, 0.33]);
    expect(allocatePaise(10, [])).toEqual([]);
  });
});

describe("allocateLandedCost", () => {
  it("adds freight, handling and non-recoverable tax by line value", () => {
    // values 10x100 = 1000 and 5x600 = 3000 (1:3); extras 200 -> 50 and 150
    const r = allocateLandedCost([{ qty: 10, rate: 100 }, { qty: 5, rate: 600 }], { freight: 120, handling: 50, nonRecoverableTax: 30 });
    expect(r.map((x) => x.allocated)).toEqual([50, 150]);
    expect(r.map((x) => x.landedUnitCost)).toEqual([105, 630]);
    expect(r.map((x) => x.landedAmount)).toEqual([1050, 3150]);
  });
  it("with no extras the landed cost is the purchase rate", () => {
    const r = allocateLandedCost([{ qty: 3, rate: 99.99 }, { qty: 7, rate: 12.5 }], {});
    expect(r.map((x) => x.allocated)).toEqual([0, 0]);
    expect(r.map((x) => x.landedUnitCost)).toEqual([99.99, 12.5]);
  });
  it("rounds unit cost to paise while line allocations sum exactly", () => {
    const lines = [{ qty: 3, rate: 10 }, { qty: 7, rate: 10 }, { qty: 11, rate: 10 }];
    const r = allocateLandedCost(lines, { freight: 100 });
    expect(paise(r.map((x) => x.allocated))).toBe(10000);
    for (const x of r) expect(Math.abs(x.landedUnitCost * 100 - Math.round(x.landedUnitCost * 100))).toBeLessThan(1e-6);
    expect(r[0].landedUnitCost).toBe(14.76); // 30 + 14.29 = 44.29 / 3
  });
  it("ignores negative add-ons", () => {
    expect(extrasTotal({ freight: -50, handling: 20, nonRecoverableTax: null })).toBe(20);
  });
});

describe("effectiveCost", () => {
  it("prefers landed cost, then rule 1", () => {
    expect(effectiveCost({ landedCost: 105, lastPurchaseRate: 100, listPrice: 90 })).toBe(105);
    expect(effectiveCost({ landedCost: null, lastPurchaseRate: 100, listPrice: 90 })).toBe(100);
    expect(effectiveCost({ landedCost: 0, lastPurchaseRate: null, listPrice: 90 })).toBe(90);
    expect(effectiveCost({})).toBe(0);
  });
});
