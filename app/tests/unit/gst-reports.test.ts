import { describe, expect, it } from "vitest";
import { monthlySummary, paymentsSplit, receivablesSplit, registerTotals, type ReceiptRow, type RegisterInvoice } from "@/lib/gst-reports";

const inv = (id: number, p: Partial<RegisterInvoice>): RegisterInvoice => ({
  id, number: `X/${id}`, docType: "tax_invoice", invoiceDate: "2026-11-10", dueDate: "2026-12-10", status: "issued",
  customerId: 1, customerName: "Alpha", gstin: null, subtotal: 1000, taxAmount: 180, total: 1180, paidAmount: 0, ...p,
});
const rcpt = (id: number, p: Partial<ReceiptRow>): ReceiptRow => ({ id, date: "2026-11-20", amount: 100, mode: "bank", isAdvance: false, salesInvoiceId: 1, docType: "tax_invoice", ...p });

describe("GST reports", () => {
  it("sales register totals split With / Without GST and skip cancelled bills", () => {
    const t = registerTotals([
      inv(1, { paidAmount: 180 }),
      inv(2, { docType: "bill_of_supply", subtotal: 500, taxAmount: 0, total: 500, paidAmount: 500, status: "paid" }),
      inv(3, { status: "cancelled", total: 99999 }),
    ]);
    expect(t.with).toMatchObject({ count: 1, taxable: 1000, gst: 180, total: 1180, received: 180, outstanding: 1000 });
    expect(t.without).toMatchObject({ count: 1, taxable: 500, gst: 0, total: 500, received: 500, outstanding: 0 });
    expect(t.all).toMatchObject({ count: 2, total: 1680, outstanding: 1000 });
  });

  it("receivables split by customer and ages each side by days past due", () => {
    const r = receivablesSplit([
      inv(1, { dueDate: "2026-12-20" }), // not due
      inv(2, { docType: "bill_of_supply", total: 500, taxAmount: 0, dueDate: "2026-11-01" }), // 45 days overdue
      inv(3, { customerId: 2, customerName: "Beta", total: 300, paidAmount: 300 }), // fully paid: left out
    ], "2026-12-16");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ name: "Alpha", with: 1180, without: 500, total: 1680, overdue: 500, maxDaysOverdue: 45, invoices: 2 });
    expect(r.ageing.with.notDue).toBe(1180);
    expect(r.ageing.without.d31_60).toBe(500);
    expect(r.totals).toEqual({ with: 1180, without: 500, total: 1680, overdue: 500 });
  });

  it("payments received split by what they were against, and by mode", () => {
    const p = paymentsSplit([
      rcpt(1, { amount: 1000 }),
      rcpt(2, { amount: 400, docType: "bill_of_supply", mode: "cash" }),
      rcpt(3, { amount: 250, salesInvoiceId: null, docType: null, isAdvance: true, mode: "upi" }),
    ]);
    expect(p.byKind).toEqual({ with: 1000, without: 400, advance: 250 });
    expect(p.total).toBe(1650);
    expect(p.byMode[0]).toEqual({ mode: "bank", with: 1000, without: 0, advance: 0, total: 1000 });
    expect(p.byMode.find((m) => m.mode === "cash")?.without).toBe(400);
  });

  it("monthly summary buckets sales by bill month and receipts by receipt month", () => {
    const m = monthlySummary(
      [inv(1, { invoiceDate: "2026-11-05", paidAmount: 1180, status: "paid" }), inv(2, { invoiceDate: "2026-12-02", docType: "bill_of_supply", taxAmount: 0, total: 700 })],
      [rcpt(1, { date: "2026-12-01", amount: 1180 })],
    );
    expect(m.map((x) => x.month)).toEqual(["2026-11", "2026-12"]);
    expect(m[0]).toMatchObject({ gstTaxable: 1000, gstTax: 180, gstTotal: 1180, noGstTotal: 0, outstanding: 0, receivedWith: 0 });
    expect(m[1]).toMatchObject({ gstTotal: 0, noGstTotal: 700, salesTotal: 700, receivedWith: 1180, outstanding: 700 });
  });
});
