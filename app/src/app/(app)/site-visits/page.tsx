/**
 * Site visits (v6, REQ-092). Engineers see My visits: today and overdue first, then coming up, then the last done.
 * Sales, Operations and the Owner see every engineer's visits and can assign a stand-alone visit.
 */
import { and, eq, gt, inArray, lte, type SQL } from "drizzle-orm";
import { CalendarCheck, CalendarClock, CalendarPlus, History } from "lucide-react";
import { getDb } from "@/db";
import { siteVisits } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canAssignVisits } from "@/lib/rbac";
import { todayIST } from "@/lib/format";
import { Flash, Select } from "@/components/ui";
import { ListPage, SectionCard } from "@/components/patterns";
import { listEngineers, listVisits } from "./_lib/visits";
import { VisitItem } from "./_components/visit-item";
import { AssignVisitForm } from "./_components/assign-visit-form";
import { engineerLoad } from "./_components/visits-panel";

export const metadata = { title: "Site visits" };

export default async function SiteVisitsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; engineer?: string; view?: string }> }) {
  const user = await requireUser("surveys");
  const sp = await searchParams;
  const db = await getDb();
  const today = todayIST();
  const assigner = canAssignVisits(user.role);
  const mine = user.role === "engineer" || sp.view === "mine";
  const engineerFilter = !mine && assigner && Number(sp.engineer) > 0 ? Number(sp.engineer) : null;
  const who: SQL | undefined = mine ? eq(siteVisits.engineerId, user.id) : engineerFilter ? eq(siteVisits.engineerId, engineerFilter) : undefined;
  const back = `/site-visits${engineerFilter ? `?engineer=${engineerFilter}` : ""}`;

  const [due, upcoming, recent, engineers, load] = await Promise.all([
    listVisits(db, and(who, eq(siteVisits.status, "scheduled"), lte(siteVisits.visitDate, today)), { order: "asc", limit: 100 }),
    listVisits(db, and(who, eq(siteVisits.status, "scheduled"), gt(siteVisits.visitDate, today)), { order: "asc", limit: 100 }),
    listVisits(db, and(who, inArray(siteVisits.status, ["visited", "cancelled"])), { order: "desc", limit: 20 }),
    assigner ? listEngineers(db) : Promise.resolve([]),
    assigner ? engineerLoad(db, today) : Promise.resolve({}),
  ]);
  const engineerOpts = engineers.map((e) => ({ id: e.id, name: e.name }));
  const item = (v: (typeof due)[number]) => (
    <VisitItem key={v.id} v={v} user={user} today={today} back={back} engineers={assigner ? engineerOpts : undefined} showEngineer={!mine} />
  );

  return (
    <ListPage
      title={mine ? "My site visits" : "Site visits"}
      subtitle={mine ? "Visits assigned to you. Start the survey from the visit, or mark it visited." : "Visits assigned to the site engineers, with their status."}
      density={false}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      filters={assigner && engineers.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          {(
            <form action="/site-visits" className="flex items-center gap-2">
              <Select name="engineer" defaultValue={engineerFilter ?? ""} aria-label="Engineer" className="h-9.5">
                <option value="">Any engineer</option>
                {engineers.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </Select>
              <button type="submit" className="h-9.5 rounded-lg border border-line px-3 text-sm font-medium hover:bg-muted">Show</button>
            </form>
          )}
        </div>
      ) : undefined}
    >
      <div className="space-y-4">
        <div data-help="visits-due"><SectionCard title="Today and overdue" icon={CalendarCheck} count={due.length} flush empty={due.length === 0 && "Nothing due today."}>
          <ul className="divide-y divide-line">{due.map(item)}</ul>
        </SectionCard></div>
        <SectionCard title="Coming up" icon={CalendarClock} count={upcoming.length} flush empty={upcoming.length === 0 && "No visits planned yet."}>
          <ul className="divide-y divide-line">{upcoming.map(item)}</ul>
        </SectionCard>
        <SectionCard title="Done or cancelled" icon={History} count={recent.length} flush empty={recent.length === 0 && "None yet."}>
          <ul className="divide-y divide-line">{recent.map(item)}</ul>
        </SectionCard>
        {assigner && (
          <div data-help="visits-assign-standalone"><SectionCard title="Assign a site visit" icon={CalendarPlus}
            description="For a site without a lead yet. From a lead, customer or project, use the Site visits card on that page so the visit is linked.">
            <AssignVisitForm engineers={engineers} load={load} defaults={{}} back="/site-visits" today={today} askSite />
          </SectionCard></div>
        )}
      </div>
    </ListPage>
  );
}
