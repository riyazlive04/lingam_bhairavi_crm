import { describe, expect, it } from "vitest";
import { changeValue, diffFields, fieldLabel, hasChanges, parseChanges, readableChanges, visibleChanges } from "@/lib/audit-diff";

describe("diffFields", () => {
  type Q = { discountPct: number; projectName: string | null; validUntil: string | null; markupPct: number };
  const before: Q = { discountPct: 2, projectName: "Hydrant system", validUntil: "2026-12-20", markupPct: 40 };

  it("records only the fields that changed, as [before, after]", () => {
    const c = diffFields<Q>(before, { ...before, discountPct: 4, projectName: "Hydrant system, phase 2" }, ["discountPct", "projectName", "validUntil", "markupPct"]);
    expect(c).toEqual({ discountPct: [2, 4], projectName: ["Hydrant system", "Hydrant system, phase 2"] });
  });
  it("ignores keys the update did not touch, and treats null, undefined and '' alike", () => {
    expect(diffFields<Q>(before, { discountPct: 2 }, ["discountPct", "projectName"])).toEqual({});
    expect(diffFields({ a: null as string | null }, { a: "" }, ["a"])).toEqual({});
  });
  it("does not count 2 vs '2' or equal dates as a change", () => {
    expect(diffFields({ n: 2 as number | string }, { n: "2" }, ["n"])).toEqual({});
    const d = new Date("2026-12-01T10:00:00Z");
    expect(diffFields({ at: d }, { at: new Date(d.getTime()) }, ["at"])).toEqual({});
  });
  it("works with no before (create)", () => {
    expect(diffFields<Q>(null, { discountPct: 3 }, ["discountPct"])).toEqual({ discountPct: [null, 3] });
  });
});

describe("reading and showing changes", () => {
  it("parseChanges keeps only [before, after] pairs", () => {
    expect(parseChanges({ a: [1, 2], b: "x", c: [1] })).toEqual({ a: [1, 2] });
    expect(parseChanges(null)).toBeNull();
    expect(parseChanges([1, 2])).toBeNull();
    expect(hasChanges({})).toBe(false);
  });
  it("visibleChanges drops cost fields for roles without buying cost", () => {
    const c = { discountPct: [2, 4] as [number, number], markupPct: [40, 35] as [number, number], costTotal: [100, 90] as [number, number] };
    expect(visibleChanges(c, true)).toEqual(c);
    expect(visibleChanges(c, false)).toEqual({ discountPct: [2, 4] });
    expect(visibleChanges({ costTotal: [1, 2] }, false)).toBeNull();
  });
  it("labels and values read naturally", () => {
    expect(fieldLabel("lostVerificationStatus")).toBe("Lost verification status");
    expect(fieldLabel("discountPct")).toBe("Discount pct");
    expect(fieldLabel("leadOfId")).toBe("Lead of");
    expect(fieldLabel("ownerId")).toBe("Owner");
  });
  it("shows names for person fields and labels for lead type", () => {
    const names = new Map([[4, "Mahalakshmi"], [2, "Priya"]]);
    expect(readableChanges({ leadOfId: [4, 2], ownerId: [null, 9], leadType: ["introduction", "enquiry"], city: ["Hosur", "Krishnagiri"] }, names)).toEqual({
      leadOfId: ["Mahalakshmi", "Priya"], ownerId: [null, "User 9"], leadType: ["Introduction", "Enquiry"], city: ["Hosur", "Krishnagiri"],
    });
    expect(changeValue(null)).toBe("(empty)");
    expect(changeValue(2.456)).toBe("2.46");
    expect(changeValue(true)).toBe("Yes");
  });
});
