import { describe, expect, it } from "vitest";
import { CADENCE_DAYS, cadenceDates, isIndependentRole, isPlannedFollowUp, slotState } from "@/lib/follow-up-cadence";
import { discountFlags, lossRateFlag } from "@/lib/agents/control";

describe("follow-up cadence", () => {
  it("plans day 1, 5 and 15 after the issue date", () => {
    expect(CADENCE_DAYS).toEqual([1, 5, 15]);
    expect(cadenceDates("2026-12-02")).toEqual([
      { dayOffset: 1, date: "2026-12-03" },
      { dayOffset: 5, date: "2026-12-07" },
      { dayOffset: 15, date: "2026-12-17" },
    ]);
  });
  it("crosses month and year ends", () => {
    expect(cadenceDates("2026-12-28").map((s) => s.date)).toEqual(["2026-12-29", "2027-01-02", "2027-01-12"]);
  });
  it("a slot is planned until an outcome or a note is recorded", () => {
    expect(isPlannedFollowUp({ outcome: null, notes: null })).toBe(true);
    expect(isPlannedFollowUp({ outcome: null, notes: "" })).toBe(true);
    expect(isPlannedFollowUp({ outcome: "positive", notes: null })).toBe(false);
    expect(isPlannedFollowUp({ outcome: null, notes: "Left a message" })).toBe(false);
  });
  it("slot state against today", () => {
    const open = { outcome: null, notes: null };
    expect(slotState({ ...open, date: "2026-12-10" }, "2026-12-11")).toBe("overdue");
    expect(slotState({ ...open, date: "2026-12-11" }, "2026-12-11")).toBe("due");
    expect(slotState({ ...open, date: "2026-12-12" }, "2026-12-11")).toBe("upcoming");
    expect(slotState({ outcome: "neutral", notes: null, date: "2026-12-01" }, "2026-12-11")).toBe("done");
  });
  it("only coordinator, operations and the owner record independent calls", () => {
    expect(isIndependentRole("coordinator")).toBe(true);
    expect(isIndependentRole("operations")).toBe(true);
    expect(isIndependentRole("admin")).toBe(true);
    expect(isIndependentRole("sales")).toBe(false);
    expect(isIndependentRole("accounts")).toBe(false);
  });
});

describe("discount & loss watch rules", () => {
  it("flags repeated or large discounts", () => {
    expect(discountFlags({ requests: 1, maxAskedPct: 2, appliedPct: 2 }, 3, 6)).toEqual([]);
    expect(discountFlags({ requests: 3, maxAskedPct: 3, appliedPct: 2 }, 3, 6)).toEqual(["3 discount requests"]);
    expect(discountFlags({ requests: 0, maxAskedPct: 0, appliedPct: 8 }, 3, 6)).toEqual(["8% discount applied"]);
    expect(discountFlags({ requests: 1, maxAskedPct: 10, appliedPct: 2 }, 3, 6)).toEqual(["10% discount asked"]);
  });
  it("flags a high loss rate only with enough closes", () => {
    expect(lossRateFlag(1, 4, 60, 5)).toEqual({ flag: true, rate: 80 });
    expect(lossRateFlag(0, 3, 60, 5).flag).toBe(false);
    expect(lossRateFlag(3, 2, 60, 5).flag).toBe(false);
    expect(lossRateFlag(0, 0, 60, 5)).toEqual({ flag: false, rate: null });
  });
});
