import { describe, expect, it } from "vitest";
import { advanceHrefFor, advanceLabel, advanceRows, isIntraState, priceProforma, splitTax } from "@/lib/proforma";
import { areaForPath } from "@/lib/rbac";

describe("proforma pricing", () => {
  const lines = [
    { qty: 10, rate: 1000, gstRate: 18, hsn: "8424" },
    { qty: 2, rate: 2500, gstRate: 18, hsn: "8424" },
    { qty: 1, rate: 5000, gstRate: 18, hsn: "9987" },
  ];

  it("full value: qty x rate, GST per rate, total", () => {
    const p = priceProforma(lines, "full");
    expect(p.orderValue).toBe(20000);
    expect(p.subtotal).toBe(20000);
    expect(p.taxAmount).toBe(3600);
    expect(p.total).toBe(23600);
    expect(p.groups).toEqual([
      { hsn: "8424", rate: 18, taxable: 15000, tax: 2700 },
      { hsn: "9987", rate: 18, taxable: 5000, tax: 900 },
    ]);
  });

  it("percentage: the share of each HSN and rate, GST on that share", () => {
    const p = priceProforma(lines, "percent", 30);
    expect(p.orderValue).toBe(20000);
    expect(p.subtotal).toBe(6000);
    expect(p.taxAmount).toBe(1080);
    expect(p.total).toBe(7080);
    expect(p.groups.map((g) => g.taxable)).toEqual([4500, 1500]);
  });

  it("mixed GST rates and an odd percentage still add up to the cent", () => {
    const p = priceProforma([{ qty: 3, rate: 333.33, gstRate: 18 }, { qty: 1, rate: 1000, gstRate: 12 }, { qty: 1, rate: 10, gstRate: 0 }], "percent", 33.33);
    expect(p.orderValue).toBe(2009.99);
    expect(p.subtotal).toBe(669.93);
    expect(Math.round(p.groups.reduce((s, g) => s + g.taxable, 0) * 100) / 100).toBe(p.subtotal);
    expect(Math.round(p.groups.reduce((s, g) => s + g.tax, 0) * 100) / 100).toBe(p.taxAmount);
    expect(p.total).toBe(Math.round((p.subtotal + p.taxAmount) * 100) / 100);
  });

  it("percentage is kept between 0 and 100", () => {
    expect(priceProforma(lines, "percent", 150).subtotal).toBe(20000);
    expect(priceProforma(lines, "percent", 100).total).toBe(23600);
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

describe("advance line and links", () => {
  it("names the PO and date, else the order", () => {
    expect(advanceLabel(30, { poNumber: "4500012345", poDate: "2026-12-12", orderNumber: "LBE/SO/2026-27/0004" })).toBe("Advance 30% against PO 4500012345 dated 12 Dec 2026");
    expect(advanceLabel(50, { orderNumber: "LBE/SO/2026-27/0004" })).toBe("Advance 50% against order LBE/SO/2026-27/0004");
  });
  it("one advance row per GST rate", () => {
    const p = priceProforma([{ qty: 1, rate: 1000, gstRate: 18, hsn: "8424" }, { qty: 1, rate: 1000, gstRate: 12, hsn: "9987" }], "percent", 30);
    const rows = advanceRows(p.groups, "Advance 30% against PO 1");
    expect(rows).toEqual([
      { description: "Advance 30% against PO 1 (items at 12% GST)", hsn: "9987", gstRate: 12, amount: 300 },
      { description: "Advance 30% against PO 1 (items at 18% GST)", hsn: "8424", gstRate: 18, amount: 300 },
    ]);
    expect(advanceRows(priceProforma([{ qty: 1, rate: 1000, gstRate: 18 }], "percent", 30).groups, "A")).toEqual([{ description: "A", hsn: "", gstRate: 18, amount: 300 }]);
  });
  it("record advance link carries the order, amount and proforma number", () => {
    const href = advanceHrefFor({ orderId: 7, total: 7080, number: "LBE/PI/2026-27/0001" });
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
