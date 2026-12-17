/** Edit a site survey (draft or awaiting the owner). Maintainer: Sirah Digital. */
import { notFound, redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, leads, siteSurveys } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { HOME_STATE, parseSurveyStatus } from "@/lib/nbc";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { saveSurvey } from "../../actions";
import { SurveyForm } from "../../_components/survey-form";
import { getNbcSettings, loadRules } from "../../_lib/data";

export const metadata = { title: "Edit site survey" };

export default async function EditSurveyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("surveys", "surveys");
  if (!canWrite(user, "surveys")) redirect("/forbidden");
  const { id } = await params;
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid <= 0) notFound();
  const db = await getDb();
  const sp = await searchParams;
  const [s] = await db.select().from(siteSurveys).where(eq(siteSurveys.id, sid));
  if (!s) notFound();
  const st = parseSurveyStatus(s.status);
  if (st === "approved" || st === "quoted") redirect(`/site-surveys/${sid}?err=${encodeURIComponent("An approved survey can't be edited. Ask the owner to reopen it")}`);
  const [custs, rules, cfg, [lead]] = await Promise.all([
    db.select({ id: customers.id, name: customers.name, city: customers.city }).from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name)),
    loadRules(db, { activeOnly: true }),
    getNbcSettings(db),
    s.leadId ? db.select().from(leads).where(eq(leads.id, s.leadId)) : Promise.resolve([]),
  ]);
  const a = s.answers ?? {};
  const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : "");
  const n = (k: string) => (typeof a[k] === "number" ? (a[k] as number) : a[k] != null && a[k] !== "" && Number.isFinite(Number(a[k])) ? Number(a[k]) : null);
  return (
    <FormPage
      eyebrow={s.number}
      title="Edit site survey"
      subtitle="Saving runs the NBC check again with the current rule table."
      back={{ href: `/site-surveys/${sid}`, label: s.number }}
      notices={<Flash err={sp.err} />}
    >
      <SurveyForm
        action={saveSurvey}
        initial={{
          id: s.id, customerId: s.customerId, leadId: s.leadId, projectName: s.projectName, siteAddress: s.siteAddress ?? "", state: s.state ?? HOME_STATE,
          groupCode: s.groupCode ?? "", subdivision: s.subdivision ?? "", heightM: s.heightM, floorsAbove: s.floorsAbove, basements: s.basements,
          plotAreaSqm: s.plotAreaSqm, builtUpAreaSqm: s.builtUpAreaSqm, rooms: s.rooms, setbacks: s.setbacks ?? {},
          approachRoadM: n("approachRoadM"), supply: s.supply ?? "", notes: str("notes"), areaAsTold: str("areaAsTold"),
          geoLat: s.geoLat, geoLng: s.geoLng, mapLink: s.mapLink ?? "",
        }}
        customers={custs}
        lead={lead ? { id: lead.id, label: `${lead.number} · ${lead.company || lead.name}` } : null}
        rules={rules}
        setbackCheckM={cfg.setbackCheckM}
        cancelHref={`/site-surveys/${sid}`}
      />
    </FormPage>
  );
}
