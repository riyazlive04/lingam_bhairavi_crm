import { describe, expect, it } from "vitest";
import { approvalReasons } from "@/lib/pricing";

describe("v6 no approval below an amount", () => {
  const cheap = [{ qty: 1, supplyRate: 500, erectionRate: 0, costRate: 600 }]; // below cost, small
  it("small quotations skip approval even when below margin", () => {
    expect(approvalReasons(cheap, { mode: "below_margin", minMarginPct: 15, gstPct: 18, noApprovalBelow: 10000 })).toEqual([]);
    expect(approvalReasons(cheap, { mode: "all", minMarginPct: 15, gstPct: 18, noApprovalBelow: 10000 })).toEqual([]);
  });
  it("larger quotations and unpriced lines still need approval", () => {
    expect(approvalReasons(cheap, { mode: "below_margin", minMarginPct: 15, gstPct: 18, noApprovalBelow: 100 }).length).toBeGreaterThan(0);
    expect(approvalReasons([{ qty: 1, supplyRate: 0, erectionRate: 0 }], { mode: "all", minMarginPct: 15, noApprovalBelow: 10000 }).length).toBeGreaterThan(0);
    expect(approvalReasons(cheap, { mode: "below_margin", minMarginPct: 15, gstPct: 18 }).length).toBeGreaterThan(0);
  });
});
