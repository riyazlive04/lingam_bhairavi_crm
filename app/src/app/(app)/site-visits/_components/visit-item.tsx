/** One site visit with its actions (Start survey, Mark visited, Reschedule, Cancel). Server component. */
import Link from "@/components/link";
import { CalendarClock, CheckCircle2, ClipboardList, MapPin, Navigation, Phone, XCircle } from "lucide-react";
import { Field, Input, LinkButton, Select, Textarea, cx } from "@/components/ui";
import { StatusPill } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { daysBetween, fmtDate } from "@/lib/format";
import { telLink } from "@/lib/quotations";
import { canRead, canWrite } from "@/lib/rbac";
import type { Role } from "@/lib/constants";
import { mapsSearchFor, slotLabel, systemLabel, TIME_SLOTS, visitStatusLabel } from "@/lib/site-visits";
import { cancelSiteVisit, markSiteVisited, rescheduleSiteVisit } from "../actions";
import { canChangeVisit, type VisitRow } from "../_lib/visits";

const linkCls = "font-medium text-brand-700 hover:underline dark:text-brand-300";
const summaryCls = "inline-flex min-h-9 cursor-pointer select-none items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-medium hover:bg-muted";

export function VisitItem({ v, user, today, back, engineers, showEngineer = true }: {
  v: VisitRow; user: { id: number; role: Role }; today: string; back: string;
  /** offered when handing the visit to someone else on reschedule (assigners only) */
  engineers?: { id: number; name: string }[];
  showEngineer?: boolean;
}) {
  const late = v.status === "scheduled" ? daysBetween(v.visitDate, today) : 0;
  const tel = telLink(v.phone);
  const map = v.mapLink ?? (v.address ? mapsSearchFor(v.address) : null);
  const canChange = v.status === "scheduled" && canChangeVisit(user, v);
  const canSurvey = canWrite(user.role, "surveys") && !v.surveyId && v.status !== "cancelled";
  return (
    <li data-visit-row="" className={cx("space-y-2 px-4 py-3 sm:px-5", late > 0 && "bg-danger-soft/30")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink">{fmtDate(v.visitDate)}</span>
        <span className="text-caption text-ink-soft">{slotLabel(v.timeSlot)}</span>
        <StatusPill status={late > 0 ? "overdue" : v.status} label={late > 0 ? `${late} day${late === 1 ? "" : "s"} overdue` : v.visitDate === today && v.status === "scheduled" ? "Today" : visitStatusLabel(v.status)} />
        {v.rescheduled > 0 && <span className="text-caption text-ink-faint">moved {v.rescheduled}x</span>}
      </div>
      <p className="text-sm font-medium text-ink">
        {v.siteName}
        {v.leadNumber && (canRead(user.role, "leads") ? <> · <Link href={`/leads/${v.leadId}`} className={linkCls}>{v.leadNumber}</Link></> : <span className="text-ink-soft"> · {v.leadNumber}</span>)}
        {v.projectCode && (canRead(user.role, "projects") ? <> · <Link href={`/projects/${v.projectId}`} className={linkCls}>{v.projectCode}</Link></> : <span className="text-ink-soft"> · {v.projectCode}</span>)}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
        {v.address && <span className="inline-flex items-start gap-1"><MapPin className="icon-sm mt-0.5 shrink-0" aria-hidden />{v.address}</span>}
        {v.phone && <span className="inline-flex items-center gap-1"><Phone className="icon-sm" aria-hidden />{tel ? <a href={tel} className={linkCls}>{v.phone}</a> : v.phone}{v.contactName ? ` (${v.contactName})` : ""}</span>}
        {map && <a href={map} target="_blank" rel="noopener noreferrer" className={cx(linkCls, "inline-flex items-center gap-1")}><Navigation className="icon-sm" aria-hidden />Open map</a>}
      </div>
      {v.systems.length > 0 && <p className="text-caption text-ink-soft">Systems: {v.systems.map(systemLabel).join(", ")}</p>}
      {v.notes && <p className="whitespace-pre-line text-sm text-ink">{v.notes}</p>}
      {v.outcome && <p className="text-caption text-ink-soft">{v.status === "cancelled" ? "Cancelled: " : ""}{v.outcome}</p>}
      <p className="text-caption text-ink-faint">
        {showEngineer && <>Engineer {v.engineer ?? "unknown"} · </>}Assigned by {v.assignedByName ?? "unknown"}
        {v.surveyId && <> · Survey <Link href={`/site-surveys/${v.surveyId}`} className={linkCls}>open</Link></>}
      </p>
      {(canChange || canSurvey) && (
        <div className="flex flex-wrap items-start gap-2 pt-1">
          {canSurvey && (
            <LinkButton size="sm" href={`/site-surveys/new?visitId=${v.id}`} data-help="visit-start-survey"><ClipboardList className="icon-sm" aria-hidden /> Start survey</LinkButton>
          )}
          {canChange && (
            <>
              <details className="group">
                <summary className={summaryCls}><CheckCircle2 className="icon-sm" aria-hidden /> Mark visited</summary>
                <form action={markSiteVisited} className="mt-2 w-full max-w-md space-y-2 rounded-xl border border-line p-3">
                  <input type="hidden" name="id" value={v.id} /><input type="hidden" name="back" value={back} />
                  <Field label="What did you find?"><Textarea name="outcome" rows={2} maxLength={1000} placeholder="e.g. Measured the pump room, customer wants hydrant and FAS quote" /></Field>
                  <SubmitButton size="sm" pendingText="Saving…">Save</SubmitButton>
                </form>
              </details>
              <details>
                <summary className={summaryCls}><CalendarClock className="icon-sm" aria-hidden /> Reschedule</summary>
                <form action={rescheduleSiteVisit} className="mt-2 grid w-full max-w-md gap-2 rounded-xl border border-line p-3">
                  <input type="hidden" name="id" value={v.id} /><input type="hidden" name="back" value={back} />
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="New date" required><Input name="visitDate" type="date" min={today} defaultValue={v.visitDate < today ? today : v.visitDate} required /></Field>
                    <Field label="Time">
                      <Select name="timeSlot" defaultValue={v.timeSlot}>{Object.entries(TIME_SLOTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                    </Field>
                  </div>
                  {engineers && engineers.length > 1 && (
                    <Field label="Engineer">
                      <Select name="engineerId" defaultValue={v.engineerId}>{engineers.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select>
                    </Field>
                  )}
                  <Field label="Reason"><Input name="reason" maxLength={500} placeholder="e.g. Customer asked for Monday" /></Field>
                  <SubmitButton size="sm" variant="secondary" pendingText="Saving…">Move visit</SubmitButton>
                </form>
              </details>
              <details>
                <summary className={cx(summaryCls, "text-danger")}><XCircle className="icon-sm" aria-hidden /> Cancel</summary>
                <form action={cancelSiteVisit} className="mt-2 w-full max-w-md space-y-2 rounded-xl border border-line p-3">
                  <input type="hidden" name="id" value={v.id} /><input type="hidden" name="back" value={back} />
                  <Field label="Why?" required><Input name="reason" required minLength={3} maxLength={500} placeholder="e.g. Customer postponed the project" /></Field>
                  <SubmitButton size="sm" variant="danger" pendingText="Cancelling…">Cancel visit</SubmitButton>
                </form>
              </details>
            </>
          )}
        </div>
      )}
    </li>
  );
}
