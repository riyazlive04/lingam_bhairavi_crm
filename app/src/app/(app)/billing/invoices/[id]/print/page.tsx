import Link from "@/components/link";
import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { parseCompany } from "@/lib/companies";
import { asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, deliveries, items, projects, salesInvoiceLines, salesInvoices, salesOrderLines, salesOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { qty, round2 } from "@/lib/format";
import { amountInWords } from "@/lib/billing";
import { printedTerms } from "@/lib/payment-terms";
import { getFormatBranding } from "@/lib/document-settings";
import { compactAddress, getPrintCompany, gstState, inrWords, panFromGstin, phones, upiPayUrl } from "@/lib/print-company";
import { invoiceVerifyLink } from "@/lib/invoice-verify";
import { PayQr, PrintFormat, SignatureImages, tallyDate } from "@/components/print-format";
import { emails } from "@/lib/print-company";
import { uomLabel } from "@/lib/units";
import { invoicePo } from "../../../_lib/invoice-edit-server";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Tax invoice", async () => (await (await getDb()).select({ n: salesInvoices.number }).from(salesInvoices).where(eq(salesInvoices.id, id)))[0]?.n);
}

const nf = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Tally prints amounts without the rupee sign inside the table: 1,560.00 */
const n2 = (v: number) => nf.format(v);
const pctTxt = (r: number) => `${Number.isInteger(r) ? r : r.toFixed(2).replace(/0+$/, "")}`;

/**
 * Tax invoice / bill of supply in the client's Tally format: seller, consignee and buyer on the left, the voucher
 * boxes on the right, the item table with tax and round off rows, amount in words, the HSN/SAC tax summary, bank
 * details, declaration and signatures. All company details come from the invoice's own company profile.
 */
/** GST rule 48: a tax invoice is issued in triplicate */
const INVOICE_COPIES = ["Original", "Duplicate", "Triplicate"];

export default async function InvoicePrintPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ copies?: string }> }) {
  const one = (await searchParams).copies === "1";
  await requireUser("billing", "invoices");
  const { id } = await params;
  const invoiceId = Number(id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({
    inv: salesInvoices, c: customers, po: salesOrders.customerPoNumber, poDate: salesOrders.customerPoDate,
    projectName: projects.name, site: projects.siteAddress,
  })
    .from(salesInvoices)
    .innerJoin(customers, eq(customers.id, salesInvoices.customerId))
    .leftJoin(salesOrders, eq(salesOrders.id, salesInvoices.orderId))
    .leftJoin(projects, eq(projects.id, salesInvoices.projectId))
    .where(eq(salesInvoices.id, invoiceId));
  if (!row) notFound();
  const { inv, c } = row;
  // v9: the PO typed on the invoice, else (older invoices) the order's
  const po = invoicePo(inv, { number: row.po, date: row.poDate });
  const key = parseCompany(inv.company); // v7: the invoice's own company
  const [company, branding, lines, dcs] = await Promise.all([
    getPrintCompany(db, key),
    getFormatBranding(db, key),
    db.select({ l: salesInvoiceLines, name: items.name, hsn: sql<string | null>`coalesce(nullif(${salesInvoiceLines.hsn}, ''), ${items.hsn})`, // v9: the line's HSN, else the item's; the unit chosen on the line, else the order line's, else the item's
      uom: sql<string | null>`coalesce(nullif(${salesInvoiceLines.unit}, ''), nullif(${salesOrderLines.uom}, ''), ${items.uom})`,
      partNo: salesOrderLines.partNo, itemCode: items.code }).from(salesInvoiceLines)
      .leftJoin(items, eq(items.id, salesInvoiceLines.itemId)).leftJoin(salesOrderLines, eq(salesOrderLines.id, salesInvoiceLines.orderLineId)).where(eq(salesInvoiceLines.invoiceId, invoiceId)).orderBy(asc(salesInvoiceLines.id)),
    inv.orderId
      ? db.select({ number: deliveries.number, date: deliveries.date, vehicleNo: deliveries.vehicleNo }).from(deliveries)
        .where(eq(deliveries.orderId, inv.orderId)).orderBy(desc(deliveries.date), desc(deliveries.id))
      : Promise.resolve([] as { number: string; date: string; vehicleNo: string | null }[]),
  ]);

  const noGst = inv.docType === "bill_of_supply";
  const buyerState = gstState(c.gstin, c.state || "Tamil Nadu");
  const intra = company.stateCode && buyerState.code ? company.stateCode === buyerState.code : buyerState.name.toLowerCase() === company.state.toLowerCase();

  // Tax by rate (the item table rows) and by HSN/SAC + rate (the summary); the last row takes any rounding so the sums match the invoice.
  const byRate = new Map<number, number>();
  const byHsn = new Map<string, { hsn: string; rate: number; taxable: number; tax: number }>();
  for (const { l, hsn } of lines) {
    const r = Number(l.gstRate), amt = Number(l.amount), t = (amt * r) / 100;
    byRate.set(r, (byRate.get(r) ?? 0) + t);
    const k = `${hsn ?? ""}|${r}`;
    const cur = byHsn.get(k) ?? { hsn: hsn ?? "", rate: r, taxable: 0, tax: 0 };
    cur.taxable += amt; cur.tax += t;
    byHsn.set(k, cur);
  }
  const taxTotal = Number(inv.taxAmount);
  const rates = [...byRate.entries()].filter(([r]) => r > 0).sort((a, b) => a[0] - b[0]).map(([rate, tax]) => ({ rate, tax: round2(tax) }));
  if (rates.length) rates[rates.length - 1].tax = round2(rates[rates.length - 1].tax + taxTotal - rates.reduce((s, r) => s + r.tax, 0));
  const taxRows: { label: string; rate: number; amount: number }[] = [];
  for (const r of rates) {
    if (intra) {
      const half = round2(r.tax / 2);
      taxRows.push({ label: `Output CGST @${pctTxt(r.rate / 2)}%`, rate: r.rate / 2, amount: half }, { label: `Output SGST @${pctTxt(r.rate / 2)}%`, rate: r.rate / 2, amount: round2(r.tax - half) });
    } else taxRows.push({ label: `Output IGST @${pctTxt(r.rate)}%`, rate: r.rate, amount: r.tax });
  }
  const summary = [...byHsn.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate).map((h) => {
    const tax = round2(h.tax), half = round2(tax / 2);
    return { ...h, taxable: round2(h.taxable), tax, cgst: half, sgst: round2(tax - half) };
  });
  const sumTaxable = round2(summary.reduce((s, h) => s + h.taxable, 0));
  const roundOff = round2(Number(inv.total) - Number(inv.subtotal) - (noGst ? 0 : taxTotal));
  const uoms = new Set(lines.map(({ uom }) => uom ?? "Nos"));
  const totalQty = lines.reduce((s, { l }) => s + Number(l.qty), 0);
  // typed by the team, printed exactly as typed (text, a number or both); blank stays blank (client, 26 Dec 2026)
  const paymentText = printedTerms(inv.paymentTerms);
  const dcNos = dcs.map((d) => d.number).join(", ");
  const vehicle = dcs.find((d) => d.vehicleNo)?.vehicleNo ?? "";
  // blank space under short invoices for the descriptions (the compact addresses freed it), but never so much that
  // the bank details and signature spill onto a second page
  const pad = Math.max(0, 8 - lines.length - taxRows.length - (roundOff ? 1 : 0));

  // QR: UPI "Scan to pay" when the company has a UPI ID, else the public check of this invoice, else none
  const pay = upiPayUrl(company.upiId, company.name, Number(inv.total));
  const verifyLink = pay ? "" : await invoiceVerifyLink(inv.id);
  const hasQr = !!pay || !!verifyLink;
  const qr = <PayQr upiId={company.upiId} payee={company.name} amount={Number(inv.total)} verifyUrl={verifyLink} size="22mm" />;

  const box = (label: string, value: ReactNode) => (<><div className="lbl">{label}</div><div className="val">{value || " "}</div></>);
  // Addresses print as one wrapped paragraph ("Glrsno 325, Doorno 11/3q, ...") so the item descriptions get the room
  const billTo = compactAddress(c.address, c.city);
  const shipTo = row.site ? compactAddress(row.site) : billTo;
  const sameAsBuyer = shipTo === billTo;
  const pan = panFromGstin(c.gstin);
  const taxIds = <div>GSTIN/UIN : <span className="b">{c.gstin || "Unregistered"}</span>{pan ? <>{" \u00b7 "}PAN : {pan}</> : null}</div>;
  const stateLine = `${buyerState.name}${buyerState.code ? `, Code : ${buyerState.code}` : ""}`;

  return (
    <PrintFormat
      variant="inv"
      title={noGst ? "Bill of Supply" : "Tax Invoice"}
      watermark={inv.status === "cancelled" ? "Cancelled" : undefined}
      toolbar={{ backHref: `/billing/invoices/${inv.id}`, backLabel: `Back to ${inv.number}` }}
      copies={one ? [INVOICE_COPIES[0]] : INVOICE_COPIES}
      screenControls={
        <Link href={one ? `/billing/invoices/${inv.id}/print` : `/billing/invoices/${inv.id}/print?copies=1`} className="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300" data-help="inv-print-copies">
          {one ? "Print all 3 copies" : "Print the original only"}
        </Link>
      }
    >
      {/* Seller, consignee and buyer (left) beside the voucher boxes (right) */}
      <table className="pf-box" data-help="inv-print-header">
        <colgroup><col style={{ width: "50%" }} /><col style={{ width: "25%" }} /><col style={{ width: "25%" }} /></colgroup>
        <tbody>
          <tr>
            <td rowSpan={3}>
              <div className="seller">
                {/* eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings or a bundled brand file */}
                <img className="seller-logo" src={branding.letterhead} alt="" />
                <div>
                  <div className="b up">{company.name}</div>
                  {company.address && <div className="pre">{company.address}</div>}
                  {company.gstin && <div>GSTIN/UIN: {company.gstin}</div>}
                  <div>State Name : {company.state}{company.stateCode ? `, Code : ${company.stateCode}` : ""}</div>
                  {phones(company) && <div>Contact : {phones(company)}</div>}
                  {company.email && <div>E-Mail : {emails(company)}</div>}
                </div>
              </div>
            </td>
            <td>{box(noGst ? "Bill No." : "Invoice No.", inv.number)}</td>
            <td>{box("Dated", tallyDate(inv.invoiceDate))}</td>
          </tr>
          <tr>
            <td>{box("Delivery Note", dcNos)}</td>
            <td>{box("Mode/Terms of Payment", paymentText)}</td>
          </tr>
          <tr>
            <td>{box("Reference No. & Date.", `${inv.number} dt. ${tallyDate(inv.invoiceDate)}`)}</td>
            <td>{box("Other References", row.projectName ?? "")}</td>
          </tr>
          <tr>
            <td rowSpan={3}>
              <div className="lbl">Consignee (Ship to)</div>
              <div className="b">{c.name}</div>
              {sameAsBuyer ? <div className="i">Same as Buyer (Bill to) below</div> : <>
                {shipTo && <div>{shipTo}</div>}
                {taxIds}
                <div>State Name : {stateLine}</div>
              </>}
            </td>
            <td>{box("Buyer's Order No.", po.number ?? "")}</td>
            <td>{box("Dated", tallyDate(po.date))}</td>
          </tr>
          <tr>
            <td>{box("Dispatch Doc No.", dcNos)}</td>
            <td>{box("Delivery Note Date", tallyDate(dcs[0]?.date))}</td>
          </tr>
          <tr>
            <td>{box("Dispatched through", vehicle)}</td>
            <td>{box("Destination", c.city || "")}</td>
          </tr>
          <tr>
            <td>
              <div className="lbl">Buyer (Bill to)</div>
              <div className="b">{c.name}</div>
              {billTo && <div>{billTo}</div>}
              {taxIds}
              <div>State Name : {stateLine} {" \u00b7 "} Place of Supply : {buyerState.name}</div>
            </td>
            <td colSpan={2}><div className="lbl">Terms of Delivery</div></td>
          </tr>
        </tbody>
      </table>

      {/* Item table: header repeats on every page; tax, round off and total rows as Tally prints them */}
      <table className="items" data-help="inv-print-lines">
        <colgroup>
          <col style={{ width: "7mm" }} /><col />
          <col style={{ width: "14mm" }} /><col style={{ width: "15mm" }} />
          {!noGst && <col style={{ width: "19mm" }} />}
          <col style={{ width: "18mm" }} /><col style={{ width: "9mm" }} /><col style={{ width: "26mm" }} />
        </colgroup>
        <thead>
          <tr>
            <th>Sl<br />No.</th><th>Description of<br />Goods/Services</th><th>HSN/SAC</th><th>Quantity</th>
            {!noGst && <th>Rate<br /><span style={{ fontSize: "7pt" }}>(Incl. of Tax)</span></th>}
            <th>Rate</th><th>per</th><th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ l, name, hsn, uom, partNo, itemCode }, i) => {
            const [first, ...rest] = String(l.description ?? "").split(/\r?\n/);
            const useName = !!name && name.trim().toLowerCase() !== first.trim().toLowerCase();
            const bold = useName ? name : first;
            const detail = useName ? l.description : rest.join("\n");
            const incl = Number(l.rate) * (1 + Number(l.gstRate) / 100);
            return (
              <tr key={l.id} className={String(l.description ?? "").length > 500 ? "long" : undefined}>
                <td className="r">{i + 1}</td>
                <td><div className="b">{bold}</div>{itemCode && <div>Part No. {itemCode}</div>}{partNo && <div>Customer Part No. {partNo}</div>}{detail && <div className="i pre" style={{ paddingLeft: "3mm" }}>{detail}</div>}</td>
                <td>{hsn ?? ""}</td>
                <td className="r b nw">{qty(l.qty)} {uomLabel(uom)}</td>
                {!noGst && <td className="r tab nw">{n2(incl)}</td>}
                <td className="r tab nw">{n2(Number(l.rate))}</td>
                <td>{uomLabel(uom)}</td>
                <td className="r tab nw">{n2(Number(l.amount))}</td>
              </tr>
            );
          })}
          {!noGst && (
            <tr>
              <td /><td /><td /><td /><td /><td /><td />
              <td className="r tab" style={{ borderTop: "0.75pt solid #000" }}>{n2(Number(inv.subtotal))}</td>
            </tr>
          )}
          {!noGst && taxRows.map((t) => (
            <tr key={t.label}>
              <td /><td className="r b i">{t.label}</td><td /><td /><td />
              <td className="r">{pctTxt(t.rate)}</td><td>%</td>
              <td className="r b tab">{n2(t.amount)}</td>
            </tr>
          ))}
          {roundOff !== 0 && (
            <tr>
              <td /><td className="r b i">ROUND OFF</td><td /><td />{!noGst && <td />}<td /><td />
              <td className="r b tab">{roundOff < 0 ? `(-)${n2(-roundOff)}` : n2(roundOff)}</td>
            </tr>
          )}
          {/* always present: on paper this row stretches so each copy fills its A4 page, as Tally's invoice does */}
          <tr className="pad"><td style={{ height: `${pad * 4}mm` }} /><td /><td /><td />{!noGst && <td />}<td /><td /><td /></tr>
          <tr className="tot">
            <td /><td className="r">Total</td><td />
            <td className="r b nw">{qty(totalQty)} {uoms.size === 1 ? uomLabel([...uoms][0]) : ""}</td>
            {!noGst && <td />}<td /><td />
            <td className="r b nw" style={{ fontSize: "9.5pt" }}>₹ {n2(Number(inv.total))}</td>
          </tr>
        </tbody>
      </table>

      <div className="pf-keep" data-help="inv-print-totals">
        <table className="open" style={{ borderLeft: "0.75pt solid #000", borderRight: "0.75pt solid #000" }}>
          <tbody>
            <tr>
              <td style={{ border: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span className="lbl">Amount Chargeable (in words)</span><span className="i">E. &amp; O.E</span></div>
                <div className="b" style={{ fontSize: "10pt" }}>{inrWords(amountInWords(Number(inv.total)))}</div>
              </td>
            </tr>
          </tbody>
        </table>

        {noGst ? (
          <table className="open" style={{ borderLeft: "0.75pt solid #000", borderRight: "0.75pt solid #000", borderTop: "0.75pt solid #000" }}>
            {hasQr && <colgroup><col /><col style={{ width: "32mm" }} /></colgroup>}
            <tbody><tr>
              <td style={{ border: 0, verticalAlign: "middle" }}><span className="b">Bill of supply.</span> No GST is charged on this bill.</td>
              {hasQr && <td className="c" style={{ border: 0, borderLeft: "0.75pt solid #000", padding: "1.5mm" }}>{qr}</td>}
            </tr></tbody>
          </table>
        ) : (
          <table className="hsn" style={{ borderTop: "0.75pt solid #000" }}>
            <colgroup>
              {hasQr && <col style={{ width: "30mm" }} />}
              <col /><col style={{ width: "22mm" }} />
              {intra ? <><col style={{ width: "11mm" }} /><col style={{ width: "19mm" }} /><col style={{ width: "11mm" }} /><col style={{ width: "19mm" }} /></>
                : <><col style={{ width: "12mm" }} /><col style={{ width: "21mm" }} /></>}
              <col style={{ width: "22mm" }} />
            </colgroup>
            <tbody>
              <tr>
                {hasQr && (
                  <td rowSpan={summary.length + 3} className="c" style={{ verticalAlign: "middle", border: "0.75pt solid #000" }}>{qr}</td>
                )}
                <th rowSpan={2}>HSN/SAC</th><th rowSpan={2}>Taxable<br />Value</th>
                {intra ? <><th colSpan={2}>CGST</th><th colSpan={2}>SGST/UTGST</th></> : <th colSpan={2}>IGST</th>}
                <th rowSpan={2}>Total<br />Tax Amount</th>
              </tr>
              <tr>
                {intra ? <><th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th></> : <><th>Rate</th><th>Amount</th></>}
              </tr>
              {summary.map((h) => (
                <tr key={`${h.hsn}|${h.rate}`}>
                  <td>{h.hsn}</td><td className="r tab">{n2(h.taxable)}</td>
                  {intra
                    ? <><td className="r">{pctTxt(h.rate / 2)}%</td><td className="r tab">{n2(h.cgst)}</td><td className="r">{pctTxt(h.rate / 2)}%</td><td className="r tab">{n2(h.sgst)}</td></>
                    : <><td className="r">{pctTxt(h.rate)}%</td><td className="r tab">{n2(h.tax)}</td></>}
                  <td className="r tab">{n2(h.tax)}</td>
                </tr>
              ))}
              <tr className="tot">
                <td className="r">Total</td><td className="r tab">{n2(sumTaxable)}</td>
                {intra
                  ? <><td /><td className="r tab">{n2(round2(taxTotal / 2))}</td><td /><td className="r tab">{n2(round2(taxTotal - round2(taxTotal / 2)))}</td></>
                  : <><td /><td className="r tab">{n2(taxTotal)}</td></>}
                <td className="r tab">{n2(taxTotal)}</td>
              </tr>
            </tbody>
          </table>
        )}

      </div>
      <div className="pf-keep">
        <table className="open" style={{ borderLeft: "0.75pt solid #000", borderRight: "0.75pt solid #000", borderTop: "0.75pt solid #000" }} data-help="inv-print-terms">
          <colgroup><col style={{ width: "50%" }} /><col style={{ width: "50%" }} /></colgroup>
          <tbody>
            {!noGst && (
              <tr><td colSpan={2} style={{ border: 0 }}>Tax Amount (in words) : <span className="b">{inrWords(amountInWords(taxTotal))}</span></td></tr>
            )}
            <tr>
              <td style={{ border: 0, verticalAlign: "bottom", paddingTop: "1.5mm" }}>
                {inv.notes && <div className="pre" style={{ marginBottom: "2mm" }}><span className="b">Remarks:</span> {inv.notes}</div>}
                <div style={{ textDecoration: "underline" }}>Declaration</div>
                <div>{noGst ? "No GST is charged on this bill of supply. " : ""}{company.declaration}</div>
              </td>
              <td style={{ border: 0, paddingTop: "1.5mm" }}>
                <div>Company&apos;s Bank Details</div>
                <table className="kv">
                  <colgroup><col style={{ width: "31mm" }} /><col /></colgroup>
                  <tbody>
                    <tr><td>A/c Holder&apos;s Name</td><td>: <span className="b">{company.bank.accountName || company.name}</span></td></tr>
                    <tr><td>Bank Name</td><td>: <span className="b">{company.bank.bankName}</span></td></tr>
                    <tr><td>A/c No.</td><td>: <span className="b">{company.bank.accountNo}</span></td></tr>
                    <tr><td>Branch &amp; IFS Code</td><td>: <span className="b">{[company.bank.branch, company.bank.ifsc].filter(Boolean).join(" & ")}</span></td></tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
        <table className="pf-box">
          <colgroup><col style={{ width: "50%" }} /><col style={{ width: "50%" }} /></colgroup>
          <tbody>
            <tr>
              <td style={{ height: "16mm" }}>Customer&apos;s Seal and Signature</td>
              <td>
                <div className="r b">for {company.name.toUpperCase()}</div>
                <SignatureImages signatory={branding.signatory} height="10mm" />
                <div className="r">{branding.signatory.name ? `${branding.signatory.name}, ` : ""}Authorised Signatory</div>
              </td>
            </tr>
          </tbody>
        </table>
        <p className="foot">This is a Computer Generated Invoice</p>
      </div>
    </PrintFormat>
  );
}
