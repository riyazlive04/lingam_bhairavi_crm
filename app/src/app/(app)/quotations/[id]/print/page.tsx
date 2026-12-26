import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { eq } from "drizzle-orm";
import { quotations } from "@/db/schema";
import { notFound } from "next/navigation";
import { ClipboardCheck, FileSpreadsheet, Globe, Mail, MapPin, Phone } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { quoteIdInScope } from "@/lib/record-scope-server";
import { SYSTEMS, type SystemKey } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { techBoqBlocksIssue } from "@/lib/offer-templates";
import { getFormatBranding } from "@/lib/document-settings";
import { getPrintCompany, gstState, paymentTerm, phones } from "@/lib/print-company";
import { buttonClass, LinkButton } from "@/components/ui";
import { Callout, DocNotes, DocSignature } from "@/components/patterns";
import { PrintFormat, UpiQr } from "@/components/print-format";
import { QuotePrintBoq } from "../../_components/lines-table";
import { AnnexureAmcPrint, AnnexureHeading, AnnexureRefillPrint, CentralContactNote } from "../../_components/annexure-print";
import { loadOfferDocument } from "../../_lib/offer-document";
import { emails } from "@/lib/print-company";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Quotation", async () => (await (await getDb()).select({ n: quotations.number }).from(quotations).where(eq(quotations.id, id)))[0]?.n);
}

/**
 * Customer copy in the client's quotation format: letterhead band, Bill to and Quote details boxes, the bill of
 * quantities with totals and amount in words, bank details with the UPI QR; then terms, the central contact and
 * signatures (the verification QR was taken off the print at the client's request, 26 Dec 2026). FA / FE techno-commercial offers add the covering letter and Annexures A to C.
 * Built only from loadOfferDocument (customer-safe: no cost, markup or margin; central contact, not the salesperson).
 */
export default async function PrintQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("quotations", "quotations");
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const db = await getDb();
  const doc = await loadOfferDocument(db, id);
  if (!doc || !(await quoteIdInScope(db, id))) notFound(); // v5: sales prints only its own quotations
  const [branding, pc] = await Promise.all([getFormatBranding(db, doc.companyKey), getPrintCompany(db, doc.companyKey)]);
  const { quote: q, customer: cust, company, template, offerType } = doc;
  const isOffer = offerType !== "standard";

  // Annexure A shows which lines still carry a specification to confirm (from the technical BOQ).
  const lines = doc.lines.map((l) => (l.specToConfirm ? { ...l, remarks: ["Spec to confirm", l.remarks].filter(Boolean).join(": ") } : l));
  const totals = { ...doc.totals, cost: 0, marginPct: 0 };
  const blocked = techBoqBlocksIssue(q);
  const letters = { amc: "B", refill: doc.amcOptions.length ? "C" : "B" };
  const custState = gstState(cust?.gstin, cust?.state || "Tamil Nadu");
  const intra = custState.code && pc.stateCode ? custState.code === pc.stateCode : custState.name.toLowerCase() === pc.state.toLowerCase();
  const payment = paymentTerm(doc.terms);
  const band = [doc.brand !== company.name ? doc.brand : "", company.tagline].filter(Boolean).join(" | ");

  const details: [string, string][] = [["Quote No.", q.number]];
  if (isOffer) details.push(["Revision", String(q.revision).padStart(2, "0")]);
  details.push(["Date", fmtDate(q.quoteDate)], ["Valid Until", fmtDate(q.validUntil)], ["Place of Supply", custState.name || "-"], ["GST Type", intra ? "CGST + SGST" : "IGST"]);
  // payment terms print once, in the terms below, not again in this box (keeps a short quotation on one page)
  if (payment && !doc.terms.some((t) => t.includes(payment))) details.push(["Payment", payment]);
  if (q.projectName) details.push(["Project", q.projectName]);
  if (q.siteLocation) details.push(["Site", q.siteLocation]);
  if (q.system) details.push(["System", SYSTEMS[q.system as SystemKey] ?? q.system]);

  // bank details print beside the totals, under the amount in words, so a short quotation stays on one page
  const bank = (pc.bank.bankName || pc.bank.accountNo) ? (
    <section className="bank">
      <div className="bd">
        <div className="t">Bank Details{pc.bank.bankName ? `: ${pc.bank.bankName}` : ""}</div>
        <table><tbody>
          <tr><td>Beneficiary</td><td>: {(pc.bank.accountName || company.name).toUpperCase()}</td></tr>
          {pc.bank.accountNo && <tr><td>A/C No.</td><td>: {pc.bank.accountNo}</td></tr>}
          {pc.bank.ifsc && <tr><td>IFSC Code</td><td>: {pc.bank.ifsc}</td></tr>}
          {pc.bank.branch && <tr><td>Branch</td><td>: {pc.bank.branch}</td></tr>}
        </tbody></table>
      </div>
      {pc.upiId && (
        <div className="qr">
          <UpiQr upiId={pc.upiId} payee={company.name} amount={totals.grand} size="20mm" />
          <div>Scan &amp; Pay<br />(UPI)</div>
        </div>
      )}
    </section>
  ) : company.bankDetails ? (
    <section className="bank"><div className="bd"><div className="t">Bank Details</div><p className="pre">{company.bankDetails}</p></div></section>
  ) : null;

  return (
    <PrintFormat
      variant="q"
      watermark={blocked ? "Draft: specs to confirm" : undefined}
      screenControls={blocked ? (
        <Callout tone="warning" title="Technical BOQ not approved yet">
          Some lines carry a specification to confirm. The site engineer must approve the technical BOQ before this copy is issued to the customer.
        </Callout>
      ) : undefined}
      toolbar={{
        backHref: `/quotations/${id}`,
        backLabel: `Back to ${q.number}`,
        actions: (
          <>
            <LinkButton href={`/tech-boq/${id}`} variant="secondary" data-help="quote-print-tech-boq">
              <ClipboardCheck className="icon-sm" aria-hidden /> Technical BOQ
            </LinkButton>
            <a href={`/quotations/${id}/export`} className={buttonClass("secondary")} download data-help="quote-print-excel">
              <FileSpreadsheet className="icon-sm" aria-hidden /> Download Excel
            </a>
          </>
        ),
      }}
    >
      {/* Letterhead */}
      <div className="lh-top">
        <div className="lh-band" title={band || undefined}>{band && <span style={{ display: "block", color: "#fff", fontSize: "6.5pt", fontWeight: 700, lineHeight: "2.6mm", paddingLeft: "2mm", whiteSpace: "nowrap", overflow: "hidden" }}>{band}</span>}</div>
        {/* eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings */}
        {branding.partners && <img className="lh-partners" src={branding.partners} alt="Partner brands" />}
      </div>
      <header className="lh">
        {/* eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings or a bundled brand file */}
        <img className="lh-logo" src={branding.letterhead} alt="Chakraa Fire" />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="lh-name">{company.name}</div>
          <div className="lh-grid">
            <div className="it"><MapPin aria-hidden /><span className="pre">{company.address}</span></div>
            {/* each number stays whole: if the line wraps, it breaks between the numbers, never inside one */}
            <div className="it">{phones(pc) && <><Phone aria-hidden /><span>{[pc.phone, pc.phone2].filter(Boolean).map((n, i) => <span key={i} className="nw">{i > 0 ? ", " : ""}{n}</span>)}</span></>}</div>
            <div className="it">{company.email && <><Mail aria-hidden /><span>{emails(company)}</span></>}</div>
            <div className="it">{company.website && <><Globe aria-hidden /><span>{company.website.replace(/^https?:\/\//, "")}</span></>}</div>
          </div>
          {company.gstin && <div style={{ fontSize: "8.5pt", marginTop: "1mm", color: "#333" }}>GSTIN: <b>{company.gstin}</b></div>}
        </div>
      </header>

      {isOffer && <h1 className="pf-title" style={{ fontSize: "12pt", margin: "4mm 0 0" }}>{template.title}</h1>}

      <div className="boxes pf-keep">
        <section className="rbox bill">
          <div className="rtitle">BILL TO</div>
          <p className="nm">{cust?.name ?? "-"}</p>
          {cust?.gstin && <p>GSTIN: {cust.gstin}</p>}
          {(cust?.address || cust?.city) && <p className="pre">{[cust?.address, cust?.city].filter(Boolean).join(", ")}</p>}
          {cust?.contactPerson && <p>Attn: {cust.contactPerson}</p>}
          {cust?.phone && <p><Phone aria-hidden />{cust.phone}</p>}
        </section>
        <section className="rbox">
          <div className="rtitle">QUOTE DETAILS</div>
          <table className="qd"><tbody>{details.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
        </section>
      </div>

      {isOffer && (
        <div style={{ marginTop: "4mm" }}>
          <p>Dear Sir or Madam,<br />{template.intro}</p>
          <AnnexureHeading>Annexure A - New supply / project BOQ</AnnexureHeading>
          <p>{template.boqIntro}</p>
        </div>
      )}

      <p className="sect">BILL OF QUANTITIES</p>
      <QuotePrintBoq lines={lines} totals={totals} discountPct={q.discountPct} gstPct={q.gstPct} intra={intra}
        lump={{ lumpSum: q.lumpSum, lumpSumSections: q.lumpSumSections }} options={doc.options} aside={bank} />
      {template.boqNote && <p style={{ fontSize: "8pt", color: "#555", marginTop: "2mm" }}>{template.boqNote}</p>}


      <div className="after">
        {doc.terms.length > 0 && (
          <DocNotes title={isOffer ? "Commercial terms" : "Terms and conditions"}>
            <ol className="list-decimal space-y-0.5 pl-5 font-semibold text-[var(--doc-ink)]">
              {doc.terms.map((t, i) => <li key={i}>{t.replace(/^\d+[.)]\s*/, "")}</li>)}
            </ol>
          </DocNotes>
        )}
        {/* v5: the central office contact, never the salesperson's phone or email */}
        <CentralContactNote contact={doc.contact} />

        <DocSignature company={company.name} signatory={branding.signatory} left="Customer acceptance (name, signature and seal)" />

        <AnnexureAmcPrint options={doc.amcOptions} technicalScope={template.technicalScope} coverage={template.coverage} letter={letters.amc} />
        <AnnexureRefillPrint rows={doc.refillRows} totals={doc.refillTotals} letter={letters.refill} />
      </div>
    </PrintFormat>
  );
}
