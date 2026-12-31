import ExcelJS from "exceljs";
import { getActiveCompany } from "@/lib/active-company";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getCompany } from "@/lib/billing";
import { fmtDate, todayIST } from "@/lib/format";
import type { InvoiceSearch } from "../../invoices/_lib/filters";
import { INVOICE_STATUS_LABEL, invoiceRegister } from "../_lib/invoice-register";
import { INR, styleHeader, xlsxResponse } from "../xlsx";

export const dynamic = "force-dynamic";

/**
 * GET /billing/export/invoices?…: the Invoices list as .xlsx, with the same filters as the page (every matching row,
 * oldest first). A date range is IST calendar days with both ends included; cancelled invoices are listed, marked
 * Cancelled, with no value (invoice-register.ts).
 */
export async function GET(req: Request) {
  const user = await requireUser("billing", "invoices");
  const sp = Object.fromEntries(new URL(req.url).searchParams) as InvoiceSearch;
  const today = todayIST();
  const db = await getDb();
  const co = await getActiveCompany(user); // v7: active company
  const [reg, company] = await Promise.all([invoiceRegister(db, user, co, sp, today), getCompany(db, co)]);
  const { rows, totals, filters: f } = reg;

  const wb = new ExcelJS.Workbook();
  wb.creator = company.name;
  wb.created = new Date();
  const ws = wb.addWorksheet("Sales invoices");
  ws.columns = [
    { header: "Invoice no.", key: "number", width: 22 },
    { header: "Date", key: "date", width: 13 },
    { header: "GST", key: "gstType", width: 13 },
    { header: "Customer", key: "customer", width: 36 },
    { header: "GSTIN", key: "gstin", width: 18 },
    { header: "Order", key: "order", width: 18 },
    { header: "Customer PO", key: "po", width: 18 },
    { header: "Salesperson", key: "sp", width: 20 },
    { header: "Taxable value", key: "subtotal", width: 16, style: { numFmt: INR } },
    { header: "GST", key: "tax", width: 14, style: { numFmt: INR } },
    { header: "Total", key: "total", width: 16, style: { numFmt: INR } },
    { header: "Received", key: "paid", width: 16, style: { numFmt: INR } },
    { header: "Outstanding", key: "out", width: 16, style: { numFmt: INR } },
    { header: "Due date", key: "due", width: 13 },
    { header: "Status", key: "status", width: 12 },
  ];
  styleHeader(ws);

  for (const r of rows) {
    ws.addRow({
      number: r.number, date: fmtDate(r.invoiceDate), gstType: r.docType === "bill_of_supply" ? "Without GST" : "With GST", customer: r.customerName ?? "-", gstin: r.gstin ?? "",
      order: r.orderNumber ?? "", po: r.poNumber ?? "", sp: r.salesperson ?? "",
      subtotal: r.subtotal, tax: r.taxAmount, total: r.total, paid: r.paidAmount, out: r.outstanding,
      due: fmtDate(r.dueDate), status: INVOICE_STATUS_LABEL[r.status] ?? r.status,
    });
  }
  const label = `Total (${rows.length} invoice${rows.length === 1 ? "" : "s"}${reg.cancelledCount ? `, ${reg.cancelledCount} cancelled` : ""})`;
  const t = ws.addRow({ number: label, date: reg.periodLabel, subtotal: totals.subtotal, tax: totals.taxAmount, total: totals.total, paid: totals.paidAmount, out: totals.outstanding });
  t.font = { bold: true };

  await audit(db, user.id, "export", "sales_invoices", null, { rows: rows.length, from: f.from ?? null, to: f.to ?? null, salesperson: f.salesperson ?? null });
  return xlsxResponse(wb, `sales-invoices-${reg.periodSlug}.xlsx`);
}
