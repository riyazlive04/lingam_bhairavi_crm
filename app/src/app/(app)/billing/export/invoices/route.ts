import ExcelJS from "exceljs";
import { getActiveCompany } from "@/lib/active-company";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, salesInvoices, salesOrders, users } from "@/db/schema";
import { canFilterBySalesperson } from "@/lib/salesperson";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getCompany, outstandingOf } from "@/lib/billing";
import { fmtDate, round2, todayIST } from "@/lib/format";
import { invoiceWhere, parseInvoiceFilters, type InvoiceSearch } from "../../invoices/_lib/filters";

export const dynamic = "force-dynamic";

const INR = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00';
const STATUS_LABEL: Record<string, string> = { issued: "Issued", partially_paid: "Part paid", paid: "Paid", cancelled: "Cancelled" };

/** GET /billing/export/invoices?…: the Invoices list as .xlsx, with the same filters as the page (every matching row, oldest first). */
export async function GET(req: Request) {
  const user = await requireUser("billing", "invoices");
  const sp = Object.fromEntries(new URL(req.url).searchParams) as InvoiceSearch;
  const today = todayIST();
  const f = parseInvoiceFilters(sp, today);
  if (!canFilterBySalesperson(user.role)) f.salesperson = user.id; // v9: Sales sees only their own
  const db = await getDb();
  const co = await getActiveCompany(user); // v7: active company
  const where = [...invoiceWhere(f, today), eq(salesInvoices.company, co)];
  const [rows, company] = await Promise.all([
    db.select({
      number: salesInvoices.number, docType: salesInvoices.docType, invoiceDate: salesInvoices.invoiceDate, dueDate: salesInvoices.dueDate,
      subtotal: salesInvoices.subtotal, taxAmount: salesInvoices.taxAmount, total: salesInvoices.total, paidAmount: salesInvoices.paidAmount,
      status: salesInvoices.status, customerName: customers.name, gstin: customers.gstin, orderNumber: salesOrders.number, poNumber: sql<string | null>`coalesce(${salesInvoices.customerPoNumber}, ${salesOrders.customerPoNumber})`,
      salesperson: users.name, // poNumber v9: typed on the invoice, else the order's
    })
      .from(salesInvoices)
      .leftJoin(customers, eq(customers.id, salesInvoices.customerId))
      .leftJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId))
      .leftJoin(users, eq(users.id, salesInvoices.salespersonId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.id)),
    getCompany(db, co),
  ]);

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
  const h = ws.getRow(1);
  h.font = { bold: true };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F3F6" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];

  let sub = 0, tax = 0, total = 0, paid = 0, out = 0;
  for (const r of rows) {
    const cancelled = r.status === "cancelled";
    const o = cancelled ? 0 : outstandingOf(r.total, r.paidAmount);
    ws.addRow({
      number: r.number, date: fmtDate(r.invoiceDate), gstType: r.docType === "bill_of_supply" ? "Without GST" : "With GST", customer: r.customerName ?? "-", gstin: r.gstin ?? "", order: r.orderNumber ?? "", po: r.poNumber ?? "", sp: r.salesperson ?? "",
      subtotal: cancelled ? 0 : r.subtotal, tax: cancelled ? 0 : r.taxAmount, total: cancelled ? 0 : r.total, paid: cancelled ? 0 : r.paidAmount, out: o,
      due: fmtDate(r.dueDate), status: STATUS_LABEL[r.status] ?? r.status,
    });
    if (!cancelled) { sub += Number(r.subtotal); tax += Number(r.taxAmount); total += Number(r.total); paid += Number(r.paidAmount); out += o; }
  }
  const t = ws.addRow({ number: `Total (${rows.length} invoices)`, subtotal: round2(sub), tax: round2(tax), total: round2(total), paid: round2(paid), out: round2(out) });
  t.font = { bold: true };

  const period = f.from && f.to ? (f.from === f.to ? f.from : `${f.from}_to_${f.to}`) : f.from ? `from_${f.from}` : f.to ? `to_${f.to}` : today;
  await audit(db, user.id, "export", "sales_invoices", null, { rows: rows.length, from: f.from ?? null, to: f.to ?? null, salesperson: f.salesperson ?? null });
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="sales-invoices-${period}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
