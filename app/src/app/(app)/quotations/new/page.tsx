import { redirect } from "next/navigation";
import { getActiveCompany } from "@/lib/active-company";
import { ChevronRight, FileSpreadsheet, UserPlus } from "lucide-react";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { boqTemplates, customers, leads, users } from "@/db/schema";
import { lastSalespersonOfCustomer, salespersonOptions } from "@/lib/salesperson-server";
import { isSalespersonRole } from "@/lib/salesperson";
import { requireUser } from "@/lib/auth";
import { canEditItemHsn, canSeeBuyingCost, canWrite } from "@/lib/rbac";
import { SYSTEMS, type SystemKey } from "@/lib/constants";
import { addDays, todayIST } from "@/lib/format";
import { getPricingSettings } from "@/lib/pricing";
import { followUpEveryDays } from "@/lib/follow-up-gap";
import { getCompanySettings } from "@/lib/quotations";
import { Field, Flash, Input, LinkButton, Select, Textarea } from "@/components/ui";
import { GstinFormField } from "@/components/gstin-field";
import { gstLookupReady } from "@/lib/gst-lookup";
import { PARTY_NAME_HINT } from "@/lib/party-similar";
import { Callout, FormFooter, FormPage, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { startQuotation, saveQuotation } from "../actions";
import { QuoteEditor } from "../_components/quote-editor";
import { StartChoice } from "../_components/start-choice";
import { customerLastPrices, loadCatalog } from "../_lib/data";
import { refillGridLines, templateGridLines } from "../_lib/grid";

export const metadata = { title: "New quotation" };

type SP = {
  step?: string; customerId?: string; templateId?: string; cats?: string; markup?: string; validity?: string;
  projectName?: string; site?: string; err?: string; ok?: string; source?: string; assetIds?: string;
  /** the new customer's name is like an existing customer's: offer "Create anyway" */
  similar?: string;
  /** Leads (v3): set by "Create quotation" on a lead; carried to step 2 and read by saveQuotation to link the new quotation. */
  leadId?: string;
  /** v6: additional quotation for a running project */
  projectId?: string;
};

const posInt = (v: string | undefined) => {
  const x = Number(v);
  return Number.isInteger(x) && x > 0 ? x : null;
};
const numIn = (v: string | undefined, fallback: number, min: number, max: number) => {
  const x = Number(v);
  return v != null && v !== "" && Number.isFinite(x) && x >= min && x <= max ? x : fallback;
};

const editorTemplates = async (db: Awaited<ReturnType<typeof getDb>>) => (await db.select({ id: boqTemplates.id, name: boqTemplates.name, system: boqTemplates.system }).from(boqTemplates)
  .where(eq(boqTemplates.active, true)).orderBy(asc(boqTemplates.name)))
  .map((t) => ({ id: t.id, name: t.name, group: t.name.startsWith("Master BOQ:") ? "Master BOQ categories" : (SYSTEMS[t.system as SystemKey] ?? t.system) }));

export default async function NewQuotationPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("quotations", "quotations");
  if (!canWrite(user, "quotations")) redirect("/forbidden");
  const db = await getDb();
  const sp = await searchParams;
  const pricing = await getPricingSettings(db);
  const customerId = posInt(sp.customerId);
  const templateId = posInt(sp.templateId);
  // v6: Sales can skip the site survey and build the BOQ from whole Master BOQ categories (?cats=1,2,3)
  const catIds = [...new Set((sp.cats ?? "").split(",").map((x) => posInt(x.trim())).filter((x): x is number => x != null))].slice(0, 20);
  // v5: only buying-cost roles choose the markup; everyone else quotes at the default
  const markup = canSeeBuyingCost(user.role) ? numIn(sp.markup, pricing.defaultMarkupPct, 0, 500) : pricing.defaultMarkupPct;
  const validity = Math.round(numIn(sp.validity, pricing.quoteValidityDays, 1, 365));

  // Coming from the Refill Tracker (?source=refill&assetIds=1,2,3) → skip step 1 and pre-fill refill lines.
  const refillAssetIds = sp.source === "refill"
    ? (sp.assetIds ?? "").split(",").map((s) => posInt(s.trim())).filter((x): x is number => x != null)
    : [];

  // ------------------------------------------------------------ step 2: BOQ grid
  if ((sp.step === "2" || refillAssetIds.length > 0) && customerId) {
    const [cust] = await db.select({ id: customers.id, name: customers.name, city: customers.city }).from(customers).where(eq(customers.id, customerId));
    if (!cust) redirect(`/quotations/new?err=${encodeURIComponent("Customer not found")}`);
    const [tmpl] = templateId ? await db.select().from(boqTemplates).where(eq(boqTemplates.id, templateId)) : [];
    const showCost = canSeeBuyingCost(user.role);
    const [catalog, tmplLines, refillLines, company, customerPrices] = await Promise.all([
      loadCatalog(db, { withCost: showCost, markupPct: markup }),
      Promise.all([...(tmpl ? [tmpl.id] : []), ...catIds.filter((c) => c !== tmpl?.id)].map((tid) => templateGridLines(db, tid, markup, showCost))).then((x) => x.flat()),
      refillGridLines(db, cust.id, refillAssetIds, markup, showCost),
      getCompanySettings(db, await getActiveCompany(user)), // v7: terms of the company the quote goes into
      customerLastPrices(db, cust.id),
    ]);
    const lines = [...refillLines, ...tmplLines];
    // v9: a salesperson quoting is the salesperson; otherwise the lead's owner, or the customer's last one for a refill quote
    const leadOwner = user.role !== "sales"
      ? posInt(sp.leadId) ? (await db.select({ role: users.role, id: users.id }).from(leads).innerJoin(users, eq(users.id, leads.ownerId)).where(eq(leads.id, posInt(sp.leadId)!)).limit(1))[0] : undefined
      : undefined;
    const defaultSalesperson = user.role === "sales" ? user.id
      : leadOwner && isSalespersonRole(leadOwner.role) ? leadOwner.id
      : refillAssetIds.length ? await lastSalespersonOfCustomer(db, cust.id) : null;
    const salespeople = await salespersonOptions(db, defaultSalesperson);
    const catNames = catIds.length ? (await db.select({ name: boqTemplates.name }).from(boqTemplates).where(inArray(boqTemplates.id, catIds))).map((c) => c.name.replace(/^Master BOQ: /, "")) : [];
    const today = todayIST();
    const back = `/quotations/new?${new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "err" && k !== "ok" && typeof v === "string") as [string, string][]).toString()}`;
    const step1 = `/quotations/new?${new URLSearchParams({ customerId: String(cust.id), ...(templateId ? { templateId: String(templateId) } : {}), ...(catIds.length ? { cats: catIds.join(",") } : {}), ...(posInt(sp.leadId) ? { leadId: String(posInt(sp.leadId)) } : {}), ...(posInt(sp.projectId) ? { projectId: String(posInt(sp.projectId)) } : {}) }).toString()}`;
    return (
      <FormPage
        width="wide"
        eyebrow="Step 2 of 2"
        title="Enter quantities"
        subtitle={<>{cust.name}{tmpl ? <> · {tmpl.name}</> : null}{catNames.length ? <> · {catNames.join(", ")}</> : null}{!tmpl && !catNames.length ? " · blank quotation" : null}. Only lines with a quantity are saved.</>}
        back={{ href: step1, label: "Back to step 1" }}
        notices={<Flash err={sp.err} />}
      >
        <QuoteEditor
          canSaveToItem={canEditItemHsn(user)}
          action={saveQuotation}
          back={back}
          header={{
            customerId: cust.id, customerName: cust.name + (cust.city ? `, ${cust.city}` : ""),
            templateId: tmpl?.id ?? null, templateName: tmpl?.name ?? null,
            projectName: sp.projectName ?? "", siteLocation: sp.site ?? cust.city ?? "",
            system: refillAssetIds.length ? "extinguisher_refill" : tmpl?.system ?? "", quoteDate: today, validUntil: addDays(today, validity), nextFollowUpDate: addDays(today, await followUpEveryDays(db)),
            markupPct: showCost ? markup : 0, discountPct: 0, gstPct: pricing.gstPct, terms: company.quoteTerms, notes: "",
            salespersonId: defaultSalesperson,
          }}
          salespeople={salespeople}
          templates={await editorTemplates(db)}
          initialLines={lines}
          catalog={catalog}
          showCost={showCost}
          minMarginPct={pricing.minMarginPct}
          canChangeMarkup={showCost}
          today={today}
          approvalMode={pricing.approvalMode}
          noApprovalBelow={pricing.noApprovalBelow}
          cancelHref={step1}
          customerPrices={customerPrices}
        />
      </FormPage>
    );
  }

  // ------------------------------------------------------------ step 1: customer / project / template
  const similarName = sp.similar === "1";
  const [custs, templates, lookup] = await Promise.all([
    db.select({ id: customers.id, name: customers.name, city: customers.city }).from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name)),
    db.select({ id: boqTemplates.id, name: boqTemplates.name, system: boqTemplates.system }).from(boqTemplates).where(eq(boqTemplates.active, true)).orderBy(asc(boqTemplates.id)),
    gstLookupReady(db),
  ]);
  const bySystem = new Map<string, typeof templates>();
  const masterCats = templates.filter((t) => t.name.startsWith("Master BOQ:"));
  for (const t of templates) if (!t.name.startsWith("Master BOQ:")) bySystem.set(t.system, [...(bySystem.get(t.system) ?? []), t]);

  return (
    <FormPage
      eyebrow="Step 1 of 2"
      title="New quotation"
      subtitle="Choose the customer, the project and a standard BOQ. You enter quantities in the next step."
      back={{ href: "/quotations", label: "Quotations" }}
      notices={
        <>
          <Flash err={sp.err} ok={sp.ok} />
          <Callout tone="info" icon={FileSpreadsheet} title="Have the consultant's Excel?"
            action={<LinkButton href="/boq-import" variant="secondary" size="sm" data-help="quote-import-instead">Import BOQ instead</LinkButton>}>
            Upload it and each row is matched to your items with the latest price.
          </Callout>
        </>
      }
    >
      <form action={startQuotation} className="space-y-4">
        {/* Leads (v3): optional link back to the lead this quotation is for. */}
        {posInt(sp.leadId) && <input type="hidden" name="leadId" value={posInt(sp.leadId)!} />}
        {posInt(sp.projectId) && <input type="hidden" name="projectId" value={posInt(sp.projectId)!} />}
        <FormSection title="Customer" description="Pick an existing customer, or add a new one here.">
          <Field label="Existing customer" className="sm:col-span-2" hint="Or leave this empty and add a new customer below">
            <Select name="customerId" defaultValue={customerId ?? ""} data-help="quote-customer-select">
              <option value="">Select a customer</option>
              {custs.map((c) => <option key={c.id} value={c.id}>{c.name}{c.city ? `, ${c.city}` : ""}</option>)}
            </Select>
          </Field>
          <details className="group rounded-xl border border-line sm:col-span-2" data-help="quote-new-customer" open={similarName || undefined}>
            <summary className="flex cursor-pointer select-none items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-muted dark:text-brand-300">
              <UserPlus className="icon-sm" aria-hidden /> Add a new customer instead
            </summary>
            <div className="grid gap-4 border-t border-line p-4 sm:grid-cols-2">
              {similarName && (
                <Callout tone="warning" className="sm:col-span-2" title="A customer with a similar name is already there"
                  action={<SubmitButton variant="secondary" size="sm" name="confirmSimilar" value="1" pendingText="Loading BOQ…">Create anyway</SubmitButton>}>
                  To use that customer, pick it under Existing customer and clear the name below. Is this a different company? Check the name and click Create anyway.
                </Callout>
              )}
              <Field label="Customer name" className="sm:col-span-2" hint={`${PARTY_NAME_HINT}. If filled, a new customer is created and used for this quotation.`}>
                <Input name="newName" maxLength={200} autoComplete="organization" />
              </Field>
              <Field label="Phone">
                <Input name="newPhone" type="tel" maxLength={30} inputMode="tel" placeholder="98XXXXXXXX" />
              </Field>
              <Field label="Email">
                <Input name="newEmail" type="email" maxLength={160} />
              </Field>
              <Field label="City">
                <Input name="newCity" maxLength={80} defaultValue="Hosur" />
              </Field>
              <GstinFormField name="newGstin" lookup={lookup} hint="Optional. Saved on the customer for invoices." fill={{ name: "newName", address: "newAddress", city: "newCity" }} />
              <Field label="Address" className="sm:col-span-2">
                <Textarea name="newAddress" maxLength={2000} className="min-h-16" />
              </Field>
            </div>
          </details>
        </FormSection>

        <FormSection title="Project and BOQ" description="Choose how the quotation starts. Lines left at zero are not saved.">
          <Field label="Project name">
            <Input name="projectName" maxLength={200} defaultValue={sp.projectName} data-help="quote-project-name" placeholder="For example: hydrant and sprinkler for new warehouse" />
          </Field>
          <Field label="Site location">
            <Input name="siteLocation" maxLength={200} defaultValue={sp.site} data-help="quote-site-location" placeholder="For example: SIPCOT Phase II, Hosur" />
          </Field>
          <StartChoice
            masterCats={masterCats.map((t) => ({ id: t.id, name: t.name }))}
            groups={[...bySystem.entries()].map(([sys, list]) => ({ label: SYSTEMS[sys as SystemKey] ?? sys, templates: list.map((t) => ({ id: t.id, name: t.name })) }))}
            initialMode={catIds.length ? "categories" : templateId ? "template" : "blank"}
            templateId={templateId}
            catIds={catIds}
          />
          {canSeeBuyingCost(user.role) ? (
            <Field label="Markup % over latest cost" hint={`Default ${pricing.defaultMarkupPct}% from pricing settings`} required>
              <Input name="markupPct" data-help="quote-markup-start" type="number" inputMode="decimal" min={0} max={500} step="0.5" defaultValue={markup} required className="text-right" />
            </Field>
          ) : null}
          <Field label="Validity (days)" required>
            <Input name="validityDays" data-help="quote-validity" type="number" inputMode="numeric" min={1} max={365} step={1} defaultValue={validity} required className="text-right" />
          </Field>
        </FormSection>

        <FormFooter cancelHref="/quotations">
          <SubmitButton pendingText="Loading BOQ…" data-help="quote-next-step">Next: enter quantities <ChevronRight className="icon-sm" aria-hidden /></SubmitButton>
        </FormFooter>
      </form>
    </FormPage>
  );
}
