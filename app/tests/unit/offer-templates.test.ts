import { describe, expect, it } from "vitest";
import {
  DEFAULT_OFFER_TEMPLATES, STANDARD_REFILL_ROWS, amcComparisonRows, amcTierLabel, amcTotal, applySelection, customerContactLine,
  defaultAmcOptions, nextTechBoqStatus, offerTemplate, parseOfferTemplateOverrides, parseOfferType, refillTotals, resolveBrand,
  resolveOfferTerms, techBoqBlocksIssue, toCustomerLine,
} from "@/lib/offer-templates";
import { canApproveTechBoq, canRead, canReadTechBoq, canSeeSellingValues } from "@/lib/rbac";

describe("offer types and brand", () => {
  it("parses offer types with a standard fallback", () => {
    expect(parseOfferType("fire_alarm")).toBe("fire_alarm");
    expect(parseOfferType("extinguisher")).toBe("extinguisher");
    expect(parseOfferType("bogus")).toBe("standard");
    expect(parseOfferType(null)).toBe("standard");
  });
  it("prints the quotation brand, else the settings brand, else the company name", () => {
    expect(resolveBrand("Own Brand", { brand: "Chakraa Fire", name: "LBE" })).toBe("Own Brand");
    expect(resolveBrand("  ", { brand: "Chakraa Fire", name: "LBE" })).toBe("Chakraa Fire");
    expect(resolveBrand(null, { brand: "", name: "LBE" })).toBe("LBE");
  });
  it("uses the techno-commercial titles and standard terms (payment, delivery, warranty, validity, GST, exclusions)", () => {
    expect(DEFAULT_OFFER_TEMPLATES.fire_alarm.title).toBe("Fire Alarm | Techno-commercial offer");
    expect(DEFAULT_OFFER_TEMPLATES.extinguisher.title).toBe("Extinguisher | Techno-commercial offer");
    for (const t of Object.values(DEFAULT_OFFER_TEMPLATES)) {
      const all = t.terms.join(" ").toLowerCase();
      for (const word of ["payment", "delivery", "warranty", "valid", "gst", "exclusions"]) expect(all).toContain(word);
    }
  });
});

describe("terms resolution and settings overrides", () => {
  const company = "Default term one\nDefault term two";
  it("standard quotes print their own terms or the company default", () => {
    const template = DEFAULT_OFFER_TEMPLATES.standard;
    expect(resolveOfferTerms({ offerType: "standard", quoteTerms: "1. Own term", companyTerms: company, template })).toEqual(["Own term"]);
    expect(resolveOfferTerms({ offerType: "standard", quoteTerms: "", companyTerms: company, template })).toEqual(["Default term one", "Default term two"]);
  });
  it("FA / FE offers print template terms unless the quote's terms were edited", () => {
    const template = DEFAULT_OFFER_TEMPLATES.fire_alarm;
    expect(resolveOfferTerms({ offerType: "fire_alarm", quoteTerms: company, companyTerms: company, template })).toEqual(template.terms);
    expect(resolveOfferTerms({ offerType: "fire_alarm", quoteTerms: null, companyTerms: company, template })).toEqual(template.terms);
    expect(resolveOfferTerms({ offerType: "fire_alarm", quoteTerms: "Special term", companyTerms: company, template })).toEqual(["Special term"]);
  });
  it("admin overrides replace terms and AMC fees, ignoring bad input", () => {
    const o = parseOfferTemplateOverrides({
      extinguisher: { terms: "A\n\n2) B", amcAnnualFees: [1, 2, 3] },
      fire_alarm: { amcAnnualFees: [1, -2, 3] },
      junk: { terms: "x" },
    });
    expect(o.extinguisher).toEqual({ terms: ["A", "B"], amcAnnualFees: [1, 2, 3] });
    expect(o.fire_alarm).toBeUndefined();
    expect(offerTemplate("extinguisher", o).terms).toEqual(["A", "B"]);
    expect(offerTemplate("fire_alarm", o).terms).toEqual(DEFAULT_OFFER_TEMPLATES.fire_alarm.terms);
    expect(defaultAmcOptions("extinguisher", o).map((r) => r.annualFee)).toEqual([1, 2, 3]);
    expect(parseOfferTemplateOverrides("nonsense")).toEqual({});
  });
});

describe("Annexure B: AMC options", () => {
  it("defaults match the templates (FA 48/46/44k, FE 90/87/84k; 2/4/12 visits)", () => {
    const fa = defaultAmcOptions("fire_alarm");
    expect(fa.map((o) => [o.termYears, o.annualFee, o.total, o.visitsPerYear])).toEqual([[1, 48000, 48000, 2], [2, 46000, 92000, 4], [3, 44000, 132000, 12]]);
    const fe = defaultAmcOptions("extinguisher");
    expect(fe.map((o) => o.total)).toEqual([90000, 174000, 252000]);
    expect(fe.every((o) => !o.selected)).toBe(true);
  });
  it("prints the comparison rows worded as in the template", () => {
    const rows = amcComparisonRows(defaultAmcOptions("fire_alarm"));
    const by = Object.fromEntries(rows.map((r) => [r.feature, r.values]));
    expect(by["Scheduled visits"]).toEqual(["2/year*", "4/year*", "12/year*"]);
    expect(by["QR asset register"]).toEqual(["Optional", "Included", "Included"]);
    expect(by["Staff demonstration"]).toEqual(["Optional", "Annual", "Annual"]);
    expect(by["Priority support"]).toEqual(["Standard", "Standard", "Priority"]);
    expect(amcTierLabel(2)).toBe("Professional / 2 yrs");
    expect(amcTotal(46000, 2)).toBe(92000);
  });
  it("keeps at most one option selected; choosing it again clears it", () => {
    let opts = [{ id: 1, selected: false }, { id: 2, selected: true }, { id: 3, selected: false }];
    opts = applySelection(opts, 3);
    expect(opts.filter((o) => o.selected).map((o) => o.id)).toEqual([3]);
    opts = applySelection(opts, 3);
    expect(opts.some((o) => o.selected)).toBe(false);
  });
});

describe("Annexure C: refill schedule", () => {
  it("has the FE template's typical rows and rates", () => {
    expect(STANDARD_REFILL_ROWS).toHaveLength(8);
    expect(STANDARD_REFILL_ROWS.find((r) => r.extinguisherType === "CO2" && r.capacity === "4.5 kg")?.refillRate).toBe(850);
  });
  it("totals refill plus HPT on its own (the template's 100-unit sample is 75,000)", () => {
    const qtys = [10, 20, 40, 5, 10, 5, 5, 5];
    const rows = STANDARD_REFILL_ROWS.map((r, i) => ({ ...r, qty: qtys[i] }));
    expect(refillTotals(rows)).toEqual({ qty: 100, refill: 75000, hpt: 0, total: 75000 });
    expect(refillTotals([{ qty: 2, refillRate: 100, hptRate: 50 }]).total).toBe(300);
  });
});

describe("technical BOQ", () => {
  const line = (over: Partial<{ description: string; qty: number; uom: string; specToConfirm: boolean }> = {}) =>
    ({ description: "MS pipe", qty: 100, uom: "m", specToConfirm: false, ...over });
  it("flagging a line makes it pending; no flags means not required", () => {
    expect(nextTechBoqStatus("not_required", [line()], [line({ specToConfirm: true })])).toBe("pending");
    expect(nextTechBoqStatus("approved", [line({ specToConfirm: true })], [line()])).toBe("not_required");
  });
  it("keeps the engineer's decision while the technical BOQ is unchanged, resets it when it changes", () => {
    const a = [line({ specToConfirm: true })];
    expect(nextTechBoqStatus("approved", a, a.map((l) => ({ ...l })))).toBe("approved");
    expect(nextTechBoqStatus("approved", a, [line({ specToConfirm: true, qty: 120 })])).toBe("pending");
    expect(nextTechBoqStatus("rejected", a, [line({ specToConfirm: true, description: "MS pipe, heavy" })])).toBe("pending");
  });
  it("blocks issue only while pending or rejected", () => {
    expect(techBoqBlocksIssue({ techBoqStatus: "pending" })).toBe(true);
    expect(techBoqBlocksIssue({ techBoqStatus: "rejected" })).toBe(true);
    expect(techBoqBlocksIssue({ techBoqStatus: "approved" })).toBe(false);
    expect(techBoqBlocksIssue({ techBoqStatus: "not_required" })).toBe(false);
    expect(techBoqBlocksIssue({ techBoqStatus: null })).toBe(false);
  });
  it("engineer approves the technical BOQ without getting quotation (selling value) access", () => {
    expect(canApproveTechBoq("engineer")).toBe(true);
    expect(canApproveTechBoq("admin")).toBe(true);
    expect(canApproveTechBoq("sales")).toBe(false);
    expect(canReadTechBoq("engineer")).toBe(true);
    expect(canReadTechBoq("store")).toBe(false);
    expect(canRead("engineer", "quotations")).toBe(false);
    expect(canSeeSellingValues("engineer")).toBe(false);
  });
});

describe("customer-safe data", () => {
  it("drops cost, floor and vendor fields from a line", () => {
    const row = {
      id: 1, sortOrder: 1, section: null, boqRef: "1", description: "Pipe", qty: 2, uom: "m", supplyRate: 100, erectionRate: 10,
      remarks: null, specToConfirm: false, costRate: 70, costVendorId: 9, lineFloor: 80, costDate: "2026-12-01",
    };
    const c = toCustomerLine(row);
    expect(Object.keys(c)).not.toContain("costRate");
    expect(Object.keys(c)).not.toContain("lineFloor");
    expect(Object.keys(c)).not.toContain("costVendorId");
    expect(c.supplyRate).toBe(100);
  });
  it("prints the central contact, else the company phone and email, never a person", () => {
    expect(customerContactLine({ centralContact: "Central office 1800 000 000", phone: "1", email: "a@b.c" })).toBe("Central office 1800 000 000");
    expect(customerContactLine({ centralContact: "", phone: "0413 000", email: "office@example.com" })).toBe("Phone 0413 000 · office@example.com");
  });
});
