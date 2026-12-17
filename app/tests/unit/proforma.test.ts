import { describe, expect, it } from "vitest";
import { advanceAmount, advanceDescription, advanceHrefFor, isIntraState, priceProforma, proformaTerms, requestedAmount, splitTax, taxByRate } from "@/lib/proforma";
import { areaForPath } from "@/lib/rbac";

describe("proforma pricing", () => {
  const lines = [
    { qty: 10, rate: 1000, gstRate: 18, hsn: "8424" },
    { qty: 2, rate: 2500, gstRate: 18, hsn: "8424" },
    { qty: 1, rate: 5000, gstRate: 18, hsn: "9987" },
  ];

  it("always the full lines: qty x rate, GST per rate, total", () => {
    const p = priceProforma(lines);
    expect(p.subtotal).toBe(20000);
    expect(p.taxAmount).toBe(3600);
    expect(p.total).toBe(23600);
    expect(p.groups).toEqual([
      { hsn: "8424", rate: 18, taxable: 15000, tax: 2700 },
      { hsn: "9987", rate: 18, taxable: 5000, tax: 900 },
    ]);
  });

  it("the client's sample: 30% of the sub total before GST, or with GST when ticked", () => {
    const p = { subtotal: 1089950, taxAmount: 196191 };
    expect(advanceAmount(p, 30, false)).toBe(326985);
    expect(advanceAmount(p, 30, true)).toBe(385842.3);
    expect(advanceAmount(p, 150, false)).toBe(1089950);
    expect(advanceDescription(30, 326985, false)).toBe("Advance payment as per the PO, 30% of payment: Rs 3,26,985");
    expect(advanceDescription(30, 385842.3, true)).toBe("Advance payment as per the PO, 30% of payment with GST: Rs 3,85,842.30");
  });

  it("tax by rate adds up to the GST to the cent with mixed rates", () => {
    const p = priceProforma([{ qty: 3, rate: 333.33, gstRate: 18 }, { qty: 1, rate: 1000, gstRate: 12 }, { qty: 1, rate: 10, gstRate: 0 }]);
    const rows = taxByRate(p.groups, p.taxAmount);
    expect(rows.map((r) => r.rate)).toEqual([12, 18]);
    expect(Math.round(rows.reduce((s, r) => s + r.tax, 0) * 100) / 100).toBe(p.taxAmount);
    expect(p.total).toBe(Math.round((p.subtotal + p.taxAmount) * 100) / 100);
  });

  it("amount asked for and terms", () => {
    expect(requestedAmount({ billMode: "percent", advanceAmount: 326985, total: 1286141 })).toBe(326985);
    expect(requestedAmount({ billMode: "percent", advanceAmount: null, total: 7080 })).toBe(7080);
    expect(requestedAmount({ billMode: "full", advanceAmount: null, total: 1286141 })).toBe(1286141);
    expect(proformaTerms("KACL22627GPOCAP106", "Balance before dispatch\n")).toEqual(["Customer po no : KACL22627GPOCAP106", "Balance before dispatch"]);
    expect(proformaTerms(null, "")).toEqual([]);
  });
});

describe("GST split", () => {
  it("CGST and SGST inside the state (the odd paisa on SGST), IGST outside", () => {
    expect(splitTax(1080, true)).toEqual({ cgst: 540, sgst: 540, igst: 0 });
    expect(splitTax(100.01, true)).toEqual({ cgst: 50.01, sgst: 50, igst: 0 });
    expect(splitTax(1080, false)).toEqual({ cgst: 0, sgst: 0, igst: 1080 });
  });
  it("buyer's GSTIN state against the company state", () => {
    const tn = { stateCode: "33", state: "Tamil Nadu" };
    expect(isIntraState(tn, "33AAACK1234A1Z5", null)).toBe(true);
    expect(isIntraState(tn, "29AAACK1234A1Z5", "Tamil Nadu")).toBe(false);
    expect(isIntraState(tn, null, "Karnataka")).toBe(false);
    expect(isIntraState(tn, null, null)).toBe(true);
  });
});

describe("links", () => {
  it("record advance link carries the order, amount and proforma number", () => {
    const href = advanceHrefFor({ orderId: 7, amount: 7080, number: "LBE/PI/2026-27/0001" });
    const u = new URL(href, "http://x");
    expect(u.pathname).toBe("/billing/advances");
    expect(u.searchParams.get("orderId")).toBe("7");
    expect(u.searchParams.get("amount")).toBe("7080.00");
    expect(u.searchParams.get("notes")).toBe("Advance against proforma LBE/PI/2026-27/0001");
  });
  it("the Proformas list is its own billing area", () => {
    expect(areaForPath("billing", "/billing/proformas/3/print")).toBe("proformas");
  });
});
