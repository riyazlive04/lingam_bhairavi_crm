import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, items, proformaInvoiceLines, proformaInvoices, salesOrderLines, salesOrders } from "@/db/schema";
import { parseCompany } from "@/lib/companies";
import { qty, round2 } from "@/lib/format";
import { amountInWords } from "@/lib/billing";
import { getFormatBranding } from "@/lib/document-settings";
import { getPrintCompany, gstState, rupeesWordsAfter, stateLabel } from "@/lib/print-company";
import { advanceDescription, priceProforma, proformaTerms, requestedAmount, splitTax, taxByRate } from "@/lib/proforma";
import { FormatHeader, FormatParty, PayQr, PrintFormat, SignatureImages, dmy } from "@/components/print-format";

const nf = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** "₹ 1,000.00", as the client's proforma prints amounts */
const rs = (v: number) => `₹ ${nf.format(round2(v))}`;
const pctTxt = (r: number) => `${Number.isInteger(r) ? r : r.toFixed(2).replace(/0+$/, "")}%`;

/**
 * Proforma invoice in the client's own format (the framed purchase order and challan style): logo and company at the
 * top, "Proforma Invoice For" and "Proforma Invoice Details" bars, every order line with the total, then amount in
 * words beside Sub Total, Tax and Total, the tax type table beside the Description (the advance asked for), and bank
 * details with the UPI QR, terms with the customer PO, and the signatory. Shared by the billing print page and the
 * order page's view for people outside billing.
 */
export async function ProformaPrint({ proformaId, orderId, backHref, backLabel }: { proformaId: number; orderId?: number; backHref?: string; backLabel?: string }) {
  if (!Number.isInteger(proformaId) || proformaId <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({ p: proformaInvoices, c: customers, po: salesOrders.customerPoNumber, poDate: salesOrders.customerPoDate })
    .from(proformaInvoices)
    .innerJoin(customers, eq(customers.id, proformaInvoices.customerId))
    .innerJoin(salesOrders, eq(salesOrders.id, proformaInvoices.orderId))
    .where(eq(proformaInvoices.id, proformaId));
  if (!row || (orderId && row.p.orderId !== orderId)) notFound();
  const { p, c } = row;
  const key = parseCompany(p.company);
  const [company, branding, lineRows] = await Promise.all([
    getPrintCompany(db, key),
    getFormatBranding(db, key),
    // our part number (the item code, the same in the BOQ, order and stock) and the customer's part number from the order line
    db.select({ l: proformaInvoiceLines, itemCode: items.code, partNo: salesOrderLines.partNo }).from(proformaInvoiceLines)
      .leftJoin(items, eq(items.id, proformaInvoiceLines.itemId))
      .leftJoin(salesOrderLines, eq(salesOrderLines.id, proformaInvoiceLines.orderLineId))
      .where(eq(proformaInvoiceLines.proformaId, p.id))
      .orderBy(asc(proformaInvoiceLines.sortOrder), asc(proformaInvoiceLines.id)),
  ]);
  const lines = lineRows.map((r) => ({ ...r.l, itemCode: r.itemCode, partNo: r.partNo }));

  // Always the full lines and totals (a proforma raised before 0024 in percent mode stored only the advance share)
  const priced = priceProforma(lines.map((l) => ({ qty: Number(l.qty), rate: Number(l.rate), gstRate: Number(l.gstRate), hsn: l.hsn })));
  const legacyShare = p.billMode === "percent" && p.advanceAmount == null;
  const subtotal = legacyShare ? priced.subtotal : Number(p.subtotal);
  const taxTotal = legacyShare ? priced.taxAmount : Number(p.taxAmount);
  const total = legacyShare ? priced.total : Number(p.total);
  const rates = taxByRate(priced.groups, taxTotal);
  const taxRows = rates.flatMap((r) => {
    if (!p.intraState) return [{ type: "IGST", taxable: r.taxable, rate: r.rate, tax: r.tax }];
    const s = splitTax(r.tax, true);
    return [{ type: "SGST", taxable: r.taxable, rate: r.rate / 2, tax: s.sgst }, { type: "CGST", taxable: r.taxable, rate: r.rate / 2, tax: s.cgst }];
  });
  const description = p.notes || (p.billMode === "percent" && p.billPct != null ? advanceDescription(Number(p.billPct), requestedAmount(p), legacyShare) : "");
  const terms = proformaTerms(row.po, p.terms);
  const buyerState = gstState(c.gstin, c.state || "Tamil Nadu");
  const totalQty = lines.reduce((s, l) => s + Number(l.qty), 0);
  const pad = Math.max(0, 6 - lines.length);
  const bank = company.bank;
  const bankName = [bank.bankName, bank.branch].filter(Boolean).join(", ");

  return (
    <PrintFormat
      variant="po"
      title="Proforma Invoice"
      watermark={p.status === "cancelled" ? "Cancelled" : undefined}
      toolbar={backHref ? { backHref, backLabel: backLabel ?? `Back to ${p.number}` } : undefined}
    >
      <div className="frame" data-help="pi-print-header">
        <FormatHeader company={company} logo={branding.letterhead} />
        <FormatParty
          left="Proforma Invoice For" right="Proforma Invoice Details"
          party={{ name: c.name, address: [c.address, c.city && !(c.address ?? "").toLowerCase().includes(c.city.toLowerCase()) ? c.city : null, "India"].filter(Boolean).join("\n"), gstin: c.gstin, state: stateLabel(buyerState) }}
          facts={[["Proforma Invoice No.", p.number], ["Date", dmy(p.proformaDate)], ...(row.po ? [["Customer PO No.", `${row.po}${row.poDate ? ` dt. ${dmy(row.poDate)}` : ""}`] as [string, string]] : []), ["Place of supply", stateLabel(buyerState)]]}
        />

        <table className="items" data-help="pi-print-lines">
          <colgroup>
            <col style={{ width: "6%" }} /><col style={{ width: "32%" }} /><col style={{ width: "12%" }} /><col style={{ width: "11%" }} />
            <col style={{ width: "8%" }} /><col style={{ width: "14%" }} /><col style={{ width: "17%" }} />
          </colgroup>
          <thead>
            <tr><th className="nw">S.No.</th><th>Product Description</th><th>HSN/ SAC</th><th className="r">Quantity</th><th className="r">Unit</th><th className="r">Price/ Unit</th><th className="r">Amount</th></tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id} className={(l.description ?? "").length > 500 ? "long" : undefined}>
                <td>{i + 1}</td>
                <td><div className="desc pre">{l.description}</div>{l.itemCode && <div>Part No. {l.itemCode}</div>}{l.partNo && <div>Customer Part No. {l.partNo}</div>}</td>
                <td>{l.hsn ?? ""}</td>
                <td className="r tab">{qty(l.qty)}</td>
                <td className="r">{l.unit ?? ""}</td>
                <td className="r tab nw">{rs(Number(l.rate))}</td>
                <td className="r tab nw">{rs(Number(l.amount))}</td>
              </tr>
            ))}
            {pad > 0 && <tr><td style={{ height: `${pad * 7}mm` }} /><td /><td /><td /><td /><td /><td /></tr>}
            <tr className="tot">
              <td /><td>Total</td><td /><td className="r tab">{qty(totalQty)}</td><td /><td />
              <td className="r tab nw">{rs(subtotal)}</td>
            </tr>
          </tbody>
        </table>

        <table className="pf-keep bt" data-help="pi-print-totals">
          <colgroup><col style={{ width: "52%" }} /><col style={{ width: "48%" }} /></colgroup>
          <tbody>
            <tr><td className="bar c">Proforma Invoice Amount In Words</td><td className="bar vl">Amounts</td></tr>
            <tr>
              <td className="c" style={{ padding: "2mm 4mm" }}>{rupeesWordsAfter(amountInWords(total))}</td>
              <td className="vl" style={{ padding: 0 }}>
                <table className="amts">
                  <tbody>
                    <tr><td>Sub Total</td><td className="r tab nw">{rs(subtotal)}</td></tr>
                    {rates.length <= 1
                      ? <tr><td>{rates.length ? `Tax (${pctTxt(rates[0].rate)})` : "Tax"}</td><td className="r tab nw">{rs(taxTotal)}</td></tr>
                      : rates.map((r) => <tr key={r.rate}><td>Tax ({pctTxt(r.rate)})</td><td className="r tab nw">{rs(r.tax)}</td></tr>)}
                    <tr className="line b"><td>Total</td><td className="r tab nw">{rs(total)}</td></tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td className="bt" style={{ padding: 0 }}>
                <table className="taxt">
                  <colgroup><col style={{ width: "22%" }} /><col style={{ width: "30%" }} /><col style={{ width: "16%" }} /><col style={{ width: "32%" }} /></colgroup>
                  <thead><tr><th>Tax type</th><th className="r">Taxable amount</th><th className="r">Rate</th><th className="r">Tax amount</th></tr></thead>
                  <tbody>
                    {taxRows.length === 0 && <tr><td colSpan={4}>No tax</td></tr>}
                    {taxRows.map((r, i) => (
                      <tr key={i}><td>{r.type}</td><td className="r tab nw">{rs(r.taxable)}</td><td className="r">{pctTxt(r.rate)}</td><td className="r tab nw">{rs(r.tax)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </td>
              <td className="vl bt" style={{ padding: 0 }} data-help="pi-print-description">
                <div className="bar">Description</div>
                <div className="pre" style={{ padding: "1.5mm 2mm 3mm" }}>{description}</div>
              </td>
            </tr>
          </tbody>
        </table>

        <table className="pf-keep bt" data-help="pi-print-terms">
          <colgroup><col style={{ width: "36%" }} /><col style={{ width: "32%" }} /><col style={{ width: "32%" }} /></colgroup>
          <tbody>
            <tr>
              <td className="bar">Bank Details</td>
              <td className="bar vl">Terms and Conditions</td>
              <td rowSpan={2} className="vl sign">
                <div>For : {company.name.toUpperCase()}</div>
                <SignatureImages signatory={branding.signatory} height="24mm" />
                {branding.signatory.name && <div>{branding.signatory.name}</div>}
                <div className="b">Authorized Signatory</div>
              </td>
            </tr>
            <tr>
              <td style={{ padding: "2mm" }}>
                <div className="bankq">
                  <PayQr upiId={company.upiId} payee={company.name} amount={total} size="22mm" label="UPI SCAN TO PAY" />
                  <div className="bankd">
                    {bankName && <div>Name : {bankName}</div>}
                    {bank.accountNo && <div>Account No. : {bank.accountNo}</div>}
                    {bank.ifsc && <div>IFSC code : {bank.ifsc}</div>}
                    <div>Account holder&apos;s name : {bank.accountName || company.name}</div>
                  </div>
                </div>
              </td>
              <td className="vl" style={{ padding: "2mm 3mm 6mm", height: "32mm" }}>
                {terms.map((t, i) => <div key={i} className="pre">{t}</div>)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </PrintFormat>
  );
}
