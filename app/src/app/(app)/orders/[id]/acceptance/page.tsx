import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { salesOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { orderScope } from "@/lib/record-scope";
import { canSeeSellingValues } from "@/lib/rbac";
import { printTitle } from "@/lib/print-title";
import { qty, round2 } from "@/lib/format";
import { amountInWords } from "@/lib/billing";
import { getFormatBranding } from "@/lib/document-settings";
import { rupeesWordsAfter } from "@/lib/print-company";
import { uomLabel } from "@/lib/units";
import { acceptanceState } from "@/lib/order-acceptance";
import { FormatHeader, FormatParty, PrintFormat, SignatureImages, dmy } from "@/components/print-format";
import { Callout } from "@/components/patterns";
import { loadAcceptance } from "../../_lib/acceptance";

const nf = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rs = (v: number) => `₹ ${nf.format(round2(v))}`;

/** Tab and PDF name: the order number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Order acceptance", async () => (await (await getDb()).select({ n: salesOrders.number }).from(salesOrders).where(eq(salesOrders.id, id)))[0]?.n);
}

/**
 * v10 (client meeting 31 Dec 2026): the order acceptance we send the customer once their PO is checked, in the same
 * framed format as the proforma: our order and their PO, every line with the customer's part number, GST and the
 * total, and the signatory. Print or save as PDF for WhatsApp; the order page also emails it.
 */
export default async function OrderAcceptancePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("orders");
  if (!canSeeSellingValues(user.role)) notFound();
  const orderId = Number((await params).id);
  if (!Number.isInteger(orderId) || orderId <= 0) notFound();
  const db = await getDb();
  const [own] = await db.select({ id: salesOrders.id }).from(salesOrders).where(and(eq(salesOrders.id, orderId), orderScope(user)));
  if (!own) notFound();
  const a = await loadAcceptance(db, orderId);
  if (!a) notFound();
  const { o, c, company } = a;
  const back = { backHref: `/orders/${o.id}#po-acceptance`, backLabel: `Back to ${o.number}` };
  const state = acceptanceState(o);
  if (state === "blocked") {
    return (
      <PrintFormat variant="po" title="Order Acceptance" toolbar={back}>
        <Callout tone="warning" title="Not ready yet">
          Check the customer&apos;s PO on the order page first{o.poCheckedAt ? ", and the owner must approve the PO value difference" : ""}. The order acceptance is available after that.
        </Callout>
      </PrintFormat>
    );
  }
  const branding = await getFormatBranding(db, a.key);
  const half = (v: number) => round2(v / 2);
  const totalQty = a.lines.reduce((s, l) => s + Number(l.qty), 0);
  const pad = Math.max(0, 6 - a.lines.length);
  const po = o.customerPoNumber ? `${o.customerPoNumber}${o.customerPoDate ? ` dt. ${dmy(o.customerPoDate)}` : ""}` : "";

  return (
    <PrintFormat variant="po" title="Order Acceptance" watermark={o.status === "cancelled" ? "Cancelled" : undefined} toolbar={back}>
      <div className="frame" data-help="oa-print-header">
        <FormatHeader company={company} logo={branding.letterhead} />
        <FormatParty
          left="Order Acceptance To" right="Order Details"
          party={{ name: c.name, address: [c.address, c.city && !(c.address ?? "").toLowerCase().includes(c.city.toLowerCase()) ? c.city : null, "India"].filter(Boolean).join("\n"), gstin: c.gstin, state: a.buyerState }}
          facts={[
            ["Our Order No.", o.number], ["Order Date", dmy(o.orderDate)],
            ...(po ? [["Customer PO No.", po] as [string, string]] : []),
            ...(o.expectedDelivery ? [["Expected Delivery", dmy(o.expectedDelivery)] as [string, string]] : []),
            ...(a.projectName ? [["Project", a.projectName] as [string, string]] : []),
          ]}
        />

        <div style={{ padding: "2mm 3mm" }}>
          {c.contactPerson ? `Dear ${c.contactPerson},` : "Dear Sir/Madam,"} thank you for your purchase order{po ? ` ${po}` : ""}. We are pleased to accept it as below.
        </div>

        <table className="items" data-help="oa-print-lines">
          <colgroup>
            <col style={{ width: "6%" }} /><col style={{ width: "38%" }} /><col style={{ width: "10%" }} /><col style={{ width: "10%" }} />
            <col style={{ width: "8%" }} /><col style={{ width: "13%" }} /><col style={{ width: "15%" }} />
          </colgroup>
          <thead>
            <tr><th className="nw">S.No.</th><th>Product Description</th><th>HSN/ SAC</th><th className="r">Quantity</th><th className="r">Unit</th><th className="r">Price/ Unit</th><th className="r">Amount</th></tr>
          </thead>
          <tbody>
            {a.lines.map((l, i) => (
              <tr key={l.id} className={(l.description ?? "").length > 500 ? "long" : undefined}>
                <td>{i + 1}</td>
                <td><div className="desc pre">{l.description}</div>{l.itemCode && <div>Part No. {l.itemCode}</div>}{l.partNo && <div>Customer Part No. {l.partNo}</div>}</td>
                <td>{l.hsn ?? ""}</td>
                <td className="r tab">{qty(l.qty)}</td>
                <td className="r">{uomLabel(l.uom)}</td>
                <td className="r tab nw">{rs(Number(l.rate))}</td>
                <td className="r tab nw">{rs(l.amount)}</td>
              </tr>
            ))}
            {pad > 0 && <tr><td style={{ height: `${pad * 7}mm` }} /><td /><td /><td /><td /><td /><td /></tr>}
            <tr className="tot">
              <td /><td>Total</td><td /><td className="r tab">{qty(totalQty)}</td><td /><td />
              <td className="r tab nw">{rs(a.subtotal)}</td>
            </tr>
          </tbody>
        </table>

        <table className="pf-keep bt" data-help="oa-print-totals">
          <colgroup><col style={{ width: "52%" }} /><col style={{ width: "48%" }} /></colgroup>
          <tbody>
            <tr><td className="bar c">Order Amount In Words</td><td className="bar vl">Amounts</td></tr>
            <tr>
              <td className="c" style={{ padding: "2mm 4mm" }}>{rupeesWordsAfter(amountInWords(a.total))}</td>
              <td className="vl" style={{ padding: 0 }}>
                <table className="amts">
                  <tbody>
                    <tr><td>Sub Total</td><td className="r tab nw">{rs(a.subtotal)}</td></tr>
                    {a.intra
                      ? <><tr><td>CGST</td><td className="r tab nw">{rs(half(a.tax))}</td></tr><tr><td>SGST</td><td className="r tab nw">{rs(round2(a.tax - half(a.tax)))}</td></tr></>
                      : <tr><td>IGST</td><td className="r tab nw">{rs(a.tax)}</td></tr>}
                    <tr className="line b"><td>Total</td><td className="r tab nw">{rs(a.total)}</td></tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>

        <table className="pf-keep bt" data-help="oa-print-terms">
          <colgroup><col style={{ width: "64%" }} /><col style={{ width: "36%" }} /></colgroup>
          <tbody>
            <tr>
              <td className="bar">Terms</td>
              <td rowSpan={2} className="vl sign">
                <div>For : {company.name.toUpperCase()}</div>
                <SignatureImages signatory={branding.signatory} height="24mm" />
                {branding.signatory.name && <div>{branding.signatory.name}</div>}
                <div className="b">Authorized Signatory</div>
              </td>
            </tr>
            <tr>
              <td style={{ padding: "2mm 3mm 6mm", height: "26mm" }}>
                <div>GST is charged at the rate in force on the invoice date.</div>
                {o.expectedDelivery && <div>Expected delivery: {dmy(o.expectedDelivery)}.</div>}
                <div>Please quote our order no. {o.number} in all correspondence.</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </PrintFormat>
  );
}
