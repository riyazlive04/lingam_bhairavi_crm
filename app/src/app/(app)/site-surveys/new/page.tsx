/** New site survey: the questionnaire filled at the building. Prefills from a lead with ?leadId=. Maintainer: Sirah Digital. */
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { HOME_STATE } from "@/lib/nbc";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { saveSurvey } from "../actions";
import { SurveyForm, type SurveyFormValues } from "../_components/survey-form";
import { getNbcSettings, loadRules } from "../_lib/data";

export const metadata = { title: "New site survey" };

const posInt = (v: string | undefined) => (v && /^\d+$/.test(v) && Number(v) > 0 ? Number(v) : null);

export default async function NewSurveyPage({ searchParams }: { searchParams: Promise<{ leadId?: string; customerId?: string; err?: string }> }) {
  const user = await requireUser("surveys");
  if (!canWrite(user.role, "surveys")) redirect("/forbidden");
  const db = await getDb();
  const sp = await searchParams;
  const leadId = posInt(sp.leadId);
  const [custs, rules, cfg, [lead]] = await Promise.all([
    db.select({ id: customers.id, name: customers.name, city: customers.city }).from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name)),
    loadRules(db, { activeOnly: true }),
    getNbcSettings(db),
    leadId ? db.select().from(leads).where(eq(leads.id, leadId)) : Promise.resolve([]),
  ]);
  const customerId = posInt(sp.customerId) ?? lead?.customerId ?? null;
  const initial: SurveyFormValues = {
    id: null, customerId, leadId: lead?.id ?? null,
    projectName: lead ? (lead.company || lead.name) + (lead.requirement?.trim() ? `: ${lead.requirement.trim().split(/\r?\n/)[0].trim().slice(0, 120)}` : "") : "",
    siteAddress: lead?.city ?? "", state: HOME_STATE, groupCode: "", subdivision: "", heightM: null, floorsAbove: null, basements: null,
    plotAreaSqm: null, builtUpAreaSqm: null, rooms: null, setbacks: {}, approachRoadM: null, supply: "", notes: "", areaAsTold: "",
  };
  return (
    <FormPage
      title="New site survey"
      subtitle="Answer the questions at the building. The NBC check tells which fire protection systems are required."
      back={{ href: "/site-surveys", label: "Site surveys" }}
      notices={<Flash err={sp.err} />}
    >
      <SurveyForm
        action={saveSurvey}
        initial={initial}
        customers={custs}
        lead={lead ? { id: lead.id, label: `${lead.number} · ${lead.company || lead.name}` } : null}
        rules={rules}
        setbackCheckM={cfg.setbackCheckM}
        cancelHref={lead ? `/leads/${lead.id}` : "/site-surveys"}
      />
    </FormPage>
  );
}
