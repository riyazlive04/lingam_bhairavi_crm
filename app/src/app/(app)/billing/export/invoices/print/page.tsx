import type { ReactNode } from "react";
import { eq } from "drizzle-orm";
import { Download } from "lucide-react";
import { getDb } from "@/db";
import { customers } from "@/db/schema";
import { getActiveCompany } from "@/lib/active-company";
import { requireUser } from "@/lib/auth";
import { getCompany } from "@/lib/billing";
import { getDocPrintBranding } from "@/lib/document-settings";
import { fmtDate, money, todayIST } from "@/lib/format";
import { buttonClass } from "@/components/ui";
import { DocTable, DocumentSheet } from "@/components/patterns";
import { invoiceQuery, type InvoiceSearch } from "../../../invoices/_lib/filters";
import { INVOICE_STATUS_LABEL, invoiceRegister } from "../../_lib/invoice-register";

export const metadata = { title: "Sales invoice register" };

/** Rows printed at most; the Excel download has every row. */
const MAX_ROWS = 3000;

/**
 * Printable list of sales invoices (client meeting, 31 Dec 2026: "the month's invoice report in Excel or PDF").
 * Same filters and rows as the Excel download; the browser's print dialog saves it as a PDF.
 */
export default async function InvoiceRegisterPrintPage({ searchParams }: { searchParams: Promise<InvoiceSearch> }) {
  const user = await requireUser("billing", "invoices");
  const sp = await searchParams;
  const db = await getDb();
  const today = todayIST();
  const co = await getActiveCompany(user);
  const [reg, company, branding] = await Promise.all([invoiceRegister(db, user, co, sp, today), getCompany(db, co), getDocPrintBranding(db, co)]);
  const { rows, totals, filters: f } = reg;
  const [cust] = f.customerId ? await db.select({ name: customers.name }).from(customers).where(eq(customers.id, f.customerId)) : [];
  const query = invoiceQuery(f);
  const listHref = `/billing/invoices${query ? `?${query}` : ""}`;
  const excelHref = `/billing/export/invoices${query ? `?${query}` : ""}`;

  const facts: [ReactNode, ReactNode][] = [["Invoices", `${rows.length}${reg.cancelledCount ? ` (${reg.cancelledCount} cancelled)` : ""}`]];
  if (f.status) facts.push(["Status", INVOICE_STATUS_LABEL[f.status] ?? f.status]);
  if (f.overdue) facts.push(["Status", "Overdue"]);
  if (f.gst) facts.push(["GST", f.gst === "with" ? "With GST" : "Without GST"]);
  if (cust) facts.push(["Customer", cust.name]);
  if (f.q) facts.push(["Search", f.q]);
  const shown = rows.slice(0, MAX_ROWS);

  return (
    <DocumentSheet
      company={{ ...company, logo: branding.logo }}
      title="Sales invoice register"
      numberLabel="Period"
      number={reg.periodLabel}
      date={`Printed ${fmtDate(today)}`}
      meta={facts}
      toolbar={{
        backHref: listHref,
        backLabel: "Back to invoices",
        printLabel: "Print or save PDF",
        actions: <a href={excelHref} className={buttonClass("secondary")}><Download className="icon-sm" aria-hidden /> Download Excel</a>,
      }}
    >
      {rows.length === 0 ? (
        <p className="text-[var(--doc-soft)]">No invoices for this period and these filters.</p>
      ) : (
        <DocTable className="text-[0.75rem]">
          <thead>
            <tr>
              <th>Invoice no.</th><th>Date</th><th>Customer</th><th className="num">Taxable</th><th className="num">GST</th>
              <th className="num">Total</th><th className="num">Outstanding</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.number}>
                <td className="whitespace-nowrap">{r.number}</td>
                <td className="whitespace-nowrap">{fmtDate(r.invoiceDate)}</td>
                <td className="whitespace-normal">{r.customerName ?? "-"}{r.gstin ? <div className="text-[0.6875rem] text-[var(--doc-soft)]">{r.gstin}</div> : null}</td>
                <td className="num">{r.cancelled ? "-" : money(r.subtotal)}</td>
                <td className="num">{r.cancelled ? "-" : money(r.taxAmount)}</td>
                <td className="num">{r.cancelled ? "-" : money(r.total)}</td>
                <td className="num">{r.cancelled || !r.outstanding ? "-" : money(r.outstanding)}</td>
                <td className="whitespace-nowrap">{INVOICE_STATUS_LABEL[r.status] ?? r.status}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={3}>Total ({rows.length - reg.cancelledCount} invoices{reg.cancelledCount ? `, ${reg.cancelledCount} cancelled not counted` : ""})</td>
              <td className="num">{money(totals.subtotal)}</td>
              <td className="num">{money(totals.taxAmount)}</td>
              <td className="num">{money(totals.total)}</td>
              <td className="num">{money(totals.outstanding)}</td>
              <td />
            </tr>
          </tfoot>
        </DocTable>
      )}
      {rows.length > MAX_ROWS && <p className="text-[var(--doc-soft)]">Showing the first {MAX_ROWS} of {rows.length} invoices. Choose fewer dates, or use Download Excel for every row.</p>}
    </DocumentSheet>
  );
}
