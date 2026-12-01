/** Lead follow-up agent: due follow-ups, uncontacted new leads, quiet quoted leads. Deterministic rules. Maintainer: Sirah Digital. */
import "server-only";
import { eq, inArray, ne, sql } from "drizzle-orm";
import { leadActivities, leads } from "@/db/schema";
import { daysBetween, fmtDate, moneyShort } from "@/lib/format";
import { isQuotedIdle, isUncontacted, leadSourceLabel, OPEN_LEAD_STATUSES, syncLeadStatuses } from "@/lib/leads";
import { defineAgent, numericParams } from "./define";
import { describeDue, plural, severityForLateness, toISTDate } from "./rules";
import type { AlertDraft } from "./types";

const meta = {
  uncontactedHours: { label: "Alert when a new lead is not contacted within (hours)", min: 1, max: 240, unit: "hours" },
  quotedIdleDays: { label: "Alert when a quoted lead has no activity for (days)", min: 1, max: 90, unit: "days" },
};

export const leadFollowupAgent = defineAgent({
  key: "lead_followup",
  name: "Lead Follow-up Agent",
  description: "Watches every open enquiry. Reminds the owner when a lead's follow-up is due or overdue, when a new lead has not been contacted in time, and when a quoted lead has gone quiet. Also keeps each lead's status in step with its quotation (sent, negotiation, won, lost).",
  ownerRole: "sales",
  defaultParams: { uncontactedHours: 24, quotedIdleDays: 7 },
  paramSchema: numericParams(meta),
  paramMeta: meta,
  minutesSavedPerAlert: 4,
  minutesSavedPerAction: 1,
  async run({ db, today, params }) {
    const synced = await syncLeadStatuses(db);

    const act = db
      .select({
        leadId: leadActivities.leadId,
        n: sql<number>`count(*)`.mapWith(Number).as("n"),
        last: sql<string | null>`max(${leadActivities.date})::text`.as("last"),
      })
      .from(leadActivities)
      .where(ne(leadActivities.mode, "status"))
      .groupBy(leadActivities.leadId)
      .as("act");
    const rows = await db
      .select({
        id: leads.id, number: leads.number, name: leads.name, company: leads.company, phone: leads.phone, source: leads.source,
        status: leads.status, estValue: leads.estValue, ownerId: leads.ownerId, nextFollowUpDate: leads.nextFollowUpDate,
        requirement: leads.requirement, createdAt: leads.createdAt, n: act.n, last: act.last,
      })
      .from(leads)
      .leftJoin(act, eq(act.leadId, leads.id))
      .where(inArray(leads.status, [...OPEN_LEAD_STATUSES]));

    const now = new Date();
    const out: AlertDraft[] = [];
    for (const l of rows) {
      const who = l.company ? `${l.name}, ${l.company}` : l.name;
      const base = { entityType: "lead", entityId: l.id, link: `/leads/${l.id}`, assignedRole: "sales" as const, assignedUserId: l.ownerId ?? null };
      const value = Number(l.estValue) > 0 ? ` · about ${moneyShort(l.estValue)}` : "";
      const call = l.phone ? ` Call ${l.phone}.` : "";
      const nAct = Number(l.n ?? 0);

      // 1) follow-up due today or overdue
      if (l.nextFollowUpDate && l.nextFollowUpDate <= today) {
        const late = daysBetween(l.nextFollowUpDate, today);
        out.push({
          ...base,
          dedupeKey: `lead:due:${l.id}:${l.nextFollowUpDate}`,
          severity: severityForLateness(late, 5),
          title: `Follow up lead ${l.number} · ${who}: ${describeDue(l.nextFollowUpDate, today)}`,
          message: `${leadSourceLabel(l.source)} enquiry${value}. ${nAct ? `Last contact ${fmtDate(l.last)}.` : "Nobody has contacted them yet."}${call} Log the call with the next date to clear this alert.`,
          dueDate: l.nextFollowUpDate,
        });
        continue;
      }
      // 2) new lead not contacted in time
      if (isUncontacted(l, nAct, now, params.uncontactedHours)) {
        const hours = Math.floor((now.getTime() - l.createdAt.getTime()) / 3600_000);
        out.push({
          ...base,
          dedupeKey: `lead:new:${l.id}`,
          severity: hours > params.uncontactedHours * 3 ? "critical" : "warning",
          title: `New lead ${l.number} · ${who} not contacted for ${hours >= 48 ? plural(Math.floor(hours / 24), "day") : plural(hours, "hour")}`,
          message: `${leadSourceLabel(l.source)} enquiry${value}.${l.requirement ? ` Needs: ${l.requirement.slice(0, 120)}.` : ""}${call} A quick call while the enquiry is fresh wins more business.`,
          dueDate: toISTDate(l.createdAt),
        });
        continue;
      }
      // 3) quoted lead gone quiet
      const createdOn = toISTDate(l.createdAt) ?? today;
      if (isQuotedIdle(l.status, l.last, createdOn, today, params.quotedIdleDays)) {
        const since = l.last && l.last > createdOn ? l.last : createdOn;
        out.push({
          ...base,
          dedupeKey: `lead:idle:${l.id}:${since}`,
          severity: "warning",
          title: `Quoted lead ${l.number} · ${who}: no activity for ${plural(daysBetween(since, today), "day")}`,
          message: `Status ${l.status}${value}. Last activity ${fmtDate(since)}.${call} Ask whether they need a revision or a site visit.`,
          dueDate: since,
        });
      }
    }
    return {
      alerts: out,
      actions: synced,
      notes: synced ? [`Updated ${plural(synced, "lead")} from their quotation status`] : [],
    };
  },
});
