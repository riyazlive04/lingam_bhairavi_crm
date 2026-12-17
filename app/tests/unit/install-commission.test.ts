import { describe, expect, it } from "vitest";
import { INSTALL_LINES, INSTALL_SECTION, isInstallSection, missingInstallLines } from "@/lib/install-commission";
import { approvalReasons, computeQuoteTotals, linePriceWarning } from "@/lib/pricing";
import { groupBySection, splitSection } from "@/lib/quotations";

describe("installation and commissioning lines (REQ-121)", () => {
  it("offers painting, cabling, testing and commissioning, manpower and transport", () => {
    const text = INSTALL_LINES.map((l) => l.description.toLowerCase()).join(" | ");
    for (const word of ["painting", "cabling", "testing and commissioning", "manpower", "transport"]) expect(text).toContain(word);
    for (const l of INSTALL_LINES) expect(l.uom).toBeTruthy();
  });

  it("recognises the section whatever the case or spacing", () => {
    expect(isInstallSection(INSTALL_SECTION)).toBe(true);
    expect(isInstallSection("  installation   and commissioning ")).toBe(true);
    expect(isInstallSection("A - Pump Room")).toBe(false);
    expect(isInstallSection(null)).toBe(false);
  });

  it("adds every ready line once, and nothing the second time", () => {
    expect(missingInstallLines([])).toHaveLength(INSTALL_LINES.length);
    const after = INSTALL_LINES.map((l) => ({ section: INSTALL_SECTION, description: l.description }));
    expect(missingInstallLines(after)).toEqual([]);
    // a line removed by the user comes back; the same text in another section does not count
    const partial = [
      ...after.slice(1),
      { section: "B - Hydrant", description: INSTALL_LINES[0].description },
    ];
    expect(missingInstallLines(partial)).toEqual([INSTALL_LINES[0]]);
    expect(missingInstallLines([{ section: INSTALL_SECTION.toUpperCase(), description: ` ${INSTALL_LINES[2].description.toUpperCase()} ` }]))
      .not.toContainEqual(INSTALL_LINES[2]);
  });

  it("prints as its own section, with no letter code", () => {
    const lines = [
      { section: "A - Pump Room", id: 1 },
      { section: INSTALL_SECTION, id: 2 },
      { section: INSTALL_SECTION, id: 3 },
    ];
    const groups = groupBySection(lines);
    expect(groups.map((g) => g.section)).toEqual(["A - Pump Room", INSTALL_SECTION]);
    expect(groups[1].lines).toHaveLength(2);
    expect(splitSection(INSTALL_SECTION)).toEqual({ code: "", title: INSTALL_SECTION });
  });

  it("a service line priced under erection counts in the erection total and needs no buying cost", () => {
    const material = { qty: 10, supplyRate: 140, erectionRate: 20, costRate: 100 };
    const service = { qty: 1, supplyRate: 0, erectionRate: 25000, costRate: 0 };
    const t = computeQuoteTotals([material, service], 0, 18);
    expect(t.supply).toBe(1400);
    expect(t.erection).toBe(200 + 25000);
    expect(t.cost).toBe(1000); // material margin is unchanged by the service line
    expect(linePriceWarning(service, 15)).toBeNull();
    expect(approvalReasons([material, service], { mode: "below_margin", minMarginPct: 15 })).toEqual([]);
  });

  it("an unpriced service line with a quantity is still caught for approval", () => {
    const unpriced = { qty: 1, supplyRate: 0, erectionRate: 0, costRate: 0 };
    expect(approvalReasons([unpriced], { mode: "below_margin", minMarginPct: 15 })[0]).toMatch(/no price/);
  });
});
