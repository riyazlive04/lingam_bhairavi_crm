import { describe, expect, it } from "vitest";
import { defaultInvoiceQty, invoiceReadiness } from "@/lib/invoice-readiness";
import { invoiceEditBlocker, priceInvoice, summariseInvoiceEdit } from "@/lib/invoice-edit";
import {
  allocationColumns, hasDuplicateTargets, newExpenseHref, parseTargetKey, profitAfterExpenses, targetKey, targetOfRow,
} from "@/lib/expense-targets";

const goods = (qty: number, delivered: number, extra: Partial<{ returnedQty: number; deliveryStatus: string }> = {}) =>
  ({ itemId: 1, qty, deliveredQty: delivered, returnedQty: extra.returnedQty ?? 0, deliveryStatus: extra.deliveryStatus ?? (delivered >= qty ? "delivered" : "partial") });
const service = { itemId: null, qty: 1, deliveredQty: 0, returnedQty: 0, deliveryStatus: "pending" };

describe("invoice after full delivery", () => {
  it("waits for the remaining goods and says how many", () => {
    const r = invoiceReadiness([goods(10, 7)], "partial");
    expect(r.ready).toBe(false);
    expect(r.message).toBe("7 of 10 delivered. Invoice after the remaining 3 are delivered");
    expect(invoiceReadiness([goods(10, 9)], "partial").message).toBe("9 of 10 delivered. Invoice after the remaining 1 is delivered");
  });
  it("is ready when every goods line is delivered, less returns", () => {
    expect(invoiceReadiness([goods(10, 10), goods(4, 4)], "delivered").ready).toBe(true);
    expect(invoiceReadiness([goods(10, 10, { returnedQty: 2 })], "partial").ready).toBe(false);
  });
  it("erection and service lines never wait; a service-only order is always ready", () => {
    expect(invoiceReadiness([service], "open")).toMatchObject({ ready: true, serviceOnly: true });
    expect(invoiceReadiness([goods(5, 5), service], "delivered").ready).toBe(true);
    expect(invoiceReadiness([goods(5, 2), service], "partial").ready).toBe(false);
  });
  it("leaves out cancelled lines and treats a closed order as ready", () => {
    expect(invoiceReadiness([goods(5, 5), goods(3, 0, { deliveryStatus: "cancelled" })], "delivered").ready).toBe(true);
    expect(invoiceReadiness([goods(10, 7)], "closed").ready).toBe(true);
  });
  it("defaults goods to delivered less invoiced, and service lines only once ready", () => {
    expect(defaultInvoiceQty({ ...goods(10, 7), invoicedQty: 2 }, 8, 0, false)).toBe(5);
    expect(defaultInvoiceQty({ ...service, invoicedQty: 0 }, 1, 0, false)).toBe(0);
    expect(defaultInvoiceQty({ ...service, invoicedQty: 0 }, 1, 0, true)).toBe(1);
    expect(defaultInvoiceQty({ ...goods(10, 10), invoicedQty: 10 }, 0, 0, true)).toBe(0);
  });
});

describe("invoice edits", () => {
  it("prices like issuing, a bill of supply at 0% GST", () => {
    const lines = [{ orderLineId: null, itemId: null, description: "A", qty: 2, rate: 450, gstRate: 18 }];
    expect(priceInvoice(lines, false)).toMatchObject({ subtotal: 900, taxAmount: 162, total: 1062 });
    expect(priceInvoice(lines, true)).toMatchObject({ subtotal: 900, taxAmount: 0, total: 900 });
  });
  it("blocks cancelled, paid, credited and Tally invoices with a reason", () => {
    const ok = { status: "issued", paidAmount: 0, payments: 0, advancesApplied: 0, creditNotes: 0, fromTally: false };
    expect(invoiceEditBlocker(ok)).toBeNull();
    expect(invoiceEditBlocker({ ...ok, status: "cancelled" })).toMatch(/cancelled/);
    expect(invoiceEditBlocker({ ...ok, payments: 1 })).toMatch(/payment/);
    expect(invoiceEditBlocker({ ...ok, advancesApplied: 1 })).toMatch(/advance/);
    expect(invoiceEditBlocker({ ...ok, creditNotes: 1 })).toMatch(/credit note/);
    expect(invoiceEditBlocker({ ...ok, fromTally: true })).toMatch(/Tally/);
  });
  it("lists before and after for the owner", () => {
    const line = { orderLineId: null, itemId: null, description: "Refilling", qty: 2, gstRate: 18 };
    const before = { invoiceDate: "2026-12-01", dueDate: "2026-12-31", notes: null, lines: [{ ...line, rate: 500 }], total: 1180 };
    const after = { invoiceDate: "2026-12-01", dueDate: "2027-01-15", notes: null, lines: [{ ...line, rate: 450 }], total: 1062 };
    expect(summariseInvoiceEdit(before, after)).toEqual([
      "Due date 2026-12-31 to 2027-01-15", "Removed: Refilling: 2 x 500 @18%", "Added: Refilling: 2 x 450 @18%", "Total 1180.00 to 1062.00",
    ]);
    expect(summariseInvoiceEdit(before, before)).toEqual([]);
  });
});

describe("expense cost targets", () => {
  it("round-trips form keys and rejects junk", () => {
    for (const t of [{ kind: "project", id: 3 }, { kind: "order", id: 9 }, { kind: "amc", id: 1 }, { kind: "service_call", id: 22 }, { kind: "overhead" }] as const) {
      expect(parseTargetKey(targetKey(t))).toEqual(t);
    }
    expect(parseTargetKey("x:1")).toBeNull();
    expect(parseTargetKey("p:0")).toBeNull();
    expect(parseTargetKey("")).toBeNull();
  });
  it("sets exactly one column, or none for overhead", () => {
    expect(allocationColumns({ kind: "amc", id: 4 })).toEqual({ projectId: null, orderId: null, amcContractId: 4, serviceCallId: null });
    expect(allocationColumns({ kind: "overhead" })).toEqual({ projectId: null, orderId: null, amcContractId: null, serviceCallId: null });
    expect(targetOfRow({ serviceCallId: 7 })).toEqual({ kind: "service_call", id: 7 });
    expect(targetOfRow({})).toEqual({ kind: "overhead" });
  });
  it("spots duplicates and builds the pre-filled form link", () => {
    expect(hasDuplicateTargets(["p:1", "o:1"])).toBe(false);
    expect(hasDuplicateTargets(["overhead", "overhead"])).toBe(true);
    expect(newExpenseHref({ kind: "order", id: 5 })).toBe("/expenses/new?target=o%3A5");
  });
  it("profit after expenses", () => {
    expect(profitAfterExpenses(10000, 6000, 1000)).toEqual({ revenue: 10000, cost: 7000, profit: 3000, marginPct: 30 });
    expect(profitAfterExpenses(0, 0, 500).marginPct).toBe(0);
  });
});
