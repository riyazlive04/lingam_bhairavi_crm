import { describe, expect, it } from "vitest";
import {
  dropPct, lastSaleBefore, lowRateLines, orderRateMismatches, rateWatchAlert, rateWatchKey, usualRate, type SalePoint,
} from "@/lib/agents/rate-watch-rules";

const sale = (p: Partial<SalePoint>): SalePoint => ({ id: 1, customerId: 7, itemId: 3, rate: 1000, date: "2026-11-01", refType: "sales_invoice", refId: 50, ...p });
// newest first, as the agent loads them
const history: SalePoint[] = [
  sale({ id: 9, date: "2026-12-10", rate: 950, refId: 90 }),
  sale({ id: 8, date: "2026-12-01", rate: 1000, refId: 80 }),
  sale({ id: 7, date: "2026-12-05", customerId: 8, rate: 600, refId: 70 }),
  sale({ id: 6, date: "2026-11-20", itemId: 4, rate: 200, refId: 60 }),
];

describe("Rate Watch: usual rate", () => {
  it("takes the customer's latest sold rate on or before the document date", () => {
    expect(lastSaleBefore(history, 7, 3, "2026-12-15")?.rate).toBe(950);
    expect(lastSaleBefore(history, 7, 3, "2026-12-05")?.rate).toBe(1000);
    expect(lastSaleBefore(history, 7, 3, "2026-11-30")).toBeNull();
  });
  it("never uses another customer's rate", () => {
    expect(lastSaleBefore(history, 8, 3, "2026-12-31")?.rate).toBe(600);
    expect(lastSaleBefore(history, 9, 3, "2026-12-31")).toBeNull();
  });
  it("leaves out the invoice being checked", () => {
    expect(lastSaleBefore(history, 7, 3, "2026-12-31", { refType: "sales_invoice", refId: 90 })?.rate).toBe(1000);
  });
  it("falls back to the list price, and gives nothing without either", () => {
    expect(usualRate(sale({ rate: 900 }), 1200)).toEqual({ rate: 900, source: "customer", date: "2026-11-01" });
    expect(usualRate(null, 1200)).toEqual({ rate: 1200, source: "list" });
    expect(usualRate(null, null)).toBeNull();
    expect(usualRate(null, 0)).toBeNull();
  });
});

describe("Rate Watch: low rates", () => {
  const usual = (id: number) => (id === 3 ? { rate: 1000, source: "customer" as const } : id === 4 ? { rate: 500, source: "list" as const } : null);
  it("drop is measured against the usual rate", () => {
    expect(dropPct(800, 1000)).toBe(20);
    expect(dropPct(1100, 1000)).toBe(-10);
    expect(dropPct(10, 0)).toBe(0);
  });
  it("flags only lines more than the threshold below", () => {
    const low = lowRateLines([
      { itemId: 3, description: "Smoke detector", rate: 850 }, // exactly 15%: not flagged
      { itemId: 3, description: "Smoke detector", rate: 800 }, // 20%
      { itemId: 3, description: "Higher", rate: 1200 },
      { itemId: null, description: "Free text", rate: 1 },
      { itemId: 9, description: "No reference", rate: 1 },
      { itemId: 3, description: "Zero rate", rate: 0 },
    ], usual, 15);
    expect(low).toHaveLength(1);
    expect(low[0]).toMatchObject({ description: "Smoke detector", rate: 800, dropPct: 20 });
  });
  it("compares the list price with the supply-only rate when given", () => {
    const low = lowRateLines([{ itemId: 4, description: "Valve", rate: 600, listRate: 400 }], usual, 15);
    expect(low[0]).toMatchObject({ rate: 400, dropPct: 20, usual: { source: "list" } });
    expect(lowRateLines([{ itemId: 3, description: "Det", rate: 950, listRate: 100 }], usual, 15)).toEqual([]);
  });
});

describe("Rate Watch: invoice against order", () => {
  it("flags a rate off the order rate beyond the tolerance, either way", () => {
    const m = orderRateMismatches([
      { description: "A", rate: 1000, orderRate: 1000 },
      { description: "B", rate: 1005, orderRate: 1000 }, // 0.5%
      { description: "C", rate: 900, orderRate: 1000 },
      { description: "D", rate: 1100, orderRate: 1000 },
      { description: "E", rate: 10, orderRate: null },
    ], 1);
    expect(m.map((x) => [x.description, x.diffPct])).toEqual([["C", -10], ["D", 10]]);
  });
});

describe("Rate Watch: the alert", () => {
  const doc = { kind: "invoice" as const, id: 12, number: "LBE/INV/0012", customer: "Acme Corp", enteredBy: "Ravi", date: "2026-12-16" };
  it("is null when nothing is flagged", () => {
    expect(rateWatchAlert(doc, [], [], 15)).toBeNull();
  });
  it("one alert per document for the admin, with old and new rates and who entered it", () => {
    const a = rateWatchAlert(doc,
      [{ description: "Smoke detector", rate: 800, usual: { rate: 1000, source: "customer", date: "2026-12-01" }, dropPct: 20 }],
      [{ description: "Hooter", rate: 450, orderRate: 500, diffPct: -10 }], 15)!;
    expect(a.dedupeKey).toBe(rateWatchKey("invoice", 12));
    expect(a.dedupeKey).toBe("rate:inv:12");
    expect(a.assignedRole).toBe("admin");
    expect(a.link).toBe("/billing/invoices/12");
    expect(a.entityType).toBe("sales_invoice");
    expect(a.title).toContain("LBE/INV/0012");
    expect(a.message).toContain("800.00");
    expect(a.message).toContain("1,000.00");
    expect(a.message).toContain("last sold to this customer");
    expect(a.message).toContain("order rate");
    expect(a.message).toContain("Entered by Ravi");
    expect(a.message).not.toContain("—");
    expect(a.severity).toBe("critical"); // invoiced below the order rate
  });
  it("is a warning for a modest drop and critical at twice the threshold", () => {
    const q = { ...doc, kind: "quotation" as const, enteredBy: null };
    const mk = (d: number) => rateWatchAlert(q, [{ description: "X", rate: 100 - d, usual: { rate: 100, source: "list" }, dropPct: d }], [], 15)!;
    expect(mk(20).severity).toBe("warning");
    expect(mk(30).severity).toBe("critical");
    expect(mk(20).link).toBe("/quotations/12");
    expect(mk(20).dedupeKey).toBe("rate:quote:12");
    expect(mk(20).message).toContain("list price");
    expect(mk(20).message).toContain("someone not recorded");
  });
});
