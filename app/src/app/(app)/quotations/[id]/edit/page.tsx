import { notFound, redirect } from "next/navigation";
import { parseCompany } from "@/lib/companies";
import { asc, eq } from "drizzle-orm";
import { SYSTEMS, type SystemKey } from "@/lib/constants";
import { getDb } from "@/db";
import { boqTemplates, customers, quotations, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canEditItemHsn, canSeeBuyingCost, canWrite } from "@/lib/rbac";
import { canSeeQuote } from "@/lib/record-scope";
import { todayIST } from "@/lib/format";
import { getPricingSettings, parseApprovalStatus } from "@/lib/pricing";
import { getCompanySettings, isEditableStatus } from "@/lib/quotations";
import { getOfferTemplateOverrides, offerTemplate, parseOfferType, resolveOfferTerms } from "@/lib/offer-templates";
import { isQuoteLocked } from "@/lib/price-controls";
import { Flash } from "@/components/ui";
import { Callout, FormPage, StatusPill } from "@/components/patterns";
import { saveQuotation } from "../../actions";
import { QuoteEditor } from "../../_components/quote-editor";
import { customerLastPrices, loadCatalog } from "../../_lib/data";
import { optionGridLines, quotationGridLines } from "../../_lib/grid";
import { cleanSections } from "@/lib/quote-options";
import { salespersonOptions } from "@/lib/salesperson-server";

export const metadata = { title: "Edit quotation" };

const editorTemplates = async (db: Awaited<ReturnType<typeof getDb>>) => (await db.select({ id: boqTemplates.id, name: boqTemplates.name, system: boqTemplates.system }).from(boqTemplates)
  .where(eq(boqTemplates.active, true)).orderBy(asc(boqTemplates.name)))
  .map((t) => ({ id: t.id, name: t.name, group: t.name.startsWith("Master BOQ:") ? "Master BOQ categories" : (SYSTEMS[t.system as SystemKey] ?? t.system) }));

export default async function EditQuotationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("quotations", "quotations");
  if (!canWrite(user, "quotations")) redirect("/forbidden");
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const db = await getDb();
  const sp = await searchParams;
  const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
  if (!q || !canSeeQuote(user, q)) notFound(); // v5: sales edits only its own quotations
  if (!isEditableStatus(q.status)) redirect(`/quotations/${id}?err=${encodeURIComponent(`A ${q.status} quotation can't be edited. Use Revise instead`)}`);
  // v5: issued quotations are locked (the save action refuses them too)
  if (isQuoteLocked(q)) redirect(`/quotations/${id}?err=${encodeURIComponent("This quotation has been issued and is locked. Use Revise to make a new revision")}`);
  const showCost = canSeeBuyingCost(user.role);
  // the terms box shows exactly what prints: this quote's own terms, else the default for its offer type (Settings)
  const [company, overrides] = await Promise.all([getCompanySettings(db, parseCompany(q.company)), getOfferTemplateOverrides(db)]);
  const offerType = parseOfferType(q.offerType);
  const printedTerms = resolveOfferTerms({ offerType, quoteTerms: q.terms, companyTerms: company.quoteTerms, template: offerTemplate(offerType, overrides) }).join("\n");
  const [[cust], tmplRows, pricing, catalog, lines, customerPrices, opt, salespeople] = await Promise.all([
    db.select({ name: customers.name, city: customers.city }).from(customers).where(eq(customers.id, q.customerId)),
    q.templateId ? db.select({ name: boqTemplates.name }).from(boqTemplates).where(eq(boqTemplates.id, q.templateId)) : Promise.resolve([]),
    getPricingSettings(db),
    loadCatalog(db, { withCost: showCost, markupPct: q.markupPct }),
    quotationGridLines(db, q, showCost),
    customerLastPrices(db, q.customerId, q.id),
    optionGridLines(db, q.id, showCost),
    salespersonOptions(db, q.salespersonId),
  ]);

  // owner meeting 17 Dec: the owner's change notes stay in front of the team until it goes back for approval
  const changes = parseApprovalStatus(q.approvalStatus) === "changes_requested";
  const [owner] = changes && q.approvedBy ? await db.select({ name: users.name }).from(users).where(eq(users.id, q.approvedBy)) : [];

  return (
    <FormPage
      width="wide"
      eyebrow="Edit quotation"
      title={<span className="flex flex-wrap items-center gap-2">{q.number} <StatusPill status={q.status} /></span>}
      subtitle={q.approvalStatus === "approved"
        ? "Only lines with a quantity are saved. Changing prices or quantities sends an approved quotation back for approval."
        : "Only lines with a quantity are saved."}
      back={{ href: `/quotations/${id}`, label: q.number }}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          {changes && (
            <Callout tone="danger" title={`Changes requested by ${owner?.name ?? "the owner"}`}>
              <span className="block whitespace-pre-line" data-help="quote-edit-change-note">{q.approvalNote ?? "The owner asked for changes."}</span>
              <span className="mt-1 block text-caption">Make these changes and save. Then press “Send back for approval” on the quotation page and say what you changed.</span>
            </Callout>
          )}
          {q.status !== "draft" && (
            <Callout tone="info" title="This quotation was already sent">
              Consider using Revise on the quotation page instead, so the sent version stays on record.
            </Callout>
          )}
        </>
      }
    >
      <QuoteEditor
        canSaveToItem={canEditItemHsn(user)}
        action={saveQuotation}
        back={`/quotations/${id}/edit`}
        header={{
          id: q.id, number: q.number, customerId: q.customerId, customerName: cust ? cust.name + (cust.city ? `, ${cust.city}` : "") : `Customer #${q.customerId}`,
          templateId: q.templateId, templateName: tmplRows[0]?.name ?? null,
          projectName: q.projectName ?? "", siteLocation: q.siteLocation ?? "", system: q.system ?? "",
          quoteDate: q.quoteDate, validUntil: q.validUntil ?? "", nextFollowUpDate: q.nextFollowUpDate ?? "", markupPct: showCost ? q.markupPct : 0, discountPct: q.discountPct, gstPct: q.gstPct,
          terms: printedTerms, notes: q.notes ?? "",
          lumpSum: q.lumpSum, lumpSumSections: cleanSections(q.lumpSumSections), options: opt.options,
          salespersonId: q.salespersonId,
        }}
        salespeople={salespeople}
        templates={await editorTemplates(db)}
        initialLines={[...lines, ...opt.lines]}
        catalog={catalog}
        showCost={showCost}
        minMarginPct={pricing.minMarginPct}
        canChangeMarkup={showCost}
        today={todayIST()}
        approvalMode={pricing.approvalMode}
          noApprovalBelow={pricing.noApprovalBelow}
        customerPrices={customerPrices}
        cancelHref={`/quotations/${id}`}
      />
    </FormPage>
  );
}
