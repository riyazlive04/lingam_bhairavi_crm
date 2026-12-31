import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { parseCompany } from "@/lib/companies";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, deliveries, deliveryLines, items, projects, salesOrderLines, salesOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { orderScope } from "@/lib/record-scope";
import { qty } from "@/lib/format";
import { getFormatBranding } from "@/lib/document-settings";
import { getPrintCompany, gstState, stateLabel } from "@/lib/print-company";
import { FormatHeader, FormatParty, PrintFormat, SignatureImages, dmy } from "@/components/print-format";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ deliveryId: string }> }): Promise<Metadata> {
  const id = Number((await params).deliveryId) || 0;
  return printTitle("Delivery challan", async () => (await (await getDb()).select({ n: deliveries.number }).from(deliveries).where(eq(deliveries.id, id)))[0]?.n);
}

/** Delivery challan in the client's own format: no prices, terms, "Received By" box and the authorised signatory. */
export default async function ChallanPage({ params }: { params: Promise<{ id: string; deliveryId: string }> }) {
  const user = await requireUser("orders");
  const { id, deliveryId } = await params;
  const orderId = Number(id), delId = Number(deliveryId);
  if (!Number.isInteger(orderId) || !Number.isInteger(delId)) notFound();
  const db = await getDb();

  const [d] = await db.select().from(deliveries).where(and(eq(deliveries.id, delId), eq(deliveries.orderId, orderId)));
  if (!d) notFound();
  const key = parseCompany(d.company); // v7: the challan's own company
  const [row] = await db.select({ o: salesOrders, c: customers, projectName: projects.name, siteAddress: projects.siteAddress })
    .from(salesOrders)
    .innerJoin(customers, eq(customers.id, salesOrders.customerId))
    .leftJoin(projects, eq(projects.id, salesOrders.projectId))
    .where(and(eq(salesOrders.id, orderId), orderScope(user))); // v10: the site engineer opens only his own orders
  if (!row) notFound();
  const [lines, company, branding] = await Promise.all([
    db.select({ id: deliveryLines.id, qty: deliveryLines.qty, description: salesOrderLines.description, uom: salesOrderLines.uom, hsn: items.hsn, partNo: salesOrderLines.partNo, itemCode: items.code })
      .from(deliveryLines)
      .innerJoin(salesOrderLines, eq(salesOrderLines.id, deliveryLines.orderLineId))
      .leftJoin(items, eq(items.id, salesOrderLines.itemId))
      .where(eq(deliveryLines.deliveryId, delId))
      .orderBy(asc(salesOrderLines.sortOrder)),
    getPrintCompany(db, key),
    getFormatBranding(db, key),
  ]);
  const { o, c } = row;
  const st = gstState(c.gstin, c.state || "Tamil Nadu");
  const address = [row.siteAddress || c.address, !row.siteAddress ? c.city : null].filter(Boolean).join(", ");
  const facts: [string, string][] = [["Challan No.", d.number], ["Date", dmy(d.date)], ["Place of supply", stateLabel(st)]];
  if (o.customerPoNumber) facts.push(["Your PO No.", `${o.customerPoNumber}${o.customerPoDate ? ` dt. ${dmy(o.customerPoDate)}` : ""}`]);
  if (d.vehicleNo) facts.push(["Vehicle No.", d.vehicleNo]);
  const totalQty = lines.reduce((s, l) => s + Number(l.qty), 0);
  const pad = Math.max(0, 6 - lines.length);
  const terms = company.dcTerms.split(/\r?\n/).map((t) => t.trim()).filter(Boolean);

  return (
    <PrintFormat variant="po" title="Delivery Challan" toolbar={{ backHref: `/orders/${orderId}`, backLabel: `Back to ${o.number}`, printLabel: "Print challan" }}>
      <div className="frame">
        <FormatHeader company={company} logo={branding.letterhead} />
        <FormatParty
          left="Delivery Challan For" right="Challan Details"
          party={{ name: c.name, address, gstin: c.gstin, state: stateLabel(st) }}
          facts={facts}
        />

        <table className="items">
          <colgroup><col style={{ width: "8%" }} /><col style={{ width: "40%" }} /><col style={{ width: "16%" }} /><col style={{ width: "18%" }} /><col style={{ width: "18%" }} /></colgroup>
          <thead><tr><th>S.No.</th><th>Product Description</th><th>HSN/ SAC</th><th className="r">Quantity</th><th className="r">Unit</th></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id} className={l.description.length > 500 ? "long" : undefined}>
                <td>{i + 1}</td>
                <td className="desc pre">{l.description}{l.itemCode && <div>Part No. {l.itemCode}</div>}{l.partNo && <div>Customer Part No. {l.partNo}</div>}</td>
                <td>{l.hsn ?? ""}</td>
                <td className="r tab">{qty(l.qty)}</td>
                <td className="r">{l.uom}</td>
              </tr>
            ))}
            {pad > 0 && <tr><td style={{ height: `${pad * 9}mm` }} /><td /><td /><td /><td /></tr>}
            <tr className="tot"><td /><td>Total</td><td /><td className="r tab">{qty(totalQty)}</td><td /></tr>
          </tbody>
        </table>

        <div className="pf-keep">
          <table className="bt">
            <tbody>
              <tr><td className="bar">Terms and Conditions</td></tr>
              <tr>
                <td style={{ padding: "2.5mm 3mm" }}>
                  {terms.map((t, i) => <div key={i}>{t}</div>)}
                  {d.notes && <div className="pre" style={{ marginTop: "1mm" }}>{d.notes}</div>}
                </td>
              </tr>
            </tbody>
          </table>
          <table className="bt">
            <colgroup><col style={{ width: "50%" }} /><col style={{ width: "50%" }} /></colgroup>
            <tbody>
              <tr>
                <td className="bar">Received By</td>
                <td rowSpan={2} className="vl sign">
                  <div>For : {company.name.toUpperCase()}</div>
                  <SignatureImages signatory={branding.signatory} height="22mm" />
                  {branding.signatory.name && <div>{branding.signatory.name}</div>}
                  <div className="b">Authorized Signatory</div>
                </td>
              </tr>
              <tr>
                <td className="recv" style={{ padding: "3mm 3mm 4mm" }}>
                  <p>Name:{d.receivedBy ? ` ${d.receivedBy}` : ""}</p>
                  <p>Comment:</p>
                  <p>Date:</p>
                  <p>Signature:</p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </PrintFormat>
  );
}
