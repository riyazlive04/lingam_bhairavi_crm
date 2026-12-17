/** HTML email body for a quotation (inline styles, because email clients ignore stylesheets). */
import "server-only";
import type { customers, quotationLines, quotationOptionLines, quotations } from "@/db/schema";
import { fmtDate, money, qty } from "@/lib/format";
import { computeQuoteTotals } from "@/lib/pricing";
import { groupBySection, numberToIndianWords, type CompanySettings } from "@/lib/quotations";
import { groupOptions, lumpSumView } from "@/lib/quote-options";
import { uomLabel } from "@/lib/units";

const esc = (s: string | null | undefined) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Full text, line breaks kept (long descriptions are never cut short). */
const multi = (s: string | null | undefined) => esc(s).replace(/\r?\n/g, "<br>");

export function quotationEmailHtml({ q, customer, lines, company, message, senderName, options = [] }: {
  q: typeof quotations.$inferSelect;
  customer: typeof customers.$inferSelect | undefined;
  lines: (typeof quotationLines.$inferSelect)[];
  company: CompanySettings;
  message: string | null;
  senderName: string;
  /** v6: alternative options, listed apart and never in the totals */
  options?: (typeof quotationOptionLines.$inferSelect)[];
}): string {
  const live = lines.filter((l) => l.qty > 0);
  const t = computeQuoteTotals(live, q.discountPct, q.gstPct);
  const view = lumpSumView(q);
  const td = 'style="padding:6px 8px;border:1px solid #ddd;vertical-align:top"';
  const tdr = 'style="padding:6px 8px;border:1px solid #ddd;text-align:right;white-space:nowrap;vertical-align:top"';
  const tdc = 'style="padding:6px 8px;border:1px solid #ddd;text-align:center;color:#666;vertical-align:top"';
  const headStyle = 'style="padding:6px 8px;border:1px solid #ddd;background:#f3f4f6;font-weight:bold"';
  const rows = groupBySection(live).map((g) => {
    const lumpSec = view.whole || (!!g.section && view.isSection(g.section));
    const head = g.section ? `<tr><td colspan="5" ${headStyle}>${esc(g.section)}</td></tr>` : "";
    const body = g.lines.map((l) => `<tr>
      <td ${td}>${esc(l.boqRef)}</td>
      <td ${td}>${multi(l.description)}</td>
      <td ${tdr}>${esc(qty(l.qty))} ${esc(uomLabel(l.uom))}</td>
      ${lumpSec ? `<td colspan="2" ${tdc}>In lump sum</td>` : `<td ${tdr}>${esc(money(l.qty * l.supplyRate))}</td>
      <td ${tdr}>${esc(money(l.qty * l.erectionRate))}</td>`}
    </tr>`).join("");
    const sum = g.lines.reduce((s, l) => s + l.qty * (l.supplyRate + l.erectionRate), 0);
    const foot = lumpSec && !view.whole && g.section
      ? `<tr><td colspan="3" ${tdr}><b>Lump sum: ${esc(g.section)}</b></td><td colspan="2" ${tdr}><b>${esc(money(sum))}</b></td></tr>` : "";
    return head + body + foot;
  }).join("");
  const totalRow = (label: string, value: string, bold = false) =>
    `<tr><td colspan="4" ${tdr}>${bold ? "<b>" : ""}${esc(label)}${bold ? "</b>" : ""}</td><td ${tdr}>${bold ? "<b>" : ""}${esc(value)}${bold ? "</b>" : ""}</td></tr>`;
  const optionGroups = groupOptions(options);
  const optionsHtml = optionGroups.length ? `<p style="font-size:13px;margin:16px 0 4px"><b>Alternative options</b> (not included in the grand total above)</p>
  <table style="border-collapse:collapse;width:100%;font-size:12px">${optionGroups.map((g) => {
    const lumpOpt = view.isSection(g.group);
    return `<tr><td colspan="4" ${headStyle}>${esc(g.group)}${g.replacesSection ? ` <span style="font-weight:normal;color:#555">(in place of ${esc(g.replacesSection)})</span>` : ""}</td></tr>`
      + g.lines.map((l) => `<tr><td ${td}>${esc(l.boqRef)}</td><td ${td}>${multi(l.description)}</td><td ${tdr}>${esc(qty(l.qty))} ${esc(uomLabel(l.uom))}</td>${lumpOpt ? `<td ${tdc}>In lump sum</td>` : `<td ${tdr}>${esc(money(l.qty * (l.supplyRate + l.erectionRate)))}</td>`}</tr>`).join("")
      + `<tr><td colspan="3" ${tdr}><b>${lumpOpt ? "Lump sum" : "Total"} for ${esc(g.group)} (before discount and GST)</b></td><td ${tdr}><b>${esc(money(g.total))}</b></td></tr>`;
  }).join("")}</table>` : "";
  const greeting = customer?.contactPerson ? `Dear ${esc(customer.contactPerson)},` : "Dear Sir/Madam,";
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111;max-width:760px">
  <p>${greeting}</p>
  <p>${message ? esc(message).replace(/\n/g, "<br>") : `Thank you for your enquiry. Please find below our quotation <b>${esc(q.number)}</b>${q.projectName ? ` for <b>${esc(q.projectName)}</b>` : ""}.`}</p>
  <table style="border-collapse:collapse;margin:12px 0;font-size:13px">
    <tr><td style="padding:2px 12px 2px 0;color:#555">Quotation No.</td><td><b>${esc(q.number)}</b></td></tr>
    <tr><td style="padding:2px 12px 2px 0;color:#555">Date</td><td>${esc(fmtDate(q.quoteDate))}</td></tr>
    ${q.validUntil ? `<tr><td style="padding:2px 12px 2px 0;color:#555">Valid until</td><td>${esc(fmtDate(q.validUntil))}</td></tr>` : ""}
    ${q.siteLocation ? `<tr><td style="padding:2px 12px 2px 0;color:#555">Site</td><td>${esc(q.siteLocation)}</td></tr>` : ""}
  </table>
  <table style="border-collapse:collapse;width:100%;font-size:12px">
    <thead><tr style="background:#b91c1c;color:#fff">
      <th ${td}>BOQ Ref</th><th ${td}>Description</th><th ${tdr}>Qty</th><th ${tdr}>Supply Amount</th><th ${tdr}>Erection Amount</th>
    </tr></thead>
    <tbody>${rows}
      ${view.whole ? totalRow("Lump sum price (supply and erection)", money(t.gross), true) : `${totalRow("Supply total", money(t.supply))}
      ${totalRow("Erection total", money(t.erection))}`}
      ${t.discount ? totalRow(`Discount (${q.discountPct}%)`, "− " + money(t.discount)) : ""}
      ${totalRow(`GST (${q.gstPct}%)`, money(t.tax))}
      ${totalRow("Grand total", money(t.grand), true)}
    </tbody>
  </table>
  <p style="font-size:12px;color:#444"><i>${esc(numberToIndianWords(t.grand))}</i></p>
  ${optionsHtml}
  ${q.terms || company.quoteTerms ? `<p style="font-size:12px"><b>Terms &amp; conditions</b><br><b>${esc(q.terms || company.quoteTerms).replace(/\n/g, "<br>")}</b></p>` : ""}
  <p>We look forward to your valued order. Please feel free to contact us for any clarification.</p>
  <p>Regards,<br>${esc(senderName)}<br><b>${esc(company.name)}</b><br>${esc(company.address)}${company.phone ? `<br>Ph: ${esc(company.phone)}` : ""}${company.email ? `<br>${esc(company.email)}` : ""}${company.centralContact ? `<br>For verification or negotiation, contact our central office: ${esc(company.centralContact)}` : ""}</p>
</div>`;
}
