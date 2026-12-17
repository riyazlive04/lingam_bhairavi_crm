import { describe, expect, it } from "vitest";
import * as React from "react";
import {
  BRAND_IMAGE_MAX_BYTES, BrandImageError, docSignatory, imageToDataUrl, parseCustomerDefaults, parseDocBranding, parseForm3Settings, safeImageDataUrl,
} from "@/lib/document-settings";
import {
  DEFAULT_AMC_INCLUSIONS, STANDARD_REFILL_ROWS, amcInclusionsFor, defaultAmcOptions, parseOfferTemplateOverrides, parseRefillRateCard, standardRefillRows,
} from "@/lib/offer-templates";
import { DEFAULT_DIVISION, prefillForm3 } from "@/lib/form3";
import { matchCreditRows, parseAmount, parseCreditGrid } from "@/lib/credit-import";
import { parseCsv } from "@/lib/boq-import";
import { DocSignature, DocumentSheet } from "@/components/patterns/document-sheet";

// vitest compiles JSX with the classic runtime
(globalThis as { React?: typeof React }).React = React;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(24).fill(1)]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(24).fill(2)]);
const WEBP = new Uint8Array([..."RIFF"].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [..."WEBP"].map((c) => c.charCodeAt(0)), new Array(16).fill(3)));
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const PDF = new TextEncoder().encode("%PDF-1.7 fake");

describe("settings parsers default safely", () => {
  it("document branding: blank, junk and non-objects give the defaults (no logo, toggle off)", () => {
    for (const raw of [undefined, null, "x", 42, [], {}]) {
      expect(parseDocBranding(raw)).toEqual({ signatoryName: "", signatoryDesignation: "", logo: null, signature: null, stamp: null, wordmark: null, partners: null, printSignature: false });
    }
    const b = parseDocBranding({ signatoryName: "  R. Sundaram ", printSignature: "yes", logo: "data:image/svg+xml;base64,PHN2Zz4=", signature: 5 });
    expect(b.signatoryName).toBe("R. Sundaram");
    expect(b.printSignature).toBe(false); // only a real true switches it on
    expect(b.logo).toBeNull();
    expect(b.signature).toBeNull();
  });
  it("Form 3: falls back to the old hard-coded division and lists the default first, without duplicates", () => {
    expect(parseForm3Settings(undefined)).toEqual({ defaultDivision: DEFAULT_DIVISION, divisions: [DEFAULT_DIVISION] });
    const f = parseForm3Settings({ defaultDivision: "Vellore Division, Vellore", divisions: ["Hosur", "hosur", "", 7, "Vellore Division, Vellore"] });
    expect(f.defaultDivision).toBe("Vellore Division, Vellore");
    expect(f.divisions).toEqual(["Vellore Division, Vellore", "Hosur"]); // non-text entries dropped
  });
  it("customer defaults: missing, negative or junk credit limit is 0 (no limit)", () => {
    expect(parseCustomerDefaults(undefined).creditLimit).toBe(0);
    expect(parseCustomerDefaults({ creditLimit: -5 }).creditLimit).toBe(0);
    expect(parseCustomerDefaults({ creditLimit: "abc" }).creditLimit).toBe(0);
    expect(parseCustomerDefaults({ creditLimit: 250000 }).creditLimit).toBe(250000);
  });
  it("refill rate card: nothing saved, empty or unreadable means the standard rows", () => {
    for (const raw of [undefined, null, {}, { rows: [] }, { rows: "x" }, { rows: [{ extinguisherType: "" }, { refillRate: 1 }, null] }]) {
      expect(parseRefillRateCard(raw)).toBeNull();
    }
    expect(standardRefillRows(null)).toBe(STANDARD_REFILL_ROWS);
    const card = parseRefillRateCard({ rows: [{ extinguisherType: " ABC ", capacity: "9 kg", refillRate: "900", hptRate: "", frequencyMonths: 999 }, { extinguisherType: "CO2", refillRate: -1 }] })!;
    expect(card).toEqual([{ extinguisherType: "ABC", capacity: "9 kg", refillRate: 900, hptRate: 0, frequencyMonths: 12 }]);
    expect(standardRefillRows(card)).toEqual([{ extinguisherType: "ABC", capacity: "9 kg", refillRate: 900, hptRate: 0, frequencyMonths: 12, qty: 1, nextDue: null, remarks: null }]);
  });
  it("AMC inclusions: invalid or partial sets are ignored, so the template packages stay", () => {
    expect(amcInclusionsFor("fire_alarm", parseOfferTemplateOverrides({ fire_alarm: { amcInclusions: [{ visitsPerYear: 2 }] } }))).toBe(DEFAULT_AMC_INCLUSIONS);
    expect(amcInclusionsFor("fire_alarm", parseOfferTemplateOverrides({ fire_alarm: { amcInclusions: [{ visitsPerYear: 99 }, {}, {}] } }))).toBe(DEFAULT_AMC_INCLUSIONS);
    const o = parseOfferTemplateOverrides({ extinguisher: { amcInclusions: [
      { visitsPerYear: 3, reports: true }, { visitsPerYear: 6, qrRegister: true }, { visitsPerYear: 24, prioritySupport: true },
    ] } });
    const opts = defaultAmcOptions("extinguisher", o);
    expect(opts.map((x) => [x.termYears, x.visitsPerYear, x.reports, x.qrRegister, x.prioritySupport])).toEqual([[1, 3, true, false, false], [2, 6, false, true, false], [3, 24, false, false, true]]);
    expect(opts.map((x) => x.annualFee)).toEqual([90000, 87000, 84000]);
    // other types keep the template packages
    expect(defaultAmcOptions("fire_alarm", o).map((x) => x.visitsPerYear)).toEqual([2, 4, 12]);
  });
});

describe("brand image validation", () => {
  it("accepts PNG, JPEG and WebP by their first bytes", () => {
    expect(imageToDataUrl(PNG)).toMatch(/^data:image\/png;base64,/);
    expect(imageToDataUrl(JPEG)).toMatch(/^data:image\/jpeg;base64,/);
    expect(imageToDataUrl(WEBP)).toMatch(/^data:image\/webp;base64,/);
  });
  it("rejects SVG, PDF, empty and oversize files", () => {
    expect(() => imageToDataUrl(SVG)).toThrow(BrandImageError);
    expect(() => imageToDataUrl(SVG)).toThrow(/not SVG/);
    expect(() => imageToDataUrl(PDF)).toThrow(BrandImageError);
    expect(() => imageToDataUrl(new Uint8Array())).toThrow(/empty/);
    const big = new Uint8Array(BRAND_IMAGE_MAX_BYTES + 1);
    big.set(PNG);
    expect(() => imageToDataUrl(big)).toThrow(/300 KB/);
  });
  it("re-checks stored data URLs: a declared type must match the bytes", () => {
    const ok = imageToDataUrl(PNG);
    expect(safeImageDataUrl(ok)).toBe(ok);
    const lying = `data:image/png;base64,${Buffer.from(SVG).toString("base64")}`;
    expect(safeImageDataUrl(lying)).toBeNull();
    expect(safeImageDataUrl(ok.replace("image/png", "image/jpeg"))).toBeNull();
    expect(safeImageDataUrl(`data:image/svg+xml;base64,${Buffer.from(SVG).toString("base64")}`)).toBeNull();
    expect(safeImageDataUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("signature block", () => {
  const sig = imageToDataUrl(PNG);
  const stamp = imageToDataUrl(JPEG);
  const branding = { signatoryName: "R. Sundaram", signatoryDesignation: "Managing Director", logo: null, signature: sig, stamp, wordmark: null, partners: null, printSignature: false };
  it("prints the signature and stamp only when the toggle is on", () => {
    const off = JSON.stringify(DocSignature({ company: "LBE", signatory: docSignatory(branding) }));
    expect(off).toContain("R. Sundaram");
    expect(off).toContain("Managing Director");
    expect(off).not.toContain(sig);
    expect(off).not.toContain(stamp);
    const on = JSON.stringify(DocSignature({ company: "LBE", signatory: docSignatory({ ...branding, printSignature: true }) }));
    expect(on).toContain(sig);
    expect(on).toContain(stamp);
  });
  it("keeps the old blank block without settings", () => {
    const plain = JSON.stringify(DocSignature({ company: "LBE" }));
    expect(plain).toContain("Authorised signatory");
    expect(plain).not.toContain("data:image");
  });
  it("letterhead shows the logo only when one is set", () => {
    const logo = imageToDataUrl(PNG);
    expect(JSON.stringify(DocumentSheet({ company: { name: "LBE", logo }, title: "Quotation", number: "Q1", children: null }))).toContain(logo);
    expect(JSON.stringify(DocumentSheet({ company: { name: "LBE" }, title: "Quotation", number: "Q1", children: null }))).not.toContain("data:image");
  });
});

describe("Form 3 division default", () => {
  it("prefills the owner's default division, else the original one", () => {
    const survey = { projectName: "Shed", siteAddress: null, state: null, groupCode: null, subdivision: null, heightM: null, floorsAbove: null, basements: 0, builtUpAreaSqm: null, plotAreaSqm: null, answers: null };
    expect(prefillForm3({ survey }).division).toBe(DEFAULT_DIVISION);
    expect(prefillForm3({ survey, division: "Vellore Division, Vellore" }).division).toBe("Vellore Division, Vellore");
    expect(prefillForm3({ survey, division: "  " }).division).toBe(DEFAULT_DIVISION);
  });
});

describe("bulk credit limit file", () => {
  const customers = [
    { id: 1, name: "Sri Murugan Auto Components Pvt Ltd", creditLimit: 100000, paymentTermsDays: 30 },
    { id: 2, name: "Velan Hospital", creditLimit: 50000, paymentTermsDays: 30 },
    { id: 3, name: "Twin Co", creditLimit: 0, paymentTermsDays: 30 },
    { id: 4, name: "twin co", creditLimit: 0, paymentTermsDays: 30 },
  ];
  it("reads amounts with rupee signs and Indian commas", () => {
    expect(parseAmount("₹1,50,000.50")).toBe(150000.5);
    expect(parseAmount("Rs. 2000")).toBe(2000);
    expect(parseAmount(500)).toBe(500);
    expect(Number.isNaN(parseAmount("lots"))).toBe(true);
  });
  it("finds the header, matches by exact name case-insensitively and explains every unmatched row", () => {
    const csv = [
      "Customer name,Credit limit,Credit days",
      "  sri murugan auto components pvt ltd ,\"₹2,00,000\",45",
      "Velan Hospital,50000,",
      "Unknown Traders,1000,30",
      "Twin Co,5000,30",
      "Velan,abc,30",
      "",
    ].join("\n");
    const parsed = parseCreditGrid(parseCsv(csv));
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.hasDays).toBe(true);
    const p = matchCreditRows(parsed.rows, customers, parsed.hasDays);
    expect(p.matched.map((m) => [m.customerId, m.creditLimit, m.creditDays, m.changed])).toEqual([[1, 200000, 45, true], [2, 50000, null, false]]);
    expect(p.unmatched.map((u) => [u.row, u.reason])).toEqual([
      [4, "No customer with this exact name"],
      [5, "More than one customer has this name. Update them on the customer page"],
      [6, "Credit limit must be a number of 0 or more"],
    ]);
  });
  it("refuses a file without the expected columns", () => {
    expect(parseCreditGrid(parseCsv("Name,Phone\nA,1"))).toHaveProperty("error");
  });
});
