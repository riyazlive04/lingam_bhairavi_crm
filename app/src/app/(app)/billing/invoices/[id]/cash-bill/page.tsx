import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { notFound, redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, items, salesInvoiceLines, salesInvoices } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { parseCompany } from "@/lib/companies";
import { qty } from "@/lib/format";
import { getFormatBranding } from "@/lib/document-settings";
import { getPrintCompany, upiPayUrl } from "@/lib/print-company";
import { invoiceVerifyLink } from "@/lib/invoice-verify";
import { cashBillParty, cashBillWords, getCashBillSettings } from "@/lib/cash-bill";
import { PayQr, PrintFormat, SignatureImages, dmy } from "@/components/print-format";
import { emails } from "@/lib/print-company";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Cash bill", async () => (await (await getDb()).select({ n: salesInvoices.number }).from(salesInvoices).where(eq(salesInvoices.id, id)))[0]?.n);
}

const nf = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n2 = (v: number) => nf.format(v);
/** at least this many item rows, so a one-line bill still fills the box like the paper form */
const MIN_ROWS = 6;

/**
 * LBE's own cash bill (from their sample): one bordered A4 table with the company heading, the buyer and bill
 * number, the items, total in words, the payment note, bank details and the signatory. Any bill without GST can
 * print in this format. Company details come from the bill's own company profile; the payment note from Settings,
 * Documents.
 */
export default async function CashBillPrintPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("billing", "invoices");
  const { id } = await params;
  const invoiceId = Number(id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({ inv: salesInvoices, c: customers }).from(salesInvoices)
    .innerJoin(customers, eq(customers.id, salesInvoices.customerId)).where(eq(salesInvoices.id, invoiceId));
  if (!row) notFound();
  const { inv, c } = row;
  // a tax invoice carries GST, which this format has no place for
  if (inv.docType !== "bill_of_supply") redirect(`/billing/invoices/${inv.id}/print`);
  const key = parseCompany(inv.company);
  const [company, branding, settings, lines] = await Promise.all([
    getPrintCompany(db, key),
    getFormatBranding(db, key),
    getCashBillSettings(db, key),
    db.select({ l: salesInvoiceLines, uom: items.uom }).from(salesInvoiceLines).leftJoin(items, eq(items.id, salesInvoiceLines.itemId))
      .where(eq(salesInvoiceLines.invoiceId, invoiceId)).orderBy(asc(salesInvoiceLines.id)),
  ]);
  const party = cashBillParty(inv, c);
  const totalQty = lines.reduce((s, { l }) => s + Number(l.qty), 0);
  const total = Number(inv.total);
  const pad = Math.max(0, MIN_ROWS - lines.length);
  const bank = company.bank;
  // QR: UPI "Scan to pay" when the company has a UPI ID, else the public check of this bill, else none
  const verifyLink = upiPayUrl(company.upiId, company.name, total) ? "" : await invoiceVerifyLink(inv.id);

  return (
    <PrintFormat variant="cb" watermark={inv.status === "cancelled" ? "Cancelled" : undefined}
      toolbar={{ backHref: `/billing/invoices/${inv.id}`, backLabel: `Back to ${inv.number}` }}>
      <table className="cb" data-help="cb-print">
        <colgroup>
          <col style={{ width: "16mm" }} /><col /><col style={{ width: "22mm" }} /><col style={{ width: "18mm" }} /><col style={{ width: "27mm" }} /><col style={{ width: "30mm" }} />
        </colgroup>
        <tbody>
          <tr><td colSpan={6} className="ttl">CASH BILL</td></tr>
          <tr><td colSpan={6} className="co">
            <div className="cb-head">
              {/* eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings or a bundled brand file */}
              <img src={branding.letterhead} alt="" />
              <span>M/s. {company.name.toUpperCase()}</span>
            </div>
          </td></tr>
          <tr><td colSpan={6} className="ctr pre">{company.address}</td></tr>
          <tr className="gap"><td colSpan={6} /></tr>
          <tr><td colSpan={6}>E-Mail : {emails(company)}</td></tr>
          <tr><td colSpan={6}>GSTIN/UIN: {company.gstin}</td></tr>
          <tr>
            <td colSpan={3} className="party">
              <div>To,</div>
              <div>Name: <b>{party.name}</b></div>
              <div />
              <div>Contact No: {party.phone}</div>
            </td>
            <td colSpan={3} className="party">
              <div>Ref. No: <b>{inv.number}</b></div>
              <div>Date: <b>{dmy(inv.invoiceDate, "/")}</b></div>
            </td>
          </tr>
          <tr>
            <th className="nw">Sl.no.</th><th>Product/Service</th><th>Quantity</th><th>Unit</th><th>Cost</th><th>Total</th>
          </tr>
          {lines.map(({ l, uom }, i) => (
            <tr key={l.id}>
              <td className="ctr">{i + 1}</td>
              <td className="pre">{l.description}</td>
              <td className="ctr">{qty(l.qty)}</td>
              <td className="ctr">{l.unit || uom || "Nos"}</td>
              <td className="r tab">{n2(Number(l.rate))}</td>
              <td className="r tab">{n2(Number(l.amount))}</td>
            </tr>
          ))}
          {Array.from({ length: pad }, (_, i) => (
            <tr key={`pad${i}`} className="pad"><td /><td /><td /><td /><td /><td /></tr>
          ))}
          <tr className="tot">
            <td /><td className="r">Total</td><td className="ctr">{qty(totalQty)}</td><td /><td />
            <td className="r tab">{n2(total)}</td>
          </tr>
          <tr><td colSpan={6}>Total in words: <b>{cashBillWords(total)}.</b></td></tr>
          <tr><td colSpan={6}>{settings.paymentNote}</td></tr>
          <tr>
            <td colSpan={3}>
              <div className="cb-bank">
                <div style={{ minWidth: 0 }}>
                  <div className="b" style={{ marginBottom: "1mm" }}>Bank Details{bank.bankName ? `: ${bank.bankName}` : ""}</div>
                  <table className="bank"><tbody>
                    <tr><td>A/c. Name</td><td>: {bank.accountName || company.name}</td></tr>
                    <tr><td>A/c No</td><td>: {bank.accountNo}</td></tr>
                    <tr><td>Branch &amp; IFSC</td><td>: {[bank.branch, bank.ifsc].filter(Boolean).join(" & ")}</td></tr>
                  </tbody></table>
                </div>
                <PayQr upiId={company.upiId} payee={company.name} amount={total} verifyUrl={verifyLink} size="20mm" />
              </div>
            </td>
            <td colSpan={3} className="ctr">
              <div className="b">for {company.name.toUpperCase()}</div>
              <SignatureImages signatory={branding.signatory} height="16mm" />
              <div>{branding.signatory.name ? `${branding.signatory.name}, ` : ""}Authorized Signatory</div>
            </td>
          </tr>
        </tbody>
      </table>
    </PrintFormat>
  );
}
