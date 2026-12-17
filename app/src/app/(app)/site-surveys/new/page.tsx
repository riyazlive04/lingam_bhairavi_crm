/**
 * New site survey: the questionnaire filled at the building. Prefills from a lead with ?leadId=, a customer with
 * ?customerId=, or a site visit with ?visitId= (v6, REQ-092). Stand-alone, the engineer can pick an open lead or a
 * customer (REQ-094). Maintainer: Sirah Digital.
 */
import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, leads, siteVisits } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canAssignVisits, canWrite } from "@/lib/rbac";
import { HOME_STATE } from "@/lib/nbc";
import { Flash } from "@/components/ui";
import { Callout, FormPage } from "@/components/patterns";
import { saveSurvey } from "../actions";
import { SurveyForm, type LeadPick, type SurveyFormValues } from "../_components/survey-form";
import { getNbcSettings, loadRules } from "../_lib/data";
import { fmtDate } from "@/lib/format";
import { leadScope } from "@/lib/record-scope";

export const metadata = { title: "New site survey" };

const posInt = (v: string | undefined) => (v && /^\d+$/.test(v) && Number(v) > 0 ? Number(v) : null);
const leadProjectName = (l: { company: string | null; name: string; requirement: string | null }) =>
  (l.company || l.name) + (l.requirement?.trim() ? `: ${l.requirement.trim().split(/\r?\n/)[0].trim().slice(0, 120)}` : "");

export default async function NewSurveyPage({ searchParams }: { searchParams: Promise<{ leadId?: string; customerId?: string; visitId?: string; err?: string }> }) {
  const user = await requireUser("surveys", "surveys");
  if (!canWrite(user, "surveys")) redirect("/forbidden");
  const db = await getDb();
  const sp = await searchParams;
  const visitIdParam = posInt(sp.visitId);
  const [visit] = visitIdParam ? await db.select().from(siteVisits).where(eq(siteVisits.id, visitIdParam)) : [];
  // an engineer only starts surveys from their own visits
  const okVisit = visit && (visit.engineerId === user.id || canAssignVisits(user.role)) ? visit : undefined;
  const leadId = posInt(sp.leadId) ?? okVisit?.leadId ?? null;
  const [custs, rules, cfg, [lead], openLeads] = await Promise.all([
    db.select({ id: customers.id, name: customers.name, city: customers.city }).from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name)),
    loadRules(db, { activeOnly: true }),
    getNbcSettings(db),
    leadId ? db.select().from(leads).where(eq(leads.id, leadId)) : Promise.resolve([]),
    // REQ-094: open leads to pick from (engineers have no Leads page, so only what the survey needs is sent)
    leadId ? Promise.resolve([]) : db.select({ id: leads.id, number: leads.number, name: leads.name, company: leads.company, city: leads.city, requirement: leads.requirement, customerId: leads.customerId })
      .from(leads).where(and(inArray(leads.status, ["new", "contacted", "quoted", "negotiation"]), leadScope(user))).orderBy(desc(leads.id)).limit(300),
  ]);
  const leadPicks: LeadPick[] = openLeads.map((l) => ({
    id: l.id, label: `${l.number} · ${l.company || l.name}${l.city ? `, ${l.city}` : ""}`, customerId: l.customerId, projectName: leadProjectName(l), siteAddress: l.city ?? "",
  }));
  const customerId = posInt(sp.customerId) ?? okVisit?.customerId ?? lead?.customerId ?? null;
  const initial: SurveyFormValues = {
    id: null, customerId, leadId: lead?.id ?? null,
    projectName: lead ? leadProjectName(lead) : okVisit?.siteName ?? "",
    siteAddress: okVisit?.address ?? lead?.city ?? "", state: HOME_STATE, groupCode: "", subdivision: "", heightM: null, floorsAbove: null, basements: null,
    plotAreaSqm: null, builtUpAreaSqm: null, rooms: null, setbacks: {}, approachRoadM: null, supply: "", notes: okVisit?.notes ?? "", areaAsTold: "",
    geoLat: null, geoLng: null, mapLink: okVisit?.mapLink ?? "", visitId: okVisit?.id ?? null,
  };
  return (
    <FormPage
      title="New site survey"
      subtitle="Answer the questions at the building. The NBC check tells which fire protection systems are required."
      back={{ href: okVisit ? "/site-visits" : "/site-surveys", label: okVisit ? "Site visits" : "Site surveys" }}
      notices={<>
        <Flash err={sp.err} />
        {okVisit && <Callout tone="info" title={`From the site visit on ${fmtDate(okVisit.visitDate)}`}>Saving the survey marks the visit as visited and links them.</Callout>}
      </>}
    >
      <SurveyForm
        action={saveSurvey}
        initial={initial}
        customers={custs}
        lead={lead ? { id: lead.id, label: `${lead.number} · ${lead.company || lead.name}` } : null}
        leads={leadPicks}
        rules={rules}
        setbackCheckM={cfg.setbackCheckM}
        cancelHref={okVisit ? "/site-visits" : lead ? `/leads/${lead.id}` : "/site-surveys"}
      />
    </FormPage>
  );
}
