import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { notFound, redirect } from "next/navigation";
import { parseCompany } from "@/lib/companies";
import { asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { items, projects, purchaseOrderLines, purchaseOrders, vendors } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canSeeVendorRates } from "@/lib/rbac";
import { money, qty, round2 } from "@/lib/format";
import { DEFAULT_PO_TERMS } from "@/lib/purchase-orders";
import { amountInWords } from "@/lib/billing";
import { getFormatBranding } from "@/lib/document-settings";
import { getPrintCompany, gstState, rupeesWordsAfter, stateLabel } from "@/lib/print-company";
import { FormatHeader, FormatParty, PrintFormat, SignatureImages, dmy } from "@/components/print-format";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Purchase order", async () => (await (await getDb()).select({ n: purchaseOrders.number }).from(purchaseOrders).where(eq(purchaseOrders.id, id)))[0]?.n);
}

const pctTxt = (r: number) => `${Number.isInteger(r) ? r : r.toFixed(2).replace(/0+$/, "")}%`;

/** Vendor purchase order in the client's own format (framed page, grey bars, amounts block, tax type table). */
export default async function PrintPurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("purchaseOrders");
  // v5: the printed PO carries vendor rates, so only roles that may see them can print it
  if (!canSeeVendorRates(user.role)) redirect("/forbidden");
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({ po: purchaseOrders, vendor: vendors, projectName: projects.name, siteAddress: projects.siteAddress })
    .from(purchaseOrders)
    .leftJoin(vendors, eq(vendors.id, purchaseOrders.vendorId))
    .leftJoin(projects, eq(projects.id, purchaseOrders.projectId))
    .where(eq(purchaseOrders.id, id));
  if (!row) notFound();
  const { po, vendor } = row;
  const key = parseCompany(po.company); // v7: the PO's own company
  const [lines, company, branding] = await Promise.all([
    db.select({ l: purchaseOrderLines, name: items.name, size: items.size, make: items.make, uom: items.uom, hsn: sql<string | null>`coalesce(nullif(${purchaseOrderLines.hsn}, ''), ${items.hsn})` }) // v9: the line HSN, else the item's
      .from(purchaseOrderLines).innerJoin(items, eq(items.id, purchaseOrderLines.itemId))
      .where(eq(purchaseOrderLines.poId, id)).orderBy(asc(purchaseOrderLines.sortOrder), asc(purchaseOrderLines.id)),
    getPrintCompany(db, key),
    getFormatBranding(db, key),
  ]);
  const terms = (po.terms || DEFAULT_PO_TERMS).split(/\r?\n/).map((t) => t.trim()).filter(Boolean);
  const vState = gstState(vendor?.gstin);
  const intra = vState.code ? vState.code === company.stateCode : true; // an unregistered vendor is billed as local (CGST + SGST)

  // tax by rate for the tax type table; the last row takes any rounding so it matches the PO's tax amount
  const byRate = new Map<number, { taxable: number; tax: number }>();
  for (const { l } of lines) {
    const r = Number(l.gstRate), cur = byRate.get(r) ?? { taxable: 0, tax: 0 };
    cur.taxable += Number(l.amount); cur.tax += (Number(l.amount) * r) / 100;
    byRate.set(r, cur);
  }
  const taxAmount = Number(po.taxAmount);
  const rates = [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([rate, v]) => ({ rate, taxable: round2(v.taxable), tax: round2(v.tax) }));
  if (rates.length) rates[rates.length - 1].tax = round2(rates[rates.length - 1].tax + taxAmount - rates.reduce((s, r) => s + r.tax, 0));
  const taxRows = rates.filter((r) => r.rate > 0).flatMap((r) => intra
    ? [{ type: "CGST", taxable: r.taxable, rate: r.rate / 2, tax: round2(r.tax / 2) }, { type: "SGST", taxable: r.taxable, rate: r.rate / 2, tax: round2(r.tax - round2(r.tax / 2)) }]
    : [{ type: "IGST", taxable: r.taxable, rate: r.rate, tax: r.tax }]);
  const taxedRates = rates.filter((r) => r.rate > 0);
  const total = Number(po.total), advance = 0;
  const totalQty = lines.reduce((s, { l }) => s + Number(l.qty), 0);
  const pad = Math.max(0, 6 - lines.length);

  return (
    <PrintFormat
      variant="po"
      title="Purchase Order"
      watermark={po.status === "cancelled" ? "Cancelled" : po.status === "draft" ? "Draft" : undefined}
      toolbar={{ backHref: `/purchase-orders/${id}`, backLabel: `Back to ${po.number}` }}
    >
      <div className="frame">
        <FormatHeader company={company} logo={branding.letterhead} />
        <FormatParty
          left="Order To" right="Order Details"
          party={{ name: vendor?.name ?? "-", address: [vendor?.address, vendor?.city].filter(Boolean).join("\n"), gstin: vendor?.gstin, state: stateLabel(vState) }}
          facts={[
            ["Order No.", po.number], ["Date", dmy(po.poDate)], ["Place of supply", stateLabel({ code: company.stateCode, name: company.state })],
            ["Due Date", dmy(po.expectedDate ?? po.poDate)],
            ...(row.siteAddress ? [["Deliver to", `${row.projectName ?? "Site"}: ${row.siteAddress}`] as [string, string]] : []),
          ]}
        />

        <table className="items" data-help="po-print-lines">
          <colgroup>
            <col style={{ width: "7%" }} /><col style={{ width: "29%" }} /><col style={{ width: "12%" }} /><col style={{ width: "12%" }} />
            <col style={{ width: "9%" }} /><col style={{ width: "14%" }} /><col style={{ width: "17%" }} />
          </colgroup>
          <thead>
            <tr><th>S.No.</th><th>Product Description</th><th>HSN/ SAC</th><th className="r">Quantity</th><th className="r">Unit</th><th className="r">Price/ Unit</th><th className="r">Amount</th></tr>
          </thead>
          <tbody>
            {lines.map(({ l, name, size, make, uom, hsn }, i) => (
              <tr key={l.id} className={(l.description ?? "").length > 500 ? "long" : undefined}>
                <td>{i + 1}</td>
                <td>
                  <div className="desc">{[make && `Make: ${make}`, name, size && !name.toLowerCase().includes(size.toLowerCase()) ? size : null].filter(Boolean).join(" ")}</div>
                  {l.description && <div className="desc pre">{l.description}</div>}
                </td>
                <td>{hsn ?? ""}</td>
                <td className="r tab">{qty(l.qty)}</td>
                <td className="r">{uom}</td>
                <td className="r tab nw">{money(l.rate)}</td>
                <td className="r tab nw">{money(l.amount)}</td>
              </tr>
            ))}
            {pad > 0 && <tr><td style={{ height: `${pad * 9}mm` }} /><td /><td /><td /><td /><td /><td /></tr>}
            <tr className="tot">
              <td /><td>Total</td><td /><td className="r tab">{qty(totalQty)}</td><td /><td />
              <td className="r tab nw">{money(Number(po.subtotal))}</td>
            </tr>
          </tbody>
        </table>

        <table className="pf-keep bt" data-help="po-print-totals">
          <colgroup><col style={{ width: "50%" }} /><col style={{ width: "50%" }} /></colgroup>
          <tbody>
            <tr><td className="bar c">Order Amount In Words</td><td className="bar">Amounts</td></tr>
            <tr>
              <td style={{ padding: "2mm 4mm" }}>{rupeesWordsAfter(amountInWords(total))}</td>
              <td className="vl" style={{ padding: 0 }}>
                <table className="amts">
                  <tbody>
                    <tr><td>Sub Total</td><td className="r tab">{money(Number(po.subtotal))}</td></tr>
                    <tr><td>{taxedRates.length === 1 ? `Tax (${pctTxt(taxedRates[0].rate)})` : "Tax"}</td><td className="r tab">{money(taxAmount)}</td></tr>
                    <tr className="line b"><td>Total</td><td className="r tab">{money(total)}</td></tr>
                    <tr className="line"><td>Advance</td><td className="r tab">{money(advance)}</td></tr>
                    <tr className="line"><td>Balance</td><td className="r tab">{money(round2(total - advance))}</td></tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td className="bt" style={{ padding: 0 }}>
                <table className="taxt">
                  <colgroup><col style={{ width: "26%" }} /><col style={{ width: "28%" }} /><col style={{ width: "16%" }} /><col style={{ width: "30%" }} /></colgroup>
                  <thead><tr><th>Tax type</th><th className="r">Taxable amount</th><th className="r">Rate</th><th className="r">Tax amount</th></tr></thead>
                  <tbody>
                    {taxRows.length === 0 && <tr><td colSpan={4}>No tax</td></tr>}
                    {taxRows.map((r, i) => (
                      <tr key={i}><td>{r.type}</td><td className="r tab nw">{money(r.taxable)}</td><td className="r">{pctTxt(r.rate)}</td><td className="r tab nw">{money(r.tax)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </td>
              <td className="vl bt" />
            </tr>
            <tr>
              <td className="bar">Terms and Conditions</td>
              <td rowSpan={2} className="vl bt sign">
                <div>For : {company.name.toUpperCase()}</div>
                <SignatureImages signatory={branding.signatory} height="26mm" />
                {branding.signatory.name && <div>{branding.signatory.name}</div>}
                <div className="b">Authorized Signatory</div>
              </td>
            </tr>
            <tr>
              <td style={{ padding: "2mm 3mm 6mm", height: "30mm" }} data-help="po-print-terms">
                {terms.length === 1 ? <p className="pre">{terms[0]}</p> : (
                  <ol style={{ margin: 0, paddingLeft: "4.5mm" }}>{terms.map((t, i) => <li key={i}>{t.replace(/^\d+[.)]\s*/, "")}</li>)}</ol>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </PrintFormat>
  );
}
