/**
 * Site visits on a lead, customer or project (v6, REQ-092): the visits and their status, plus the assign form
 * for Sales, Operations and the Owner. Server component.
 */
import { and, eq, gte } from "drizzle-orm";
import { CalendarPlus, MapPin } from "lucide-react";
import type { DB } from "@/db";
import { siteVisits } from "@/db/schema";
import { SectionCard } from "@/components/patterns";
import { canAssignVisits, canRead } from "@/lib/rbac";
import type { Role } from "@/lib/constants";
import { listEngineers, listVisits } from "../_lib/visits";
import { AssignVisitForm, type AssignDefaults } from "./assign-visit-form";
import { VisitItem } from "./visit-item";

/** Scheduled visits per engineer per day from today on, for the "n visits that day" hint. */
export async function engineerLoad(db: DB, today: string) {
  const rows = await db.select({ e: siteVisits.engineerId, d: siteVisits.visitDate }).from(siteVisits)
    .where(and(eq(siteVisits.status, "scheduled"), gte(siteVisits.visitDate, today)));
  const out: Record<number, Record<string, number>> = {};
  for (const r of rows) (out[r.e] ??= {})[r.d] = (out[r.e]?.[r.d] ?? 0) + 1;
  return out;
}

export async function VisitsPanel({ db, user, today, scope, defaults, back, allowAssign = true }: {
  db: DB; user: { id: number; role: Role }; today: string;
  scope: { leadId: number } | { customerId: number } | { projectId: number };
  defaults: AssignDefaults; back: string; allowAssign?: boolean;
}) {
  if (!canRead(user.role, "surveys") && !canAssignVisits(user.role)) return null;
  const where = "leadId" in scope ? eq(siteVisits.leadId, scope.leadId)
    : "customerId" in scope ? eq(siteVisits.customerId, scope.customerId) : eq(siteVisits.projectId, scope.projectId);
  const canAssign = allowAssign && canAssignVisits(user.role);
  const [visits, engineers, load] = await Promise.all([
    listVisits(db, where, { limit: 20 }),
    canAssign ? listEngineers(db) : Promise.resolve([]),
    canAssign ? engineerLoad(db, today) : Promise.resolve({}),
  ]);
  if (!visits.length && !canAssign) return null;
  return (
    <SectionCard id="visits" title="Site visits" icon={MapPin} count={visits.length} flush dataHelp="record-site-visits"
      description="Who visits the site, when, and what happened.">
      {visits.length > 0 && (
        <ul className="divide-y divide-line">
          {visits.map((v) => <VisitItem key={v.id} v={v} user={user} today={today} back={back} engineers={canAssign ? engineers : undefined} />)}
        </ul>
      )}
      {canAssign && (
        <details className="border-t border-line" data-help="visit-assign">
          <summary className="flex min-h-11 cursor-pointer select-none items-center gap-1.5 px-4 text-sm font-medium text-brand-700 hover:bg-muted sm:px-5 dark:text-brand-300">
            <CalendarPlus className="icon-sm" aria-hidden /> Assign a site visit
          </summary>
          <div className="border-t border-line p-4 sm:p-5">
            <AssignVisitForm engineers={engineers} load={load} defaults={defaults} back={back} today={today} />
          </div>
        </details>
      )}
    </SectionCard>
  );
}
