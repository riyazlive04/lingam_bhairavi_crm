import { describe, expect, it } from "vitest";
import {
  approvalAfterChange, approvalBlocks, approvalReasons, costAgeDays, costSnapshot, isCostStale, needsApproval, parseApprovalMode, parseApprovalStatus,
  REFILL_APPROVAL_REASON,
} from "@/lib/pricing";

describe("costSnapshot (rule 10)", () => {
  it("takes date and vendor from the last purchase", () => {
    expect(costSnapshot({ lastPurchaseRate: 2460, lastPurchaseDate: "2026-03-07", lastPurchaseVendorId: 4, listPrice: 2300 }))
      .toEqual({ costRate: 2460, costDate: "2026-03-07", costVendorId: 4, costSource: "purchase" });
  });
  it("falls back to the list price with no date", () => {
    expect(costSnapshot({ lastPurchaseRate: null, lastPurchaseDate: null, lastPurchaseVendorId: null, listPrice: 1600 }))
      .toEqual({ costRate: 1600, costDate: null, costVendorId: null, costSource: "list" });
  });
});

describe("stale prices", () => {
  it("uses 7 days for volatile items and 90 for others", () => {
    expect(costAgeDays("2026-11-18", "2026-11-26")).toBe(8);
    expect(isCostStale("2026-11-18", true, "2026-11-26")).toBe(true);
    expect(isCostStale("2026-11-19", true, "2026-11-26")).toBe(false);
    expect(isCostStale("2026-11-18", false, "2026-11-26")).toBe(false);
    expect(isCostStale("2026-08-27", false, "2026-11-26")).toBe(true);
  });
  it("never flags an undated cost", () => {
    expect(isCostStale(null, true, "2026-11-26")).toBe(false);
  });
});

describe("approval needed (rule 11)", () => {
  const healthy = [{ qty: 10, supplyRate: 140, erectionRate: 20, costRate: 100 }];
  const low = [{ qty: 10, supplyRate: 110, costRate: 100 }];
  const below = [{ qty: 10, supplyRate: 90, costRate: 100 }];
  const opts = { mode: "below_margin" as const, minMarginPct: 15 };
  it("off never needs approval, all always does", () => {
    expect(needsApproval(below, { ...opts, mode: "off" })).toBe(false);
    expect(needsApproval(healthy, { ...opts, mode: "all" })).toBe(true);
  });
  it("below_margin flags lines below cost or under the minimum", () => {
    expect(approvalReasons(healthy, opts)).toEqual([]);
    expect(approvalReasons(low, opts)[0]).toMatch(/under the 15% minimum margin/);
    expect(approvalReasons(below, opts)[0]).toMatch(/below cost/);
  });
  it("ignores zero-qty lines and lines without a cost", () => {
    expect(needsApproval([{ qty: 0, supplyRate: 1, costRate: 100 }, { qty: 5, supplyRate: 10, costRate: 0 }], opts)).toBe(false);
  });
  it("a quantified line with no supply or erection price needs approval (unmatched BOQ row at 0)", () => {
    expect(approvalReasons([...healthy, { qty: 120, supplyRate: 0, erectionRate: 0, costRate: 0 }], opts)).toEqual(["1 line has no price (0.00)"]);
    expect(needsApproval([{ qty: 2, supplyRate: 0, erectionRate: 500, costRate: 0 }], opts)).toBe(false); // erection-only line is priced
    expect(needsApproval([{ qty: 0, supplyRate: 0, costRate: 0 }], opts)).toBe(false);
  });
  it("a big discount can push the whole quote under the minimum", () => {
    expect(needsApproval(healthy, { ...opts, discountPct: 20 })).toBe(true);
  });
  it("defaults the mode to below_margin", () => {
    expect(parseApprovalMode(undefined)).toBe("below_margin");
    expect(parseApprovalMode("all")).toBe("all");
    expect(parseApprovalMode("junk")).toBe("below_margin");
  });
});

describe("approval transitions", () => {
  it("blocks sending until approved when needed", () => {
    expect(approvalBlocks(true, "not_required")).toBe(true);
    expect(approvalBlocks(true, "pending")).toBe(true);
    expect(approvalBlocks(true, "approved")).toBe(false);
    // the owner's requested changes block sending until the team sends it back, even when prices are fine now
    expect(approvalBlocks(false, "rejected")).toBe(true);
    expect(approvalBlocks(false, "changes_requested")).toBe(true);
    expect(approvalBlocks(false, "not_required")).toBe(false);
  });
  it("reads the older 'rejected' value as changes requested", () => {
    expect(parseApprovalStatus("rejected")).toBe("changes_requested");
    expect(parseApprovalStatus("changes_requested")).toBe("changes_requested");
    expect(parseApprovalStatus("junk")).toBe("not_required");
  });
  it("editing an approved quote resets it to pending, or clears it when no longer needed", () => {
    expect(approvalAfterChange("approved", true)).toBe("pending");
    expect(approvalAfterChange("approved", false)).toBe("not_required");
    expect(approvalAfterChange("pending", true)).toBe("pending");
    // changes requested stays open until the team presses "Send back for approval"
    expect(approvalAfterChange("rejected", true)).toBe("changes_requested");
    expect(approvalAfterChange("changes_requested", false)).toBe("changes_requested");
    expect(approvalAfterChange("not_required", true)).toBe("not_required");
  });
});

describe("isLineCostStale (REQ-046)", async () => {
  const { isLineCostStale } = await import("@/lib/pricing");
  it("a list price on a fast-moving item is stale; on a normal item it is not", () => {
    expect(isLineCostStale("list", null, true, "2026-12-07")).toBe(true);
    expect(isLineCostStale("list", null, false, "2026-12-07")).toBe(false);
  });
  it("purchase costs use the 7 / 90 day windows; manual prices are never stale", () => {
    expect(isLineCostStale("purchase", "2026-11-29", true, "2026-12-07")).toBe(true);
    expect(isLineCostStale("purchase", "2026-11-29", false, "2026-12-07")).toBe(false);
    expect(isLineCostStale("manual", "2025-01-01", true, "2026-12-07")).toBe(false);
  });
});

describe("refill quotations always need the owner", () => {
  const healthy = [{ qty: 10, supplyRate: 200, costRate: 100 }];
  it("adds the refill reason in every mode, even for small or healthy quotes", () => {
    expect(approvalReasons(healthy, { mode: "below_margin", minMarginPct: 15 })).toEqual([]);
    expect(approvalReasons(healthy, { mode: "below_margin", minMarginPct: 15, refill: true })).toEqual([REFILL_APPROVAL_REASON]);
    expect(approvalReasons(healthy, { mode: "off", minMarginPct: 15, refill: true })).toEqual([REFILL_APPROVAL_REASON]);
    expect(approvalReasons(healthy, { mode: "below_margin", minMarginPct: 15, noApprovalBelow: 1e9, refill: true })).toEqual([REFILL_APPROVAL_REASON]);
    const low = approvalReasons([{ qty: 1, supplyRate: 90, costRate: 100 }], { mode: "below_margin", minMarginPct: 15, refill: true });
    expect(low[0]).toBe(REFILL_APPROVAL_REASON);
    expect(low).toContain("1 line is priced below cost");
  });
});
