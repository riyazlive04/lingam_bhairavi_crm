import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { ClipboardCheck, FileSpreadsheet } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { quoteIdInScope } from "@/lib/record-scope-server";
import { SYSTEMS, type SystemKey } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { techBoqBlocksIssue } from "@/lib/offer-templates";
import { getDocPrintBranding } from "@/lib/document-settings";
import { buttonClass, LinkButton } from "@/components/ui";
import { Callout, DocNotes, DocSignature, DocumentSheet } from "@/components/patterns";
import { QuoteLinesTable } from "../../_components/lines-table";
import { VerifyQr } from "../../_components/verify-qr";
import { AnnexureAmcPrint, AnnexureHeading, AnnexureRefillPrint, CentralContactNote } from "../../_components/annexure-print";
import { loadOfferDocument } from "../../_lib/offer-document";

export const metadata = { title: "Print quotation" };

/**
 * Customer copy: standard quotation, or the FA / FE techno-commercial offer (covering letter, Annexure A
 * supply BOQ, standard terms, signature, Annexure B AMC options, Annexure C refill schedule).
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
  const branding = await getDocPrintBranding(db, doc.companyKey); // owner's logo, signatory and (when switched on) signature and stamp
  const { quote: q, customer: cust, company, template, offerType } = doc;
  const isOffer = offerType !== "standard";

  const meta: [ReactNode, ReactNode][] = [];
  if (isOffer) meta.push(["Revision", String(q.revision).padStart(2, "0")]);
  meta.push(["Valid until", fmtDate(q.validUntil)]);
  if (q.projectName) meta.push(["Project", q.projectName]);
  if (q.siteLocation) meta.push(["Site", q.siteLocation]);
  if (q.system) meta.push(["System", SYSTEMS[q.system as SystemKey] ?? q.system]);
  const extra: ReactNode[] = [];
  if (cust?.contactPerson) extra.push(`Kind attention: ${cust.contactPerson}`);
  if (cust?.phone) extra.push(`Phone ${cust.phone}`);
  // Annexure A shows which lines still carry a specification to confirm (from the technical BOQ).
  const lines = doc.lines.map((l) => (l.specToConfirm ? { ...l, remarks: ["Spec to confirm", l.remarks].filter(Boolean).join(": ") } : l));
  const totals = { ...doc.totals, cost: 0, marginPct: 0 };
  const blocked = techBoqBlocksIssue(q);
  const letters = { amc: "B", refill: doc.amcOptions.length ? "C" : "B" };

  return (
    <DocumentSheet
      company={{
        // Offer letterhead: the brand (quotation's own, else settings company.brand) over the legal name.
        name: doc.brand,
        logo: branding.logo,
        tagline: [company.name !== doc.brand ? company.name : "", company.tagline].filter(Boolean).join(" | "),
        address: company.address,
        gstin: company.gstin,
        phone: company.phone,
        email: company.email,
        website: company.website,
      }}
      title={template.title}
      numberLabel={isOffer ? "Reference" : "Quotation no."}
      number={q.number}
      date={fmtDate(q.quoteDate)}
      meta={meta}
      party={{ label: isOffer ? "Customer" : "To", name: cust?.name ?? "-", address: cust?.address, city: cust?.city, state: cust?.state, gstin: cust?.gstin, extra }}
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
      <p>Dear Sir or Madam,<br />{template.intro}</p>

      {isOffer && (
        <>
          <AnnexureHeading>Annexure A - New supply / project BOQ</AnnexureHeading>
          <p>{template.boqIntro}</p>
        </>
      )}
      <QuoteLinesTable lines={lines} totals={totals} discountPct={q.discountPct} gstPct={q.gstPct} print
        lump={{ lumpSum: q.lumpSum, lumpSumSections: q.lumpSumSections }} options={doc.options} />
      {template.boqNote && <p className="text-[0.75rem] text-[var(--doc-soft)]">{template.boqNote}</p>}

      {doc.terms.length > 0 && (
        <DocNotes title={isOffer ? "Commercial terms" : "Terms and conditions"}>
          <ol className="list-decimal space-y-0.5 pl-5 font-semibold text-[var(--doc-ink)]">
            {doc.terms.map((t, i) => <li key={i}>{t}</li>)}
          </ol>
        </DocNotes>
      )}
      {company.bankDetails && (
        <DocNotes title="Bank details">
          <p className="whitespace-pre-line">{company.bankDetails}</p>
        </DocNotes>
      )}
      {/* v5: the central office contact, never the salesperson's phone or email */}
      <CentralContactNote contact={doc.contact} />

      {/* verify-qr: Agent D's verification QR block lives here, above the signature */}
      <VerifyQr quotation={q} />

      <DocSignature company={company.name} signatory={branding.signatory} left="Customer acceptance (name, signature and seal)" />

      <AnnexureAmcPrint options={doc.amcOptions} technicalScope={template.technicalScope} coverage={template.coverage} letter={letters.amc} />
      <AnnexureRefillPrint rows={doc.refillRows} totals={doc.refillTotals} letter={letters.refill} />
    </DocumentSheet>
  );
}
