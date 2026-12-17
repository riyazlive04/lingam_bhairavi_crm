import { notFound } from "next/navigation";
import { and, asc, count, eq } from "drizzle-orm";
import { CalendarClock, ClipboardList, FireExtinguisher, ListChecks, MapPin, Pencil, Printer, UserCog, XCircle } from "lucide-react";
import { getDb } from "@/db";
import { amcContracts, amcExtinguisherChecks, amcVisits, customers, extinguisherAssets, serviceCalls, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { addDays, fmtDate, todayIST } from "@/lib/format";
import { checklistSectionsFor, checklistStats, effectiveAmcStatus } from "@/lib/amc";
import { checkCounts } from "@/lib/amc-extinguishers";
import { Field, Flash, Input, LinkButton, Select, Textarea } from "@/components/ui";
import { Callout, ConfirmButton, DetailPage, KeyValueGrid, MetaChip, SectionCard, StatusPill } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { SystemChips } from "../../../_components/system-chips";
import { VisitForm } from "../../../_components/visit-form";
import { amcAccess } from "../../../_lib/access";
import { assignVisitEngineer, markVisitMissed, rescheduleVisit } from "../../../actions";

export const metadata = { title: "AMC visit" };

export default async function VisitPage({ params, searchParams }: { params: Promise<{ id: string; visitId: string }>; searchParams: Promise<{ ok?: string; err?: string; edit?: string }> }) {
  const user = await requireUser("amc", "contracts");
  const { id, visitId } = await params;
  const sp = await searchParams;
  const cid = Number(id), vid = Number(visitId);
  if (!Number.isInteger(cid) || cid <= 0 || !Number.isInteger(vid) || vid <= 0) notFound();
  const db = await getDb();
  const [row] = await db
    .select({ v: amcVisits, c: amcContracts, customerName: customers.name, customerPhone: customers.phone, engineerName: users.name })
    .from(amcVisits)
    .innerJoin(amcContracts, eq(amcContracts.id, amcVisits.contractId))
    .innerJoin(customers, eq(customers.id, amcContracts.customerId))
    .leftJoin(users, eq(users.id, amcVisits.engineerId))
    .where(and(eq(amcVisits.id, vid), eq(amcVisits.contractId, cid)))
    .limit(1);
  if (!row) notFound();
  const { v, c } = row;
  const today = todayIST();
  const acc = amcAccess(user);
  const [siblings, engineerList, [followUp], [extCount], extChecks] = await Promise.all([
    db.select({ id: amcVisits.id }).from(amcVisits).where(eq(amcVisits.contractId, cid)).orderBy(asc(amcVisits.scheduledDate), asc(amcVisits.id)),
    db.select({ id: users.id, name: users.name }).from(users).where(and(eq(users.role, "engineer"), eq(users.active, true))).orderBy(asc(users.name)),
    db.select({ id: serviceCalls.id, number: serviceCalls.number, status: serviceCalls.status }).from(serviceCalls).where(eq(serviceCalls.amcVisitId, vid)).limit(1),
    db.select({ n: count() }).from(extinguisherAssets).where(and(eq(extinguisherAssets.contractId, cid), eq(extinguisherAssets.status, "active"))),
    db.select({ assetId: amcExtinguisherChecks.assetId, result: amcExtinguisherChecks.result }).from(amcExtinguisherChecks)
      .innerJoin(extinguisherAssets, eq(extinguisherAssets.id, amcExtinguisherChecks.assetId))
      .where(and(eq(amcExtinguisherChecks.visitId, vid), eq(extinguisherAssets.status, "active"))),
  ]);
  const extTotal = Number(extCount?.n ?? 0);
  const ext = checkCounts(extChecks);
  const n = siblings.findIndex((s) => s.id === v.id) + 1;
  const contractStatus = effectiveAmcStatus(c.status, c.endDate, today);
  const contractOpen = contractStatus !== "cancelled";
  // An engineer works only on their own or unassigned visits (the server refuses the rest), so don't offer the form.
  const assignedToOther = !acc.manage && v.engineerId != null && v.engineerId !== user.id;
  const canRecord = acc.write && contractOpen && v.status !== "cancelled" && !assignedToOther;
  const showForm = canRecord && (v.status !== "done" || sp.edit === "1");
  const late = v.status === "scheduled" && v.scheduledDate < today;
  const stats = checklistStats(v.checklist ?? []);
  const sections = checklistSectionsFor(c.systems ?? []);
  const base = `/amc/${c.id}/visits/${v.id}`;
  const canPlan = canRecord && (v.status === "scheduled" || v.status === "missed");

  // While the checklist form is open its own sticky save bar is the main action, so the header stays quiet
  // (two bars fixed to the bottom of a phone would overlap).
  const primary = !showForm && v.status === "done"
    ? <LinkButton href={`${base}/print`} data-help="amc-visit-print"><Printer className="icon-sm" aria-hidden /> Print report</LinkButton>
    : null;
  const secondary = !showForm && v.status === "done" && canRecord
    ? <LinkButton variant="secondary" href={`${base}?edit=1`} data-help="amc-visit-edit"><Pencil className="icon-sm" aria-hidden /> Edit report</LinkButton>
    : undefined;

  const site = (
    <div data-help="amc-visit-site"><SectionCard title="Site" icon={MapPin}>
      <KeyValueGrid columns={1} items={[
        { label: "Site address", value: c.siteAddress ? <span className="whitespace-pre-line">{c.siteAddress}</span> : null },
        { label: "Customer phone", value: row.customerPhone ? <a href={`tel:${row.customerPhone}`} className="inline-flex min-h-9 items-center text-brand-700 hover:underline dark:text-brand-300">{row.customerPhone}</a> : null },
        { label: "Systems", value: <SystemChips systems={c.systems} /> },
        { label: "Engineer", value: row.engineerName ?? "Unassigned" },
      ]} />
    </SectionCard></div>
  );

  const planning = canPlan && (
    <>
      <SectionCard title="Reschedule" icon={CalendarClock}>
        <form action={rescheduleVisit} className="space-y-3">
          <input type="hidden" name="contractId" value={c.id} />
          <input type="hidden" name="visitId" value={v.id} />
          <Field label="New date" required><Input data-help="amc-visit-new-date" type="date" name="date" required min={addDays(today, -1)} defaultValue={v.scheduledDate >= today ? v.scheduledDate : addDays(today, 1)} className="h-11" /></Field>
          <SubmitButton data-help="amc-visit-reschedule" variant="secondary" pendingText="Rescheduling…" className="w-full">Reschedule visit</SubmitButton>
        </form>
      </SectionCard>
      <SectionCard title="Engineer" icon={UserCog}>
        <form action={assignVisitEngineer} className="space-y-3">
          <input type="hidden" name="contractId" value={c.id} />
          <input type="hidden" name="visitId" value={v.id} />
          {acc.manage ? (
            <Field label="Engineer for this visit">
              <Select data-help="amc-visit-engineer" name="engineerId" defaultValue={v.engineerId ?? ""} className="h-11">
                <option value="">Unassigned</option>
                {engineerList.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </Select>
            </Field>
          ) : (
            <input type="hidden" name="engineerId" value={user.id} />
          )}
          {(acc.manage || v.engineerId == null) && <SubmitButton data-help="amc-visit-take" variant="secondary" className="w-full">{acc.manage ? "Save engineer" : "Take this visit"}</SubmitButton>}
          {!acc.manage && v.engineerId === user.id && <p className="text-sm text-ink-soft">This visit is assigned to you.</p>}
          {assignedToOther && <p className="text-sm text-ink-soft">This visit is assigned to {row.engineerName ?? "another engineer"}. Ask the office to move it to you.</p>}
        </form>
      </SectionCard>
      {v.status === "scheduled" && (
        <SectionCard title="Could not visit?" icon={XCircle} description="Mark the visit missed if the site could not be attended.">
          <form action={markVisitMissed} className="space-y-3">
            <input type="hidden" name="contractId" value={c.id} />
            <input type="hidden" name="visitId" value={v.id} />
            <Field label="Reason"><Textarea data-help="amc-visit-missed-reason" name="reason" rows={2} maxLength={500} placeholder="e.g. Site closed for shutdown" /></Field>
            <ConfirmButton data-help="amc-visit-missed" variant="secondary" className="w-full text-danger" confirmVariant="danger" stacked pendingText="Saving…"
              confirm="Mark this visit as missed?" confirmLabel="Yes, mark missed">
              Mark missed
            </ConfirmButton>
          </form>
        </SectionCard>
      )}
    </>
  );

  return (
    <DetailPage
      back={{ href: `/amc/${c.id}`, label: c.number }}
      eyebrow={`${c.number} · Visit ${n} of ${siblings.length}`}
      title={row.customerName}
      status={<><StatusPill status={v.status} />{late && <StatusPill status="overdue" />}</>}
      meta={
        <>
          <MetaChip label={v.status === "done" ? "Done" : "Planned"}>{fmtDate(v.status === "done" ? v.doneDate : v.scheduledDate)}</MetaChip>
          <MetaChip label="Engineer">{row.engineerName ?? "Unassigned"}</MetaChip>
          {v.status === "done" && stats.total > 0 && <MetaChip label="Checklist">{stats.ok} OK{stats.notOk ? `, ${stats.notOk} not OK` : ""}</MetaChip>}
          {followUp && <MetaChip label="Service call" href={`/service-calls/${followUp.id}`}>{followUp.number}</MetaChip>}
        </>
      }
      primaryAction={primary}
      secondaryActions={secondary}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          {late && <Callout tone="danger" title="This visit is overdue">It was planned for {fmtDate(v.scheduledDate)}. Record it now or reschedule it with the site.</Callout>}
          {assignedToOther && contractOpen && v.status !== "cancelled" && (
            <Callout tone="info" title={`Assigned to ${row.engineerName ?? "another engineer"}`}>Only the assigned engineer can record this visit. Ask the office to move it to you.</Callout>
          )}
          {!contractOpen && <Callout tone="warning" title="Contract cancelled">Visits on a cancelled contract cannot be recorded.</Callout>}
        </>
      }
      aside={<>{site}{planning}</>}
    >
      {(c.systems ?? []).includes("hydrant_sprinkler") && (
        <SectionCard title="Hydrant" description="The monthly check sheet with weekly ticks, for the site's team to fill in.">
          <LinkButton variant="secondary" href={`/amc/${c.id}/hydrant-sheet`} className="max-sm:w-full"><Printer className="icon-sm" aria-hidden /> Hydrant check sheet</LinkButton>
        </SectionCard>
      )}

      {extTotal > 0 && (
        <SectionCard title="Fire extinguishers" icon={FireExtinguisher} dataHelp="amc-visit-ext"
          description={`${ext.total} of ${extTotal} checked${ext.total ? `, ${ext.ok} OK` : ""}${ext.issues ? `, ${ext.issues} need${ext.issues === 1 ? "s" : ""} attention` : ""}`}>
          <div className="flex flex-wrap gap-2 max-sm:flex-col max-sm:[&>*]:w-full">
            {canRecord && <LinkButton href={`${base}/extinguishers`} data-help="amc-visit-ext-open"><ListChecks className="icon-sm" aria-hidden /> Extinguisher checks</LinkButton>}
            <LinkButton variant="secondary" href={`${base}/extinguishers/print`} data-help="amc-visit-ext-print"><Printer className="icon-sm" aria-hidden /> Monthly report</LinkButton>
            <LinkButton variant="secondary" href={`${base}/extinguishers/print?blank=1`}><Printer className="icon-sm" aria-hidden /> Blank sheet to tick</LinkButton>
          </div>
        </SectionCard>
      )}

      {showForm && (
        <VisitForm
          contractId={c.id} visitId={v.id} sections={sections} existing={v.checklist ?? []} today={today} doneDate={v.doneDate}
          engineers={engineerList} engineerId={v.engineerId ?? (user.role === "engineer" ? user.id : null)} canPickEngineer={acc.manage}
          findings={v.status === "done" ? v.findings : null} recommendations={v.recommendations} customerSignoff={v.customerSignoff}
          cancelHref={v.status === "done" ? base : `/amc/${c.id}`}
        />
      )}

      {!showForm && (
        <div data-help="amc-visit-checklist-result"><SectionCard title="Checklist" icon={ClipboardList} flush={stats.total > 0}
          description={stats.total > 0 ? `${stats.ok} OK${stats.notOk ? `, ${stats.notOk} not OK` : ""}` : undefined}
          empty={stats.total === 0 && (v.status === "done" ? "No checklist was recorded on this visit." : "The checklist is filled in when the visit is recorded.")}>
          <ul className="divide-y divide-line">
            {(v.checklist ?? []).map((r, i) => (
              <li key={i} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                <div className="min-w-0">
                  <div className="text-ink">{r.item}</div>
                  {r.remark && <div className="text-caption text-ink-soft">{r.remark}</div>}
                </div>
                <StatusPill semantic={r.ok ? "success" : "danger"} label={r.ok ? "OK" : "Not OK"} />
              </li>
            ))}
          </ul>
        </SectionCard></div>
      )}
      {v.status !== "scheduled" && !showForm && (
        <SectionCard title="Report"
          empty={!(v.findings || v.recommendations || v.customerSignoff) && "No findings or recommendations were written for this visit."}>
          <KeyValueGrid columns={1} items={[
            { label: "Findings", value: v.findings ? <span className="whitespace-pre-line font-normal">{v.findings}</span> : null },
            { label: "Recommendations", value: v.recommendations ? <span className="whitespace-pre-line font-normal">{v.recommendations}</span> : null },
            { label: "Customer sign-off", value: v.customerSignoff },
          ]} />
        </SectionCard>
      )}
    </DetailPage>
  );
}
