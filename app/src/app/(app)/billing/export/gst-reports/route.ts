import ExcelJS from "exceljs";
import { getActiveCompany } from "@/lib/active-company";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { AGEING_LABELS, getCompany, gstFilterDocType, outstandingOf } from "@/lib/billing";
import { fmtDate, todayIST } from "@/lib/format";
import { RECEIPT_KIND_LABEL, hsnSummary, loadHsnLines, loadOpenInvoices, loadReceipts, loadRegister, monthlySummary, paymentsSplit, receivablesSplit, registerTotals, sideOf } from "@/lib/gst-reports";
import { getPrintCompany } from "@/lib/print-company";
import { isDate } from "../../invoices/_lib/filters";

export const dynamic = "force-dynamic";

const INR = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00';
const fyStart = (d: string) => (Number(d.slice(5, 7)) >= 4 ? `${d.slice(0, 4)}-04-01` : `${Number(d.slice(0, 4)) - 1}-04-01`);

function sheet(wb: ExcelJS.Workbook, name: string, cols: Partial<ExcelJS.Column>[]) {
  const ws = wb.addWorksheet(name);
  ws.columns = cols;
  const h = ws.getRow(1);
  h.font = { bold: true };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F3F6" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return ws;
}
const money = (header: string, key: string, width = 16): Partial<ExcelJS.Column> => ({ header, key, width, style: { numFmt: INR } });
const bold = (r: ExcelJS.Row) => { r.font = { bold: true }; };

/** GET /billing/export/gst-reports?from&to&gst: the GST reports as one workbook (sales register, receivables split, payments received, monthly summary, HSN summary). */
export async function GET(req: Request) {
  const user = await requireUser("billing", "gst");
  const sp = new URL(req.url).searchParams;
  const today = todayIST();
  let from = isDate(sp.get("from") ?? "") ? sp.get("from")! : fyStart(today);
  let to = isDate(sp.get("to") ?? "") ? sp.get("to")! : today;
  if (from > to) [from, to] = [to, from];
  const gst = sp.get("gst") ?? undefined;
  const docType = gstFilterDocType(gst);
  const db = await getDb();
  const co = await getActiveCompany(user); // v7: active company
  const [register, open, receipts, company, hsnLines] = await Promise.all([
    loadRegister(db, { from, to, docType, company: co }), loadOpenInvoices(db, docType, co), loadReceipts(db, { from, to, docType, company: co }), getCompany(db, co),
    getPrintCompany(db, co).then((c) => loadHsnLines(db, { from, to, docType, company: co }, c.state || "Tamil Nadu")),
  ]);

  const wb = new ExcelJS.Workbook();
  wb.creator = company.name;
  wb.created = new Date();
  const label = (d: string) => (d === "bill_of_supply" ? "Without GST" : "With GST");

  // 1. Sales register
  const s1 = sheet(wb, "Sales register", [
    { header: "Bill no.", key: "no", width: 22 }, { header: "Date", key: "date", width: 13 }, { header: "GST", key: "type", width: 13 },
    { header: "Customer", key: "cust", width: 36 }, { header: "GSTIN", key: "gstin", width: 18 },
    money("Taxable / amount", "taxable"), money("GST", "gst", 14), money("Total", "total"), money("Received", "paid"), money("Outstanding", "out"),
    { header: "Status", key: "status", width: 14 },
  ]);
  for (const r of register) {
    const c = r.status === "cancelled";
    s1.addRow({ no: r.number, date: fmtDate(r.invoiceDate), type: label(r.docType), cust: r.customerName ?? "-", gstin: r.gstin ?? "",
      taxable: c ? 0 : r.subtotal, gst: c ? 0 : r.taxAmount, total: c ? 0 : r.total, paid: c ? 0 : r.paidAmount, out: c ? 0 : outstandingOf(r.total, r.paidAmount),
      status: c ? "Cancelled" : r.status.replace("_", " ") });
  }
  const t = registerTotals(register);
  s1.addRow({});
  for (const [k, l] of [["with", "With GST"], ["without", "Without GST"], ["all", "Total"]] as const)
    bold(s1.addRow({ no: `${l} (${t[k].count})`, taxable: t[k].taxable, gst: t[k].gst, total: t[k].total, paid: t[k].received, out: t[k].outstanding }));

  // 2. Receivables split (as on today)
  const rs = receivablesSplit(open, today);
  const s2 = sheet(wb, "Receivables split", [
    { header: "Customer", key: "name", width: 38 }, money("With GST", "with"), money("Without GST", "without"), money("Total due", "total"),
    money("Overdue", "od"), { header: "Oldest overdue (days)", key: "days", width: 20 }, { header: "Open bills", key: "n", width: 12 },
  ]);
  for (const r of rs.rows) s2.addRow({ name: r.name, with: r.with, without: r.without, total: r.total, od: r.overdue, days: r.maxDaysOverdue || "", n: r.invoices });
  bold(s2.addRow({ name: "Total", with: rs.totals.with, without: rs.totals.without, total: rs.totals.total, od: rs.totals.overdue }));
  s2.addRow({});
  bold(s2.addRow({ name: "Ageing (as on today)" }));
  for (const k of ["with", "without"] as const) s2.addRow([k === "with" ? "With GST" : "Without GST", ...AGEING_LABELS.map(([b]) => rs.ageing[k][b])]);
  s2.addRow(["", ...AGEING_LABELS.map(([, l]) => l)]).font = { italic: true };

  // 3. Payments received
  const ps = paymentsSplit(receipts);
  const s3 = sheet(wb, "Payments received", [
    { header: "Date", key: "date", width: 13 }, { header: "Against", key: "kind", width: 26 }, { header: "Mode", key: "mode", width: 10 }, money("Amount", "amt"),
  ]);
  for (const r of receipts) s3.addRow({ date: fmtDate(r.date), kind: RECEIPT_KIND_LABEL[r.salesInvoiceId ? sideOf(r.docType) : "advance"], mode: r.mode.toUpperCase(), amt: r.amount });
  s3.addRow({});
  for (const k of ["with", "without", "advance"] as const) bold(s3.addRow({ kind: RECEIPT_KIND_LABEL[k], amt: ps.byKind[k] }));
  bold(s3.addRow({ kind: "Total received", amt: ps.total }));

  // 4. Monthly summary
  const s4 = sheet(wb, "Monthly summary", [
    { header: "Month", key: "m", width: 10 }, money("GST sales: taxable", "gt"), money("GST collected", "tax"), money("GST sales: total", "gtot"),
    money("Sales without GST", "ng"), money("Received: GST bills", "rw"), money("Received: without GST", "rwo"), money("Received: advances", "ra"), money("Still due", "out"),
  ]);
  for (const m of monthlySummary(register, receipts))
    s4.addRow({ m: m.month, gt: m.gstTaxable, tax: m.gstTax, gtot: m.gstTotal, ng: m.noGstTotal, rw: m.receivedWith, rwo: m.receivedWithout, ra: m.receivedAdvance, out: m.outstanding });

  // 5. v9: HSN summary (the line's HSN, else the item's)
  const hs = hsnSummary(hsnLines);
  const s5 = sheet(wb, "HSN summary", [
    { header: "HSN/SAC", key: "hsn", width: 14 }, { header: "GST %", key: "rate", width: 8 }, { header: "Bills", key: "bills", width: 8 }, { header: "Quantity", key: "qty", width: 12 },
    money("Taxable value", "taxable"), money("IGST", "igst", 14), money("CGST", "cgst", 14), money("SGST", "sgst", 14), money("Total value", "total"),
  ]);
  for (const r of hs.rows) s5.addRow({ hsn: r.hsn || "No HSN", rate: r.gstRate, bills: r.invoices, qty: r.qty, taxable: r.taxable, igst: r.igst, cgst: r.cgst, sgst: r.sgst, total: r.total });
  bold(s5.addRow({ hsn: "Total", taxable: hs.totals.taxable, igst: hs.totals.igst, cgst: hs.totals.cgst, sgst: hs.totals.sgst, total: hs.totals.total }));
  if (hs.noHsn.lines) s5.addRow({ hsn: `${hs.noHsn.lines} line${hs.noHsn.lines === 1 ? "" : "s"} on ${hs.noHsn.invoices} bill${hs.noHsn.invoices === 1 ? "" : "s"} have no HSN. Add it to the items before filing.` });

  await audit(db, user.id, "export", "gst_reports", null, { from, to, gst: gst ?? null, invoices: register.length, receipts: receipts.length });
  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="gst-reports-${from}_to_${to}${gst ? `-${gst}-gst` : ""}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
