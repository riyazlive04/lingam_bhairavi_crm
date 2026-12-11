/** v5 price controls: pure rules, checked against the Quotation Reference Pack's sample hydrant project (pages 4 to 6). */
import { describe, expect, it } from "vitest";
import {
  checkFloors, coveredDiscount, creditCheck, discountCovered, floorBlockReasons, isQuoteLocked, lineFloorRate, projectFloor,
  requiredTier, resolveFloorPct, tierCovers,
} from "@/lib/price-controls";
import { DEFAULT_DISCOUNT_TIERS } from "@/lib/pricing";

// [cost, quote, floor %] per package line (qty 1), sample figures from the pack
const SAMPLE: [number, number, number][] = [
  [100000, 115000, 8], [30000, 39000, 18], [20000, 25000, 15], [15000, 19500, 18], [10000, 12500, 15],
  [100000, 118000, 10], [30000, 39000, 20], [40000, 58000, 30], [10000, 15000, 30],
];
const lines = SAMPLE.map(([cost, quote, floor]) => ({ qty: 1, supplyRate: quote, erectionRate: 0, costRate: cost, lineFloor: lineFloorRate(cost, floor) }));
const at = (discountPct: number) => checkFloors(lines, { discountPct, fixedOverhead: 20000, targetMarginPct: 12 });

describe("floors", () => {
  it("line floor = cost x (1 + floor%), item override first, else category", () => {
    expect(lineFloorRate(100000, 8)).toBe(108000);
    expect(lineFloorRate(30000, 18)).toBe(35400);
    expect(lineFloorRate(0, 10)).toBeNull();
    expect(lineFloorRate(100, null)).toBeNull();
    expect(resolveFloorPct(12, 8)).toBe(12);
    expect(resolveFloorPct(null, 8)).toBe(8);
    expect(resolveFloorPct(0, 8)).toBe(0);
    expect(resolveFloorPct(null, null)).toBeNull();
  });

  it("project floor = fully loaded cost / (1 - target margin)", () => {
    expect(projectFloor(355000, 20000, 12)).toBeCloseTo(426136.36, 2);
    expect(projectFloor(0, 0, 12)).toBeNull();
    expect(projectFloor(100, 0, 100)).toBeNull();
  });

  it("sample quote: 441,000, item floors sum to 406,600, max discount 3.37%", () => {
    const c = at(0);
    expect(c.initialPrice).toBe(441000);
    expect(c.totalCost).toBe(355000);
    expect(c.fullyLoadedCost).toBe(375000);
    expect(c.sumLineFloors).toBe(406600);
    expect(c.profit).toBe(66000);
    expect(c.maxDiscountPct).toBe(3.37);
    expect(c.ok).toBe(true);
  });

  it.each([[0, 441000, 66000, true], [2, 432180, 57180, true], [3, 427770, 52770, true], [4, 423360, 48360, false], [5, 418950, 43950, false], [8, 405720, 30720, false], [10, 396900, 21900, false]])(
    "negotiation calculator: %s%% -> %s, profit %s, pass %s", (d, price, profit, pass) => {
      const c = at(d);
      expect(c.finalPrice).toBe(price);
      expect(c.profit).toBe(profit);
      expect(c.ok).toBe(pass);
      expect(c.belowProjectFloor).toBe(!pass);
    });

  it("a single line under its floor blocks even when the project floor passes", () => {
    const ls = [{ qty: 2, supplyRate: 100, costRate: 50, lineFloor: 120 }, { qty: 10, supplyRate: 1000, costRate: 100, lineFloor: 110 }];
    const c = checkFloors(ls, { discountPct: 0, fixedOverhead: 0, targetMarginPct: 12 });
    expect(c.belowProjectFloor).toBe(false);
    expect(c.linesBelowFloor).toEqual([0]);
    expect(c.ok).toBe(false);
  });

  it("block reasons carry no amounts (safe for sales)", () => {
    const r = floorBlockReasons(at(4));
    expect(r).toEqual(["The total is below the minimum allowed price for this project"]);
    expect(r.join(" ")).not.toMatch(/\d{3}/);
    expect(floorBlockReasons({ belowProjectFloor: false, linesBelowFloor: [1, 2] })[0]).toBe("2 lines are below the minimum allowed price");
  });
});

describe("discount authority", () => {
  const t = DEFAULT_DISCOUNT_TIERS;
  it("bands: 0 none, <=2 sales, <=4 operations, <=6 owner, above blocked", () => {
    expect(requiredTier(0, t, true)).toBe("none");
    expect(requiredTier(2, t, true)).toBe("sales");
    expect(requiredTier(3, t, true)).toBe("operations");
    expect(requiredTier(4, t, true)).toBe("operations");
    expect(requiredTier(5.5, t, true)).toBe("owner");
    expect(requiredTier(6, t, true)).toBe("owner");
    expect(requiredTier(7, t, true)).toBe("blocked");
  });
  it("kill-switch moves the sales band to operations", () => {
    expect(requiredTier(1, t, false)).toBe("operations");
  });
  it("tier coverage", () => {
    expect(tierCovers("sales", "sales")).toBe(true);
    expect(tierCovers("sales", "operations")).toBe(false);
    expect(tierCovers("operations", "operations")).toBe(true);
    expect(tierCovers("operations", "owner")).toBe(false);
    expect(tierCovers("owner", "owner")).toBe(true);
    expect(tierCovers(null, "sales")).toBe(false);
  });
  it("only approved or auto negotiations cover a discount", () => {
    const negs = [{ discountPct: 5, status: "rejected" }, { discountPct: 3, status: "approved" }, { discountPct: 4, status: "pending" }, { discountPct: 1, status: "auto" }];
    expect(coveredDiscount(negs)).toBe(3);
    expect(discountCovered(3, negs)).toBe(true);
    expect(discountCovered(3.5, negs)).toBe(false);
    expect(discountCovered(0, [])).toBe(true);
  });
});

describe("locking and credit", () => {
  it("a sent or issued quote is locked", () => {
    expect(isQuoteLocked({ status: "draft", issuedAt: null })).toBe(false);
    expect(isQuoteLocked({ status: "draft", issuedAt: new Date() })).toBe(true);
    expect(isQuoteLocked({ status: "sent" })).toBe(true);
    expect(isQuoteLocked({ status: "negotiation", issuedAt: null })).toBe(true);
  });
  it("credit limit 0 means no limit; exposure = net due + order", () => {
    expect(creditCheck(0, 1e9, 1e9).over).toBe(false);
    const c = creditCheck(500000, 200000, 350000);
    expect(c).toMatchObject({ exposure: 550000, over: true, overBy: 50000 });
    expect(creditCheck(500000, -10000, 400000).over).toBe(false);
  });
});
