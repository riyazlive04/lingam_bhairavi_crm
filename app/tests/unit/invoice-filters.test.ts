import { describe, expect, it } from "vitest";
import { invoiceQuery, parseInvoiceFilters, periodRange } from "@/app/(app)/billing/invoices/_lib/filters";

describe("invoice date periods (IST calendar)", () => {
  it("today and yesterday are single days", () => {
    expect(periodRange("today", "2026-12-16")).toEqual({ from: "2026-12-16", to: "2026-12-16" });
    expect(periodRange("yesterday", "2026-12-01")).toEqual({ from: "2026-11-30", to: "2026-11-30" });
  });
  it("a week starts on Monday", () => {
    expect(periodRange("week", "2026-12-16")).toEqual({ from: "2026-12-14", to: "2026-12-16" }); // Wednesday
    expect(periodRange("week", "2026-12-14")).toEqual({ from: "2026-12-14", to: "2026-12-14" }); // Monday
    expect(periodRange("week", "2026-12-20")).toEqual({ from: "2026-12-14", to: "2026-12-20" }); // Sunday
  });
  it("this month runs to today; last month is the whole previous month", () => {
    expect(periodRange("month", "2026-12-16")).toEqual({ from: "2026-12-01", to: "2026-12-16" });
    expect(periodRange("last_month", "2026-03-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodRange("last_month", "2027-01-05")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("parseInvoiceFilters", () => {
  it("a quick period wins over typed dates", () => {
    const f = parseInvoiceFilters({ period: "today", from: "2026-01-01", to: "2026-01-31" }, "2026-12-16");
    expect([f.from, f.to, f.period]).toEqual(["2026-12-16", "2026-12-16", "today"]);
  });
  it("swaps From and To when typed the wrong way round, and ignores bad dates", () => {
    expect(parseInvoiceFilters({ from: "2026-12-10", to: "2026-12-01" }, "2026-12-16")).toMatchObject({ from: "2026-12-01", to: "2026-12-10" });
    expect(parseInvoiceFilters({ from: "10/12/2026", period: "bogus", status: "nope" }, "2026-12-16")).toMatchObject({ from: undefined, period: undefined, status: undefined });
  });
  it("keeps the period in links instead of the dates it stands for", () => {
    const f = parseInvoiceFilters({ period: "month", status: "paid" }, "2026-12-16");
    expect(invoiceQuery(f)).toBe("status=paid&period=month");
    expect(invoiceQuery(f, { period: undefined, from: "2026-12-05", to: "2026-12-05" })).toBe("status=paid&from=2026-12-05&to=2026-12-05");
  });
});
