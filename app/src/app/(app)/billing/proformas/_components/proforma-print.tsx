import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, items, projects, proformaInvoiceLines, proformaInvoices, salesOrders } from "@/db/schema";
import { parseCompany } from "@/lib/companies";
import { qty, round2 } from "@/lib/format";
import { amountInWords } from "@/lib/billing";
import { getFormatBranding } from "@/lib/document-settings";
import { getPrintCompany, gstState, inrWords, panFromGstin, phones } from "@/lib/print-company";
import { PROFORMA_DISCLAIMER, advanceLabel, advanceRows, priceProforma, splitTax } from "@/lib/proforma";
import { PrintFormat, SignatureImages, UpiQr, tallyDate } from "@/components/print-format";

const nf = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n2 = (v: number) => nf.format(v);
const pctTxt = (r: number) => `${Number.isInteger(r) ? r : r.toFixed(2).replace(/0+$/, "")}`;

/**
 * Proforma invoice in the same Tally-style layout as the tax invoice: seller, consignee and buyer beside the voucher
 * boxes, the item table (or the advance line when billing a percentage), GST rows, amount in words, the HSN/SAC tax
 * summary with the UPI QR, bank details and the note that it is not a tax invoice. Shared by the billing print page
 * and the order page's view for people outside billing.
 */
export async function ProformaPrint({ proformaId, orderId, backHref, backLabel }: { proformaId: number; orderId?: number; backHref?: string; backLabel?: string }) {
  if (!Number.isInteger(proformaId) || proformaId <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({
    p: proformaInvoices, c: customers, orderNumber: salesOrders.number, po: salesOrders.customerPoNumber, poDate: salesOrders.customerPoDate,
    projectName: projects.name, site: projects.siteAddress,
  })
    .from(proformaInvoices)
    .innerJoin(customers, eq(customers.id, proformaInvoices.customerId))
    .innerJoin(salesOrders, eq(salesOrders.id, proformaInvoices.orderId))
    .leftJoin(projects, eq(projects.id, salesOrders.projectId))
    .where(eq(proformaInvoices.id, proformaId));
  if (!row || (orderId && row.p.orderId !== orderId)) notFound();
  const { p, c } = row;
  const key = parseCompany(p.company);
  const [company, branding, lines] = await Promise.all([
    getPrintCompany(db, key),
    getFormatBranding(db, key),
    db.select({ l: proformaInvoiceLines, name: items.name }).from(proformaInvoiceLines)
      .leftJoin(items, eq(items.id, proformaInvoiceLines.itemId)).where(eq(proformaInvoiceLines.proformaId, p.id))
      .orderBy(asc(proformaInvoiceLines.sortOrder), asc(proformaInvoiceLines.id)),
  ]);

  const percent = p.billMode === "percent" && p.billPct != null;
  const priced = priceProforma(lines.map(({ l }) => ({ qty: Number(l.qty), rate: Number(l.rate), gstRate: Number(l.gstRate), hsn: l.hsn })), percent ? "percent" : "full", p.billPct);
  const intra = p.intraState;
  const buyerState = gstState(c.gstin, c.state || "Tamil Nadu");
  const taxTotal = Number(p.taxAmount);
  const subtotal = Number(p.subtotal);

  // Item table rows: the order lines, or one advance line per GST rate when billing a percentage
  type Row = { key: string; bold: string; detail: string; hsn: string; qtyTxt: string; rate: number | null; per: string; gstRate: number; amount: number };
  const rows: Row[] = percent
    ? advanceRows(priced.groups, advanceLabel(Number(p.billPct), { poNumber: row.po, poDate: row.poDate, orderNumber: row.orderNumber }))
      .map((a, i) => ({ key: `adv${i}`, bold: a.description, detail: `Order value before GST: ₹ ${n2(Number(p.orderValue))}`, hsn: a.hsn, qtyTxt: "", rate: null, per: "", gstRate: a.gstRate, amount: a.amount }))
    : lines.map(({ l, name }) => {
      const [first, ...rest] = String(l.description ?? "").split(/\r?\n/);
      const useName = !!name && name.trim().toLowerCase() !== first.trim().toLowerCase();
      return {
        key: String(l.id), bold: useName ? name! : first, detail: useName ? l.description : rest.join("\n"), hsn: l.hsn ?? "",
        qtyTxt: `${qty(l.qty)} ${l.unit ?? ""}`, rate: Number(l.rate), per: l.unit ?? "", gstRate: Number(l.gstRate), amount: Number(l.amount),
      };
    });

  // GST rows by rate (the last one takes rounding so they add up to the stored GST)
  const byRate = new Map<number, number>();
  for (const g of priced.groups) byRate.set(g.rate, (byRate.get(g.rate) ?? 0) + g.tax);
  const rates = [...byRate.entries()].filter(([r]) => r > 0).sort((a, b) => a[0] - b[0]).map(([rate, tax]) => ({ rate, tax: round2(tax) }));
  if (rates.length) rates[rates.length - 1].tax = round2(rates[rates.length - 1].tax + taxTotal - rates.reduce((s, r) => s + r.tax, 0));
  const taxRows: { label: string; rate: number; amount: number }[] = [];
  for (const r of rates) {
    if (intra) {
      const s = splitTax(r.tax, true);
      taxRows.push({ label: `Output CGST @${pctTxt(r.rate / 2)}%`, rate: r.rate / 2, amount: s.cgst }, { label: `Output SGST @${pctTxt(r.rate / 2)}%`, rate: r.rate / 2, amount: s.sgst });
    } else taxRows.push({ label: `Output IGST @${pctTxt(r.rate)}%`, rate: r.rate, amount: r.tax });
  }
  const summary = priced.groups.map((g) => ({ ...g, ...splitTax(g.tax, true) }));
  const totals = splitTax(taxTotal, intra);
  const roundOff = round2(Number(p.total) - subtotal - taxTotal);
  const pad = Math.max(0, 8 - rows.length - taxRows.length - (roundOff ? 1 : 0));
  const uoms = new Set(lines.map(({ l }) => l.unit ?? "Nos"));
  const totalQty = lines.reduce((s, { l }) => s + Number(l.qty), 0);

  const box = (label: string, value: ReactNode) => (<><div className="lbl">{label}</div><div className="val">{value || " "}</div></>);
  const kv = (list: [string, ReactNode][]) => (
    <table className="kv"><tbody>{list.map(([k, v]) => <tr key={k}><td>{k}</td><td>: {v}</td></tr>)}</tbody></table>
  );
  const party: [string, ReactNode][] = [
    ["GSTIN/UIN", c.gstin || "Unregistered"],
    ...(panFromGstin(c.gstin) ? [["PAN/IT No", panFromGstin(c.gstin)] as [string, ReactNode]] : []),
    ["State Name", `${buyerState.name}${buyerState.code ? `, Code : ${buyerState.code}` : ""}`],
  ];
  const shipAddress = row.site || c.address;

  return (
    <PrintFormat
      variant="inv"
      title="PROFORMA INVOICE"
      watermark={p.status === "cancelled" ? "Cancelled" : undefined}
      toolbar={backHref ? { backHref, backLabel: backLabel ?? `Back to ${p.number}` } : undefined}
    >
      <table className="pf-box" data-help="pi-print-header">
        <colgroup><col style={{ width: "50%" }} /><col style={{ width: "25%" }} /><col style={{ width: "25%" }} /></colgroup>
        <tbody>
          <tr>
            <td rowSpan={3}>
              <div className="b up">{company.name}</div>
              {company.address && <div className="pre">{company.address}</div>}
              {company.gstin && <div>GSTIN/UIN: {company.gstin}</div>}
              <div>State Name : {company.state}{company.stateCode ? `, Code : ${company.stateCode}` : ""}</div>
              {phones(company) && <div>Contact : {phones(company)}</div>}
              {company.email && <div>E-Mail : {company.email}</div>}
            </td>
            <td>{box("Proforma No.", p.number)}</td>
            <td>{box("Dated", tallyDate(p.proformaDate))}</td>
          </tr>
          <tr>
            <td>{box("Order No.", row.orderNumber)}</td>
            <td>{box("Valid Until", tallyDate(p.validUntil))}</td>
          </tr>
          <tr>
            <td>{box("Mode/Terms of Payment", percent ? `${pctTxt(Number(p.billPct))}% Advance` : "As agreed")}</td>
            <td>{box("Other References", row.projectName ?? "")}</td>
          </tr>
          <tr>
            <td rowSpan={2}>
              <div className="lbl">Consignee (Ship to)</div>
              <div className="b">{c.name}</div>
              {shipAddress && <div className="pre">{shipAddress}{!row.site && c.city ? `, ${c.city}` : ""}</div>}
              {kv(party)}
            </td>
            <td>{box("Buyer's Order No.", row.po ?? "")}</td>
            <td>{box("Dated", tallyDate(row.poDate))}</td>
          </tr>
          <tr>
            <td>{box("Destination", c.city || "")}</td>
            <td>{box("Place of Supply", buyerState.name)}</td>
          </tr>
          <tr>
            <td>
              <div className="lbl">Buyer (Bill to)</div>
              <div className="b">{c.name}</div>
              {c.address && <div className="pre">{c.address}{c.city ? `, ${c.city}` : ""}</div>}
              {kv([...party, ["Place of Supply", buyerState.name]])}
            </td>
            <td colSpan={2}>
              <div className="lbl">Terms of Delivery</div>
              {p.terms && <div className="pre">{p.terms}</div>}
            </td>
          </tr>
        </tbody>
      </table>

      <table className="items" data-help="pi-print-lines">
        <colgroup>
          <col style={{ width: "8mm" }} /><col />
          <col style={{ width: "14mm" }} /><col style={{ width: "17mm" }} />
          <col style={{ width: "19mm" }} />
          <col style={{ width: "18mm" }} /><col style={{ width: "9mm" }} /><col style={{ width: "26mm" }} />
        </colgroup>
        <thead>
          <tr>
            <th>Sl<br />No.</th><th>Description of<br />Goods/Services</th><th>HSN/SAC</th><th>Quantity</th>
            <th>Rate<br /><span style={{ fontSize: "7pt" }}>(Incl. of Tax)</span></th>
            <th>Rate</th><th>per</th><th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} className={r.detail.length > 500 ? "long" : undefined}>
              <td className="r">{i + 1}</td>
              <td><div className="b">{r.bold}</div>{r.detail && <div className="i pre" style={{ paddingLeft: "3mm" }}>{r.detail}</div>}</td>
              <td>{r.hsn}</td>
              <td className="r b nw">{r.qtyTxt}</td>
              <td className="r tab nw">{r.rate == null ? "" : n2(r.rate * (1 + r.gstRate / 100))}</td>
              <td className="r tab nw">{r.rate == null ? "" : n2(r.rate)}</td>
              <td>{r.per}</td>
              <td className="r tab nw">{n2(r.amount)}</td>
            </tr>
          ))}
          <tr>
            <td /><td /><td /><td /><td /><td /><td />
            <td className="r tab" style={{ borderTop: "0.75pt solid #000" }}>{n2(subtotal)}</td>
          </tr>
          {taxRows.map((t) => (
            <tr key={t.label}>
              <td /><td className="r b i">{t.label}</td><td /><td /><td />
              <td className="r">{pctTxt(t.rate)}</td><td>%</td>
              <td className="r b tab">{n2(t.amount)}</td>
            </tr>
          ))}
          {roundOff !== 0 && (
            <tr>
              <td /><td className="r b i">ROUND OFF</td><td /><td /><td /><td /><td />
              <td className="r b tab">{roundOff < 0 ? `(-)${n2(-roundOff)}` : n2(roundOff)}</td>
            </tr>
          )}
          {pad > 0 && (
            <tr className="pad"><td style={{ height: `${pad * 5}mm` }} /><td /><td /><td /><td /><td /><td /><td /></tr>
          )}
          <tr className="tot">
            <td /><td className="r">Total</td><td />
            <td className="r b nw">{percent ? "" : `${qty(totalQty)} ${uoms.size === 1 ? [...uoms][0] : ""}`}</td>
            <td /><td /><td />
            <td className="r b nw" style={{ fontSize: "9.5pt" }}>₹ {n2(Number(p.total))}</td>
          </tr>
        </tbody>
      </table>

      <div className="pf-keep" data-help="pi-print-totals">
        <table className="open" style={{ borderLeft: "0.75pt solid #000", borderRight: "0.75pt solid #000" }}>
          <tbody>
            <tr>
              <td style={{ border: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span className="lbl">Amount Chargeable (in words)</span><span className="i">E. &amp; O.E</span></div>
                <div className="b" style={{ fontSize: "10pt" }}>{inrWords(amountInWords(Number(p.total)))}</div>
              </td>
            </tr>
          </tbody>
        </table>
        <table className="hsn" style={{ borderTop: "0.75pt solid #000" }}>
          <colgroup>
            {company.upiId && <col style={{ width: "30mm" }} />}
            <col /><col style={{ width: "22mm" }} />
            {intra ? <><col style={{ width: "11mm" }} /><col style={{ width: "19mm" }} /><col style={{ width: "11mm" }} /><col style={{ width: "19mm" }} /></>
              : <><col style={{ width: "12mm" }} /><col style={{ width: "21mm" }} /></>}
            <col style={{ width: "22mm" }} />
          </colgroup>
          <tbody>
            <tr>
              {company.upiId && (
                <td rowSpan={summary.length + 3} className="c" style={{ verticalAlign: "middle", border: "0.75pt solid #000" }}>
                  <UpiQr upiId={company.upiId} payee={company.name} amount={Number(p.total)} size="24mm" />
                  <div style={{ fontSize: "7.5pt", marginTop: "1mm" }}>Scan to pay</div>
                </td>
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
              <td className="r">Total</td><td className="r tab">{n2(subtotal)}</td>
              {intra
                ? <><td /><td className="r tab">{n2(totals.cgst)}</td><td /><td className="r tab">{n2(totals.sgst)}</td></>
                : <><td /><td className="r tab">{n2(totals.igst)}</td></>}
              <td className="r tab">{n2(taxTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="pf-keep">
        <table className="open" style={{ borderLeft: "0.75pt solid #000", borderRight: "0.75pt solid #000", borderTop: "0.75pt solid #000" }} data-help="pi-print-terms">
          <colgroup><col style={{ width: "50%" }} /><col style={{ width: "50%" }} /></colgroup>
          <tbody>
            <tr><td colSpan={2} style={{ border: 0 }}>Tax Amount (in words) : <span className="b">{inrWords(amountInWords(taxTotal))}</span></td></tr>
            <tr>
              <td style={{ border: 0, verticalAlign: "bottom", paddingTop: "3mm" }}>
                {p.notes && <div className="pre" style={{ marginBottom: "2mm" }}><span className="b">Remarks:</span> {p.notes}</div>}
                <div style={{ textDecoration: "underline" }}>Declaration</div>
                <div className="b">{PROFORMA_DISCLAIMER}</div>
              </td>
              <td style={{ border: 0, paddingTop: "3mm" }}>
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
              <td style={{ height: "20mm" }}>Customer&apos;s Seal and Signature</td>
              <td>
                <div className="r b">for {company.name.toUpperCase()}</div>
                <SignatureImages signatory={branding.signatory} height="12mm" />
                <div className="r">{branding.signatory.name ? `${branding.signatory.name}, ` : ""}Authorised Signatory</div>
              </td>
            </tr>
          </tbody>
        </table>
        <p className="foot">This is a Computer Generated Proforma Invoice</p>
      </div>
    </PrintFormat>
  );
}
