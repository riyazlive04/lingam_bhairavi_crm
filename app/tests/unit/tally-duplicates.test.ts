import { describe, expect, it } from "vitest";
import { daysApart, nearAmountAndDate, normaliseInvoiceNo, purchaseLooksSame, salesInvoiceTotal, tallyDuplicateConfirmed, tallyDuplicateMessage } from "@/lib/tally-duplicates";

describe("normaliseInvoiceNo", () => {
  it("lowercases, keeps letters and digits, and drops leading zeros of each number", () => {
    expect(normaliseInvoiceNo("INV/0012")).toBe("inv12");
    expect(normaliseInvoiceNo("inv-12")).toBe("inv12");
    expect(normaliseInvoiceNo(" Inv 012 ")).toBe("inv12");
    expect(normaliseInvoiceNo("00045")).toBe("45");
    expect(normaliseInvoiceNo("SR/24-25/007")).toBe("sr24257");
  });
  it("keeps zeros inside a number and a lone zero", () => {
    expect(normaliseInvoiceNo("A10012")).toBe("a10012");
    expect(normaliseInvoiceNo("0")).toBe("0");
    expect(normaliseInvoiceNo("B-000")).toBe("b0");
  });
});

describe("date and amount closeness", () => {
  it("counts whole days either way", () => {
    expect(daysApart("2026-12-01", "2026-12-16")).toBe(15);
    expect(daysApart("2026-12-16", "2026-12-01")).toBe(15);
    expect(daysApart("2026-02-28", "2026-03-01")).toBe(1);
  });
  it("matches within ₹1 and 15 days, not beyond", () => {
    const a = { invoiceDate: "2026-12-10", total: 11800 };
    expect(nearAmountAndDate(a, { invoiceDate: "2026-12-25", total: 11801 })).toBe(true);
    expect(nearAmountAndDate(a, { invoiceDate: "2026-11-25", total: 11799 })).toBe(true);
    expect(nearAmountAndDate(a, { invoiceDate: "2026-12-26", total: 11800 })).toBe(false);
    expect(nearAmountAndDate(a, { invoiceDate: "2026-12-10", total: 11801.5 })).toBe(false);
  });
});

describe("purchaseLooksSame", () => {
  const pulled = { number: "VB/0091", invoiceDate: "2026-10-01", total: 5000 };
  it("matches the same number written differently, whatever the total and date", () => {
    expect(purchaseLooksSame({ invoiceNo: "vb-91", invoiceDate: "2026-12-01", total: 1 }, pulled)).toBe(true);
  });
  it("matches a different number with the same total and a close date", () => {
    expect(purchaseLooksSame({ invoiceNo: "X1", invoiceDate: "2026-10-10", total: 5000.4 }, pulled)).toBe(true);
  });
  it("does not match otherwise", () => {
    expect(purchaseLooksSame({ invoiceNo: "VB/0092", invoiceDate: "2026-12-01", total: 5000 }, pulled)).toBe(false);
    expect(purchaseLooksSame({ invoiceNo: "", invoiceDate: "2026-12-01", total: 5000 }, pulled)).toBe(false);
  });
});

describe("salesInvoiceTotal", () => {
  it("adds GST per line like createInvoice, and none on a bill of supply", () => {
    const lines = [{ qty: 2, rate: 500, gstRate: 18 }, { qty: 1, rate: 99.995, gstRate: 5 }];
    expect(salesInvoiceTotal(lines, false)).toBe(1180 + 105);
    expect(salesInvoiceTotal(lines, true)).toBe(1100);
  });
});

describe("confirmation flag and message", () => {
  it("reads confirmTallyDuplicate=1 only", () => {
    const f = new FormData();
    expect(tallyDuplicateConfirmed(f)).toBe(false);
    f.set("confirmTallyDuplicate", "yes");
    expect(tallyDuplicateConfirmed(f)).toBe(false);
    f.set("confirmTallyDuplicate", "1");
    expect(tallyDuplicateConfirmed(f)).toBe(true);
  });
  it("names the Tally voucher and has no em dash", () => {
    const m = tallyDuplicateMessage("sales", [{ id: 1, number: "LBE/INV/25-26/0001", tallyVoucherNo: "S-17", invoiceDate: "2026-12-01", total: 100 }]);
    expect(m).toContain("Tally voucher S-17");
    expect(m).not.toMatch(/\u2014/);
  });
});
