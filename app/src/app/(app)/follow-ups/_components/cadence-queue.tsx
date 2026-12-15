/**
 * v5: the coordinator's list of day 1 / 5 / 15 calls (late, due today, next 7 days) on open quotations.
 * Coordinators see the calls assigned to them and unassigned ones; operations and the owner see all.
 */
import Link from "@/components/link";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { PhoneCall } from "lucide-react";
import type { DB } from "@/db";
import { customers, followUps, quotations, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import { followUpPlanned, isIndependentRole, slotState } from "@/lib/follow-up-cadence";
import { addDays, daysBetween, fmtDate, money0, todayIST } from "@/lib/format";
import { telLink } from "@/lib/quotations";
import { canSeeSellingValues } from "@/lib/rbac";
import { buttonClass } from "@/components/ui";
import { SectionCard, StatusPill } from "@/components/patterns";
import { CadenceRecordForm } from "./cadence-form";

/** Open planned slots up to a week ahead, for the queue and its count. */
export async function cadenceSlots(db: DB, user: { id: number; role: Role }, today = todayIST()) {
  const mine = user.role === "coordinator" ? or(eq(followUps.userId, user.id), isNull(followUps.userId)) : undefined;
  return db.select({
    id: followUps.id, quotationId: followUps.quotationId, date: followUps.date, dayOffset: followUps.dayOffset, outcome: followUps.outcome, notes: followUps.notes,
    assignee: users.name, number: quotations.number, grandTotal: quotations.grandTotal, customer: customers.name, contact: customers.contactPerson, phone: customers.phone,
  }).from(followUps)
    .innerJoin(quotations, eq(quotations.id, followUps.quotationId))
    .innerJoin(customers, eq(customers.id, quotations.customerId))
    .leftJoin(users, eq(users.id, followUps.userId))
    .where(and(followUpPlanned, inArray(quotations.status, ["sent", "negotiation"]), sql`${followUps.date} <= ${addDays(today, 7)}::date`, mine))
    .orderBy(asc(followUps.date), asc(followUps.id));
}

export async function CadenceQueue({ db, user, back }: { db: DB; user: { id: number; role: Role }; back: string }) {
  if (!isIndependentRole(user.role)) return null;
  const today = todayIST();
  const slots = await cadenceSlots(db, user, today);
  const late = slots.filter((s) => s.date < today).length;
  const showValue = canSeeSellingValues(user.role);
  return (
    <SectionCard id="bucket-independent" title="Independent calls (day 1, 5, 15)" icon={PhoneCall} count={slots.length} flush
      description={slots.length ? `${late ? `${late} late · ` : ""}Confirm the customer received the quotation and record what they said.` : undefined}
      empty={slots.length === 0 && "No coordinator calls due in the next 7 days."}>
      <ul className="divide-y divide-line">
        {slots.map((s) => {
          const st = slotState(s, today);
          const tel = telLink(s.phone);
          return (
            <li key={s.id} className="space-y-2 p-4 sm:px-5">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/quotations/${s.quotationId}?tab=follow-ups`} className="font-semibold text-brand-700 hover:underline dark:text-brand-300">{s.number}</Link>
                    <StatusPill semantic="info" label={`Day ${s.dayOffset}`} noDot />
                    {st === "overdue" && <StatusPill status="overdue" label={`${daysBetween(s.date, today)} days late`} />}
                    {st === "due" && <StatusPill status="due" label="Today" />}
                  </div>
                  <p className="mt-0.5 text-sm text-ink">{s.customer}{s.contact && <span className="text-ink-soft"> · {s.contact}</span>}</p>
                </div>
                <div className="shrink-0 text-caption text-ink-soft sm:text-right">
                  {showValue && <p className="text-sm font-semibold tabular-nums text-ink">{money0(s.grandTotal)}</p>}
                  <p>Due {fmtDate(s.date)}{s.assignee ? ` · ${s.assignee}` : " · unassigned"}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {tel ? <a href={tel} className={buttonClass("secondary", "sm")}><PhoneCall className="icon-sm" aria-hidden /> {s.phone}</a> : <span className="text-caption text-ink-faint">No phone on record</span>}
              </div>
              {st !== "upcoming" && (
                <details className="rounded-xl border border-line">
                  <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-brand-700 dark:text-brand-300">Record this call</summary>
                  <div className="border-t border-line p-3"><CadenceRecordForm followUpId={s.id} back={back} idPrefix={`cq${s.id}`} /></div>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
