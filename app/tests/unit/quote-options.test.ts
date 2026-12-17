import { describe, expect, it } from "vitest";
import { isLumpSumUom, lumpSumQty, normalizeUom, uomLabel } from "@/lib/units";
import { cleanSections, groupOptions, lumpSumView, replacedGroupName, unappliedDiscount } from "@/lib/quote-options";
import { guessLostCategory, lostCategoryLabel, parseLostCategory } from "@/lib/lost-reasons";

describe("lump-sum unit", () => {
  it("reads every spelling as LS and prints Lump sum with quantity 1", () => {
    for (const u of ["LS", "ls", "L.S.", "L. S", "Lump sum", "lumpsum", "Lump-Sum"]) expect(normalizeUom(u)).toBe("LS");
    expect(normalizeUom("Rmt")).toBe("Rmt");
    expect(normalizeUom("  ")).toBe("Nos");
    expect(uomLabel("LS")).toBe("Lump sum");
    expect(uomLabel("Nos")).toBe("Nos");
    expect(isLumpSumUom("Lot")).toBe(false);
    expect(lumpSumQty("LS", 4)).toBe(1);
    expect(lumpSumQty("LS", 0)).toBe(0);
    expect(lumpSumQty("Nos", 4)).toBe(4);
  });
});

describe("quote options", () => {
  it("lump-sum view covers the whole quote or chosen sections", () => {
    const v = lumpSumView({ lumpSum: false, lumpSumSections: [" A - Pumps ", "B"] });
    expect([v.whole, v.isSection("A - Pumps"), v.isSection("C"), v.any]).toEqual([false, true, false, true]);
    expect(lumpSumView({ lumpSum: true, lumpSumSections: [] }).isSection("anything")).toBe(true);
    expect(cleanSections(["a", "a", " ", 3, "b"])).toEqual(["a", "b"]);
  });
  it("groups options with their own subtotal and skips zero quantities", () => {
    const g = groupOptions([
      { optionGroup: "Option B", replacesSection: "B", qty: 2, supplyRate: 100, erectionRate: 10 },
      { optionGroup: "Option B", replacesSection: "B", qty: 0, supplyRate: 999, erectionRate: 0 },
      { optionGroup: "Option C", replacesSection: null, qty: 1, supplyRate: 50, erectionRate: 0 },
    ]);
    expect(g.map((x) => [x.group, x.replacesSection, x.lines.length, x.total])).toEqual([["Option B", "B", 1, 220], ["Option C", null, 1, 50]]);
    expect(replacedGroupName("B - Piping")).toBe("Original: B - Piping");
  });
  it("finds a discount approved after the quote was issued", () => {
    const negs = [{ id: 1, status: "approved", discountPct: 3 }, { id: 2, status: "approved", discountPct: 5 }, { id: 3, status: "pending", discountPct: 8 }];
    expect(unappliedDiscount({ status: "sent", discountPct: 0 }, negs)).toBe(5);
    expect(unappliedDiscount({ status: "sent", discountPct: 5 }, negs)).toBeNull();
    expect(unappliedDiscount({ status: "draft", issuedAt: null, discountPct: 0 }, negs)).toBeNull(); // a draft applies it at once
    expect(unappliedDiscount({ status: "negotiation", discountPct: 0 }, [{ id: 4, status: "rejected", discountPct: 5 }])).toBeNull();
  });
});

describe("lost categories", () => {
  it("parses, labels legacy records as Other and guesses demo categories", () => {
    expect(parseLostCategory("price_cost")).toBe("price_cost");
    expect(parseLostCategory("cheap")).toBeNull();
    expect(lostCategoryLabel(null)).toBe("Other");
    expect(lostCategoryLabel("project_dropped")).toBe("Project dropped");
    expect(guessLostCategory("Price higher than competitor by ~8%")).toBe("price_cost");
    expect(guessLostCategory("Project deferred by client")).toBe("project_dropped");
    expect(guessLostCategory(null)).toBeNull();
  });
});
