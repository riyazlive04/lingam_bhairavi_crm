/**
 * v10 order acceptance (client meeting 31 Dec 2026): what we confirm to the customer once their PO is checked: our order
 * number, their PO, every line with our part number (the item code), the customer's part number, rate and amount, GST and the total, and the expected delivery.
 * Shared by the print page and the email. Maintainer: Sirah Digital.
 */
import "server-only";
import { and, asc, eq, ne } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, items, projects, salesOrderLines, salesOrders } from "@/db/schema";
import { parseCompany } from "@/lib/companies";
import { fmtDate, money, qty, round2 } from "@/lib/format";
import { getPrintCompany, gstState, stateLabel } from "@/lib/print-company";
import { uomLabel } from "@/lib/units";

export async function loadAcceptance(db: DB, orderId: number) {
  const [row] = await db.select({ o: salesOrders, c: customers, projectName: projects.name, siteAddress: projects.siteAddress })
    .from(salesOrders).innerJoin(customers, eq(customers.id, salesOrders.customerId))
    .leftJoin(projects, eq(projects.id, salesOrders.projectId))
    .where(eq(salesOrders.id, orderId));
  if (!row) return null;
  const lines = await db.select({
    id: salesOrderLines.id, description: salesOrderLines.description, qty: salesOrderLines.qty, uom: salesOrderLines.uom, rate: salesOrderLines.rate,
    partNo: salesOrderLines.partNo, itemCode: items.code, expectedDate: salesOrderLines.expectedDate, hsn: items.hsn, gstRate: items.gstRate,
  }).from(salesOrderLines).leftJoin(items, eq(items.id, salesOrderLines.itemId))
    .where(and(eq(salesOrderLines.orderId, orderId), ne(salesOrderLines.deliveryStatus, "cancelled")))
    .orderBy(asc(salesOrderLines.sortOrder), asc(salesOrderLines.id));
  const key = parseCompany(row.o.company);
  const company = await getPrintCompany(db, key);
  const buyerState = gstState(row.c.gstin, row.c.state || "Tamil Nadu");
  const intra = company.stateCode && buyerState.code ? company.stateCode === buyerState.code : buyerState.name.toLowerCase() === company.state.toLowerCase();
  // GST at the item's rate (18% for a free-text line), as the invoice will charge it
  const priced = lines.map((l) => {
    const amount = round2(Number(l.qty) * Number(l.rate));
    const gstRate = l.gstRate == null ? 18 : Number(l.gstRate);
    return { ...l, amount, gstRate, tax: round2((amount * gstRate) / 100) };
  });
  const subtotal = round2(priced.reduce((s, l) => s + l.amount, 0));
  const tax = round2(priced.reduce((s, l) => s + l.tax, 0));
  return { ...row, key, company, lines: priced, subtotal, tax, total: round2(subtotal + tax), intra, buyerState: stateLabel(buyerState) };
}
export type Acceptance = NonNullable<Awaited<ReturnType<typeof loadAcceptance>>>;

const esc = (s: string | null | undefined) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Email body (inline styles: email clients ignore stylesheets). */
export function acceptanceEmailHtml(a: Acceptance, message: string | null, senderName: string): string {
  const { o, c, company } = a;
  const td = 'style="padding:6px 8px;border:1px solid #ddd;vertical-align:top"';
  const tdr = 'style="padding:6px 8px;border:1px solid #ddd;text-align:right;white-space:nowrap;vertical-align:top"';
  const rows = a.lines.map((l, i) => `<tr><td ${td}>${i + 1}</td><td ${td}>${esc(l.description).replace(/\r?\n/g, "<br>")}${l.itemCode ? `<br><span style="color:#555">Part No. ${esc(l.itemCode)}</span>` : ""}${l.partNo ? `<br><span style="color:#555">Customer Part No. ${esc(l.partNo)}</span>` : ""}</td>
    <td ${tdr}>${esc(qty(l.qty))} ${esc(uomLabel(l.uom))}</td><td ${tdr}>${esc(money(l.rate))}</td><td ${tdr}>${esc(money(l.amount))}</td></tr>`).join("");
  const tot = (label: string, v: number, bold = false) => `<tr><td colspan="4" ${tdr}>${bold ? "<b>" : ""}${esc(label)}${bold ? "</b>" : ""}</td><td ${tdr}>${bold ? "<b>" : ""}${esc(money(v))}${bold ? "</b>" : ""}</td></tr>`;
  const greeting = c.contactPerson ? `Dear ${esc(c.contactPerson)},` : "Dear Sir/Madam,";
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111;max-width:760px">
  <p>${greeting}</p>
  <p>${message ? esc(message).replace(/\n/g, "<br>") : `Thank you for your purchase order <b>${esc(o.customerPoNumber)}</b>${o.customerPoDate ? ` dated ${esc(fmtDate(o.customerPoDate))}` : ""}. We are pleased to accept it as below.`}</p>
  <table style="border-collapse:collapse;margin:12px 0;font-size:13px">
    <tr><td style="padding:2px 12px 2px 0;color:#555">Our order no.</td><td><b>${esc(o.number)}</b> dated ${esc(fmtDate(o.orderDate))}</td></tr>
    <tr><td style="padding:2px 12px 2px 0;color:#555">Your PO no.</td><td><b>${esc(o.customerPoNumber)}</b>${o.customerPoDate ? ` dated ${esc(fmtDate(o.customerPoDate))}` : ""}</td></tr>
    ${o.expectedDelivery ? `<tr><td style="padding:2px 12px 2px 0;color:#555">Expected delivery</td><td>${esc(fmtDate(o.expectedDelivery))}</td></tr>` : ""}
  </table>
  <table style="border-collapse:collapse;width:100%;font-size:12px">
    <thead><tr style="background:#b91c1c;color:#fff"><th ${td}>#</th><th ${td}>Description</th><th ${tdr}>Qty</th><th ${tdr}>Rate</th><th ${tdr}>Amount</th></tr></thead>
    <tbody>${rows}${tot("Sub total", a.subtotal)}${tot("GST", a.tax)}${tot("Total", a.total, true)}</tbody>
  </table>
  <p>Regards,<br>${esc(senderName)}<br>${esc(company.name)}</p>
</div>`;
}
