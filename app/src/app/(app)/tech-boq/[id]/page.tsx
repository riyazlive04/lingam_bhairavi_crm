import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canApproveTechBoq, canRead, canReadTechBoq, canWrite } from "@/lib/rbac";
import { SYSTEMS, type SystemKey } from "@/lib/constants";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { isEditableStatus } from "@/lib/quotations";
import { canSeeQuote } from "@/lib/record-scope";
import { Flash } from "@/components/ui";
import { DocNotes, DocSignature, DocumentSheet } from "@/components/patterns";
import { TechBoqPrintTable } from "../../quotations/_components/annexure-print";
import { OfferTechBoqPanel, type TechBoqLine } from "../../quotations/_components/offer-tech-boq-panel";
import { loadOfferDocument } from "../../quotations/_lib/offer-document";

export const metadata = { title: "Technical BOQ" };

/**
 * Technical bill of quantities (Reference Pack page 3): quantities and specifications to confirm, no prices.
 * Open to quotation readers and the site engineer, who approves it here (canReadTechBoq / canApproveTechBoq).
 */
export default async function TechBoqPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  if (!canReadTechBoq(user.role)) redirect("/forbidden");
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const db = await getDb();
  const doc = await loadOfferDocument(db, id);
  if (!doc || !canSeeQuote(user, doc.quote)) notFound(); // v5: sales sees only its own quotations
  const { quote: q, customer: cust, company } = doc;
  // price-free copy of the lines: nothing priced reaches this page's markup
  const lines: TechBoqLine[] = doc.lines.map((l) => ({
    id: l.id, boqRef: l.boqRef, description: l.description, qty: l.qty, uom: l.uom, remarks: l.remarks, specToConfirm: l.specToConfirm,
  }));
  const printLines = doc.lines.map((l) => ({ ...l, supplyRate: 0, erectionRate: 0 }));
  const [decider] = q.techBoqApprovedBy != null
    ? await db.select({ name: users.name }).from(users).where(eq(users.id, q.techBoqApprovedBy))
    : [];

  const meta: [ReactNode, ReactNode][] = [["Revision", String(q.revision).padStart(2, "0")]];
  if (q.projectName) meta.push(["Project", q.projectName]);
  if (q.siteLocation) meta.push(["Site", q.siteLocation]);
  if (q.system) meta.push(["System", SYSTEMS[q.system as SystemKey] ?? q.system]);
  const canQuote = canRead(user.role, "quotations");

  return (
    <DocumentSheet
      company={{ name: doc.brand, tagline: company.name !== doc.brand ? company.name : company.tagline, address: company.address, gstin: company.gstin, phone: company.phone, email: company.email }}
      title="Technical bill of quantities"
      numberLabel="Reference"
      number={q.number}
      date={fmtDate(q.quoteDate)}
      meta={meta}
      party={cust ? { label: "Customer", name: cust.name, address: cust.address, city: cust.city, state: cust.state, gstin: cust.gstin } : undefined}
      watermark={q.techBoqStatus === "pending" || q.techBoqStatus === "rejected" ? "Not approved" : undefined}
      screenControls={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          <OfferTechBoqPanel quotationId={id} lines={lines} status={q.techBoqStatus} note={q.techBoqNote} decidedByName={decider?.name ?? null}
            decidedAt={q.techBoqApprovedAt} canFlag={canWrite(user.role, "quotations") || canApproveTechBoq(user.role)} canDecide={canApproveTechBoq(user.role)}
            editable={isEditableStatus(q.status)} from="tech" />
        </>
      }
      toolbar={{ backHref: canQuote ? `/quotations/${id}?tab=documents` : "/tech-boq", backLabel: canQuote ? `Back to ${q.number}` : "Technical BOQs" }}
    >
      <p>Illustrative quantities only; engineering must confirm final specifications, approved makes and applicable standards before release.</p>
      <TechBoqPrintTable lines={printLines} />
      <DocNotes>
        <p>Attach approved drawings, equipment datasheets, scope boundaries and acceptance criteria. Confirm all mandatory fire safety requirements with a qualified engineer.</p>
        {q.techBoqStatus === "approved" && (
          <p className="font-medium text-[var(--doc-ink)]">Engineering approval: {decider?.name ?? "approved"}{q.techBoqApprovedAt ? `, ${fmtDateTime(q.techBoqApprovedAt)}` : ""}</p>
        )}
      </DocNotes>
      <DocSignature company={company.name} left="Customer acceptance" rightLabel="Site engineer" />
    </DocumentSheet>
  );
}
