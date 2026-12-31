/**
 * Sales invoice register: every invoice matching the Invoices list filters, oldest first, for the Excel download
 * (/billing/export/invoices) and the printable PDF list (/billing/export/invoices/print). Both use the list's own
 * filters (invoices/_lib/filters.ts), so a month chosen on the list is the month in the file: dates are IST calendar
 * days and both ends are included (1 to 31 Dec has the invoices dated 31 Dec).
 * Cancelled invoices stay in the register, marked Cancelled, with no value (the number is never reused, rule 28).
 */
import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, salesInvoices, salesOrders, users } from "@/db/schema";
import { canFilterBySalesperson } from "@/lib/salesperson";
import { outstandingOf } from "@/lib/billing";
import { fmtDate, round2 } from "@/lib/format";
import type { CompanyKey } from "@/lib/companies";
import type { Role } from "@/lib/constants";
import { invoiceWhere, parseInvoiceFilters, type InvoiceFilters, type InvoiceSearch } from "../../invoices/_lib/filters";

export const INVOICE_STATUS_LABEL: Record<string, string> = { issued: "Issued", partially_paid: "Part paid", paid: "Paid", cancelled: "Cancelled" };

export type RegisterRow = {
  number: string; docType: string; invoiceDate: string; dueDate: string; status: string; cancelled: boolean;
  customerName: string | null; gstin: string | null; orderNumber: string | null; poNumber: string | null; salesperson: string | null;
  /** 0 for a cancelled invoice */
  subtotal: number; taxAmount: number; total: number; paidAmount: number; outstanding: number;
};

export type InvoiceRegister = {
  filters: InvoiceFilters;
  rows: RegisterRow[];
  totals: { subtotal: number; taxAmount: number; total: number; paidAmount: number; outstanding: number };
  cancelledCount: number;
  /** "1 Dec 2026 to 31 Dec 2026", "All dates" */
  periodLabel: string;
  /** for file names: 2026-12-01_to_2026-12-31 */
  periodSlug: string;
};

export async function invoiceRegister(db: DB, user: { id: number; role: Role }, company: CompanyKey, sp: InvoiceSearch, today: string): Promise<InvoiceRegister> {
  const f = parseInvoiceFilters(sp, today);
  if (!canFilterBySalesperson(user.role)) f.salesperson = user.id; // v9: Sales sees only their own
  const where = [...invoiceWhere(f, today), eq(salesInvoices.company, company)];
  const raw = await db.select({
    number: salesInvoices.number, docType: salesInvoices.docType, invoiceDate: salesInvoices.invoiceDate, dueDate: salesInvoices.dueDate,
    subtotal: salesInvoices.subtotal, taxAmount: salesInvoices.taxAmount, total: salesInvoices.total, paidAmount: salesInvoices.paidAmount,
    status: salesInvoices.status, customerName: customers.name, gstin: customers.gstin, orderNumber: salesOrders.number,
    // v9: typed on the invoice, else the order's
    poNumber: sql<string | null>`coalesce(${salesInvoices.customerPoNumber}, ${salesOrders.customerPoNumber})`,
    salesperson: users.name,
  })
    .from(salesInvoices)
    .leftJoin(customers, eq(customers.id, salesInvoices.customerId))
    .leftJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId))
    .leftJoin(users, eq(users.id, salesInvoices.salespersonId))
    .where(and(...where))
    .orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.number), asc(salesInvoices.id));

  const totals = { subtotal: 0, taxAmount: 0, total: 0, paidAmount: 0, outstanding: 0 };
  let cancelledCount = 0;
  const rows: RegisterRow[] = raw.map((r) => {
    const cancelled = r.status === "cancelled";
    if (cancelled) cancelledCount++;
    const v = cancelled
      ? { subtotal: 0, taxAmount: 0, total: 0, paidAmount: 0, outstanding: 0 }
      : { subtotal: Number(r.subtotal), taxAmount: Number(r.taxAmount), total: Number(r.total), paidAmount: Number(r.paidAmount), outstanding: outstandingOf(r.total, r.paidAmount) };
    for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += v[k];
    return { ...r, cancelled, ...v };
  });
  for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] = round2(totals[k]);

  const { from, to } = f;
  const periodLabel = from && to ? (from === to ? fmtDate(from) : `${fmtDate(from)} to ${fmtDate(to)}`) : from ? `From ${fmtDate(from)}` : to ? `Up to ${fmtDate(to)}` : "All dates";
  const periodSlug = from && to ? (from === to ? from : `${from}_to_${to}`) : from ? `from_${from}` : to ? `to_${to}` : today;
  return { filters: f, rows, totals, cancelledCount, periodLabel, periodSlug };
}
