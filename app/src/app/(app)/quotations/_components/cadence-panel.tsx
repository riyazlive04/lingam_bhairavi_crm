/** v5: the coordinator's day 1 / 5 / 15 calls for one quotation (loads its own rows; nothing shows before issue). */
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { PhoneCall } from "lucide-react";
import type { DB } from "@/db";
import { followUps, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import { isIndependentRole, slotState, type SlotState } from "@/lib/follow-up-cadence";
import { fmtDate, todayIST } from "@/lib/format";
import { FOLLOWUP_MODE_LABEL, FOLLOWUP_OUTCOME_LABEL } from "@/lib/quotations";
import { SectionCard, StatusPill, type StatusSemantic } from "@/components/patterns";
import { CadenceRecordForm } from "../../follow-ups/_components/cadence-form";

const STATE: Record<SlotState, { label: string; semantic: StatusSemantic }> = {
  done: { label: "Done", semantic: "success" }, overdue: { label: "Late", semantic: "danger" },
  due: { label: "Due today", semantic: "warning" }, upcoming: { label: "Planned", semantic: "neutral" },
};

export async function CadencePanel({ db, quotationId, role, open, back }: { db: DB; quotationId: number; role: Role; open: boolean; back: string }) {
  const rows = await db.select({ f: followUps, userName: users.name }).from(followUps).leftJoin(users, eq(users.id, followUps.userId))
    .where(and(eq(followUps.quotationId, quotationId), isNotNull(followUps.dayOffset))).orderBy(asc(followUps.dayOffset), asc(followUps.id));
  if (!rows.length) return null;
  const today = todayIST();
  const canRecord = isIndependentRole(role) && open;
  return (
    <SectionCard title="Independent follow-up (day 1, 5, 15)" icon={PhoneCall} count={rows.length}
      description="Calls by the coordinator, separate from the salesperson: did the customer receive the quotation, and what did they say?">
      <ul className="space-y-3">
        {rows.map(({ f, userName }) => {
          const st = slotState(f, today);
          const s = STATE[st];
          return (
            <li key={f.id} className="rounded-xl border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-ink">Day {f.dayOffset} · {fmtDate(f.date)}</p>
                <span className="flex flex-wrap items-center gap-1.5">
                  {f.outcomeVerified && <StatusPill semantic="success" label="Verified" noDot />}
                  <StatusPill semantic={s.semantic} label={s.label} />
                </span>
              </div>
              {st === "done" ? (
                <div className="mt-1 text-ink-soft">
                  <p>{FOLLOWUP_MODE_LABEL[f.mode] ?? f.mode}{f.outcome ? ` · ${FOLLOWUP_OUTCOME_LABEL[f.outcome] ?? f.outcome}` : ""}{userName ? ` · ${userName}` : ""}</p>
                  {f.notes && <p className="mt-0.5 whitespace-pre-line text-ink">{f.notes}</p>}
                </div>
              ) : (
                <p className="mt-1 text-caption text-ink-soft">{userName ? `Assigned to ${userName}` : "Not assigned: any coordinator can make this call"}</p>
              )}
              {canRecord && st !== "done" && st !== "upcoming" && (
                <details className="mt-2 rounded-lg border border-line">
                  <summary className="cursor-pointer px-3 py-2 font-medium text-brand-700 dark:text-brand-300">Record this call</summary>
                  <div className="border-t border-line p-3"><CadenceRecordForm followUpId={f.id} back={back} idPrefix={`cad${f.id}`} /></div>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
