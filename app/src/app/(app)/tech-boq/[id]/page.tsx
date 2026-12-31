import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { asc, count, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { boqTemplateLines, boqTemplates, items, users, quotationLines, quotations } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canApproveTechBoq, canRead, canReadTechBoq, canWrite } from "@/lib/rbac";
import { SYSTEMS, type SystemKey } from "@/lib/constants";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { isQuoteLocked } from "@/lib/price-controls";
import { canSeeQuote } from "@/lib/record-scope";
import { Flash } from "@/components/ui";
import { DocNotes, DocSignature, DocumentSheet } from "@/components/patterns";
import { TechBoqPrintTable } from "../../quotations/_components/annexure-print";
import { OfferTechBoqPanel, type TechBoqLine } from "../../quotations/_components/offer-tech-boq-panel";
import { loadOfferDocument } from "../../quotations/_lib/offer-document";
import { TechBoqEditor } from "../../quotations/_components/tech-boq-editor";
import { QuoteFilesPanel } from "../../quotations/_components/quote-files-panel";
import { BoqSheetsLinks, MasterPickSection } from "../../quotations/_components/master-pick-section"; // v10 master BOQ hook
import { getDocPrintBranding } from "@/lib/document-settings";
import { MASTER_CATEGORIES } from "@/lib/master-boq";
import { emails } from "@/lib/print-company";
import { canSeeStockHints, freeStockHints } from "@/lib/stock-hint-server";
import { likelyItemForLine } from "@/lib/item-match";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Technical BOQ", async () => (await (await getDb()).select({ n: quotations.number }).from(quotations).where(eq(quotations.id, id)))[0]?.n);
}

/**
 * Technical bill of quantities (Reference Pack page 3): quantities and specifications to confirm, no prices.
 * Open to quotation readers and the site engineer, who approves it here (canReadTechBoq / canApproveTechBoq).
 */
export default async function TechBoqPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  if (!canReadTechBoq(user)) redirect("/forbidden");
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
  const branding = await getDocPrintBranding(db, doc.companyKey); // the company logo on every print
  const [decider] = q.techBoqApprovedBy != null
    ? await db.select({ name: users.name }).from(users).where(eq(users.id, q.techBoqApprovedBy))
    : [];

  const meta: [ReactNode, ReactNode][] = [["Revision", String(q.revision).padStart(2, "0")]];
  if (q.projectName) meta.push(["Project", q.projectName]);
  if (q.siteLocation) meta.push(["Site", q.siteLocation]);
  if (q.system) meta.push(["System", SYSTEMS[q.system as SystemKey] ?? q.system]);
  const canQuote = canRead(user, "quotations");
  // v6: the site engineer (and quotation writers) build the BOQ here, from scratch or from a BOQ template
  const canEditBoq = (canApproveTechBoq(user.role) || canWrite(user, "quotations")) && !isQuoteLocked(q);
  const [templates, itemRows, tplLines] = canEditBoq
    ? await Promise.all([
        db.select({ id: boqTemplates.id, name: boqTemplates.name, lines: count(boqTemplateLines.id) }).from(boqTemplates)
          .leftJoin(boqTemplateLines, eq(boqTemplateLines.templateId, boqTemplates.id)).where(eq(boqTemplates.active, true))
          .groupBy(boqTemplates.id, boqTemplates.name).orderBy(sql`case when ${boqTemplates.name} like 'Master BOQ:%' then 0 else 1 end`, asc(boqTemplates.id)),
        db.select({ name: items.name, description: items.description, boqCategory: items.boqCategory }).from(items).where(eq(items.active, true)).orderBy(asc(items.name)),
        db.select({ templateId: boqTemplateLines.templateId, description: boqTemplateLines.description }).from(boqTemplateLines),
      ])
    : [[], [], []];
  // 31 Dec 2026 (client): free stock under item-linked lines in the editor (one batch; none for roles without stock)
  const lineItem = new Map(canEditBoq && canSeeStockHints(user)
    ? (await db.select({ id: quotationLines.id, itemId: quotationLines.itemId }).from(quotationLines).where(eq(quotationLines.quotationId, id))).map((r) => [r.id, r.itemId])
    : []);
  // v10: a typed line (no item) shows the stock of the item it most likely means (code / part no., exact name, or a
  // clear best match). Read only: the BOQ has no prices, the link is made on the quotation.
  const typed = doc.lines.filter((l) => lineItem.has(l.id) && lineItem.get(l.id) == null && l.description.trim().length >= 3);
  const matchList = typed.length
    ? await db.select({ id: items.id, code: items.code, name: items.name, groupName: items.groupName, size: items.size, make: items.make, uom: items.uom }).from(items).where(eq(items.active, true))
    : [];
  const guessOf = new Map<number, { itemId: number; code: string }>();
  for (const l of typed) { const g = likelyItemForLine(l.description, matchList); if (g) guessOf.set(l.id, { itemId: g.id, code: g.code }); }
  const stock = lineItem.size ? await freeStockHints(db, [...lineItem.values(), ...[...guessOf.values()].map((g) => g.itemId)]) : {};
  // v10: a category whose every line is already on this BOQ shows as added, so after a save the engineer sees what is in
  const onBoq = new Set(doc.lines.map((l) => l.description.trim().toLowerCase()));
  const tplAdded = (tplId: number) => {
    const ls = tplLines.filter((l) => l.templateId === tplId);
    return ls.length > 0 && ls.every((l) => onBoq.has(l.description.trim().toLowerCase()));
  };
  // 31 Dec 2026 (client): the new master list (the client's files, imported on Items > Master list) can be added a whole
  // category at a time next to the old Master BOQ categories, so the engineer picks Old or New
  const masterCats = MASTER_CATEGORIES.map((c) => {
    const ds = itemRows.filter((r) => r.boqCategory === c.key).map((r) => (r.description || r.name).trim().toLowerCase());
    return { key: c.key, name: c.label, lines: ds.length, added: ds.length > 0 && ds.every((d) => onBoq.has(d)) };
  }).filter((c) => c.lines > 0);

  return (
    <DocumentSheet
      company={{ name: doc.brand, tagline: company.name !== doc.brand ? company.name : company.tagline, address: company.address, gstin: company.gstin, phone: company.phone, email: emails(company), logo: branding.logo }}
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
            decidedAt={q.techBoqApprovedAt} canFlag={canWrite(user, "quotations") || canApproveTechBoq(user.role)} canDecide={canApproveTechBoq(user.role)}
            editable={!isQuoteLocked(q)} from="tech" />
          <QuoteFilesPanel quotationId={id} canEdit={canApproveTechBoq(user.role) || canWrite(user, "quotations")} canOpenSurvey={canRead(user, "surveys")} isAdmin={user.role === "admin"} />
          {/* the editor breaks out of the A4-wide toolbar column on wide screens so Description gets the room (client meeting) */}
          {canEditBoq && (
            <div className="xl:-mx-16 2xl:-mx-40">
            <TechBoqEditor quotationId={id} lines={lines.map(({ id: lid, boqRef, description, qty, uom, remarks }) => ({ id: lid, boqRef, description, qty, uom, remarks, itemId: lineItem.get(lid) ?? null, guess: guessOf.get(lid) ?? null }))} stock={stock}
              templates={templates.map((t) => ({ id: t.id, name: t.name, lines: Number(t.lines), added: tplAdded(t.id) }))} itemNames={[...new Set(itemRows.map((r) => r.name))]} masterCats={masterCats} />
            </div>
          )}
          {/* v10 master BOQ hook: pick master items per category, and the Excel with one sheet per category (no prices for the engineer) */}
          {canEditBoq && <MasterPickSection quotationId={id} />}
          <BoqSheetsLinks quotationId={id} />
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
