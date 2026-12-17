/** Site survey: the NBC recommendation, the owner's approval and the draft quotation. Maintainer: Sirah Digital. */
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { CheckCheck, ClipboardList, Droplets, FilePlus2, FileText, Paperclip, Pencil, Printer, RefreshCw, RotateCcw, Send, ShieldQuestion, Sparkles } from "lucide-react";
import { getDb } from "@/db";
import { customers, leads, quotations, siteSurveys, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canRead, canWrite } from "@/lib/rbac";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { aiReviewConfigured, parseAiReview, reviewFactsHash, surveyExtras } from "@/lib/ai-review";
import { istDate } from "@/lib/quotations";
import {
  HOME_STATE, NBC_SYSTEMS, SURVEY_STATUS_LABEL, SURVEY_STATUS_SEMANTIC, defaultDecision, fullyDecided, groupLabel, parseRecommendation, parseSurveyStatus, recommend,
  sameRecommendation, subdivisionLabel, type NbcSystemKey, type RecSystem,
} from "@/lib/nbc";
import { Field, Flash, LinkButton, Select, Textarea, cx } from "@/components/ui";
import { Callout, ConfirmButton, DetailPage, KeyValueGrid, MenuLink, MetaChip, SectionCard, StatusPill } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { approveSurvey, createQuotationFromSurvey, generateAiReview, recalculateSurvey, removeSurveyFile, reopenSurvey, sendForApproval, uploadSurveyFile } from "../actions";
import { FigureList, SystemChecklist } from "../_components/rec-view";
import { getNbcSettings, loadRules } from "../_lib/data";
import { SURVEY_FILES_PER_SURVEY, listSurveyFiles } from "../_lib/files";
import { canPrintLayout } from "@/lib/layout-sheet";
import { FileUpload } from "@/components/file-upload";
import { AttachmentList } from "@/components/attachment-list";

export const metadata = { title: "Site survey" };

const m = (v: number | null | undefined, unit: string) => (v != null ? `${v.toLocaleString("en-IN")} ${unit}` : null);
const said = (systems: RecSystem[], k: NbcSystemKey) => (systems.find((x) => x.key === k)?.status === "not_required" ? "Not required" : "Required");

export default async function SurveyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("surveys", "surveys");
  const { id } = await params;
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid <= 0) notFound();
  const db = await getDb();
  const sp = await searchParams;
  const [s] = await db.select().from(siteSurveys).where(eq(siteSurveys.id, sid));
  if (!s) notFound();
  const userIds = [s.createdBy, s.approvedBy].filter((x): x is number => x != null);
  const [[cust], [lead], [quote], people, files] = await Promise.all([
    s.customerId ? db.select({ id: customers.id, name: customers.name, city: customers.city }).from(customers).where(eq(customers.id, s.customerId)) : Promise.resolve([]),
    s.leadId ? db.select({ id: leads.id, number: leads.number, name: leads.name, company: leads.company }).from(leads).where(eq(leads.id, s.leadId)) : Promise.resolve([]),
    s.quotationId ? db.select({ id: quotations.id, number: quotations.number, status: quotations.status }).from(quotations).where(eq(quotations.id, s.quotationId)) : Promise.resolve([]),
    userIds.length ? db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds)) : Promise.resolve([]),
    listSurveyFiles(db, sid),
  ]);
  const nameOf = (uid: number | null) => people.find((p) => p.id === uid)?.name ?? null;

  const status = parseSurveyStatus(s.status);
  const open = status === "draft" || status === "recommended";
  const writable = canWrite(user, "surveys");
  const isAdmin = user.role === "admin";
  const isEngineer = user.role === "engineer";
  const quoteWrite = canWrite(user, "quotations") || isEngineer; // v6: the engineer starts the BOQ
  const canRemoveFiles = writable && (open || isAdmin);
  const stored = parseRecommendation(s.result);
  const facts = {
    groupCode: s.groupCode, subdivision: s.subdivision, heightM: s.heightM, floorsAbove: s.floorsAbove, basements: s.basements,
    plotAreaSqm: s.plotAreaSqm, builtUpAreaSqm: s.builtUpAreaSqm, rooms: s.rooms, setbacks: s.setbacks, supply: s.supply, state: s.state ?? HOME_STATE,
  };
  // An open survey whose saved result differs from today's rule table gets a hint to recalculate.
  let stale = false;
  let rec = stored;
  if (open) {
    const [rules, cfg] = await Promise.all([loadRules(db, { activeOnly: true }), getNbcSettings(db)]);
    const now = recommend(facts, rules, { setbackCheckM: cfg.setbackCheckM });
    if (!rec) rec = now;
    else stale = !sameRecommendation(rec, now);
  }
  if (!rec) notFound();
  const final = rec.final;
  const review = rec.confidence === "review";
  const reviewChecks = rec.checks.filter((c) => c.level === "review");
  const infoChecks = rec.checks.filter((c) => c.level === "info");
  const undecided = !fullyDecided(rec);
  const layer = rec.state;
  const defaults = defaultDecision(rec);
  const a = s.answers ?? {};
  const sb = s.setbacks ?? {};
  const sbText = (["front", "rear", "left", "right"] as const).filter((k) => sb[k] != null).map((k) => `${k} ${sb[k]} m`).join(", ");
  const aiReady = aiReviewConfigured();
  const ai = parseAiReview(s.aiReview);
  const aiStale = !!ai && ai.factsHash !== reviewFactsHash(facts, rec, surveyExtras(s));

  const primary = status === "draft" && writable && !isAdmin ? (
    <form action={sendForApproval}>
      <input type="hidden" name="id" value={s.id} />
      <SubmitButton pendingText="Sending…" data-help="survey-send-approval"><Send className="icon-sm" aria-hidden /> Send for owner approval</SubmitButton>
    </form>
  ) : status === "approved" && writable && quoteWrite ? (
    <form action={createQuotationFromSurvey}>
      <input type="hidden" name="id" value={s.id} />
      <SubmitButton pendingText="Creating…" data-help="survey-create-quote"><FilePlus2 className="icon-sm" aria-hidden /> {isEngineer ? "Create BOQ" : "Create draft quotation"}</SubmitButton>
    </form>
  ) : status === "quoted" && quote && canRead(user, "quotations") ? (
    <LinkButton href={`/quotations/${quote.id}`} data-help="survey-open-quote"><FileText className="icon-sm" aria-hidden /> Open quotation {quote.number}</LinkButton>
  ) : status === "quoted" && quote && isEngineer ? (
    <LinkButton href={`/tech-boq/${quote.id}`} data-help="survey-open-quote"><FileText className="icon-sm" aria-hidden /> Open BOQ {quote.number}</LinkButton>
  ) : undefined;
  const secondary = (
    <>
      {open && writable && <LinkButton href={`/site-surveys/${s.id}/edit`} variant="secondary" data-help="survey-edit"><Pencil className="icon-sm" aria-hidden /> Edit answers</LinkButton>}
      {(status === "approved" || status === "quoted") && <LinkButton href={`/site-surveys/${s.id}/print`} variant="secondary" data-help="survey-print"><Printer className="icon-sm" aria-hidden /> Print for client</LinkButton>}
      <LinkButton href={`/site-surveys/${s.id}/form3`} variant="secondary" data-help="survey-form3"><FileText className="icon-sm" aria-hidden /> Fire licence (Form 3)</LinkButton>
    </>
  );
  const hasMore = writable && (open || (status === "approved" && isAdmin));
  const more = hasMore && (
    <>
      {open && (
        <form action={recalculateSurvey}>
          <input type="hidden" name="id" value={s.id} />
          <SubmitButton variant="ghost" pendingText="Checking…"><RefreshCw className="icon-sm" aria-hidden /> Check again with current rules</SubmitButton>
        </form>
      )}
      {status === "approved" && isAdmin && (
        <form action={reopenSurvey}>
          <input type="hidden" name="id" value={s.id} />
          <ConfirmButton variant="ghost" stacked confirm="Reopen this survey? Your approval is removed and it can be edited again." confirmLabel="Yes, reopen" pendingText="Reopening…">
            <RotateCcw className="icon-sm" aria-hidden /> Reopen
          </ConfirmButton>
        </form>
      )}
      <MenuLink href="/site-surveys/rules" icon={ClipboardList}>NBC rule table</MenuLink>
    </>
  );

  return (
    <DetailPage
      back={{ href: "/site-surveys", label: "Site surveys" }}
      eyebrow="Site survey"
      title={s.number}
      status={<StatusPill semantic={SURVEY_STATUS_SEMANTIC[status]} label={SURVEY_STATUS_LABEL[status]} />}
      meta={
        <>
          <MetaChip label="Customer">{cust?.name ?? (lead ? lead.company || lead.name : "Not chosen")}</MetaChip>
          <MetaChip label="Project">{s.projectName}</MetaChip>
          <MetaChip label="Occupancy">{s.subdivision ?? groupLabel(s.groupCode)}</MetaChip>
          {s.heightM != null && <MetaChip label="Height">{s.heightM} m</MetaChip>}
        </>
      }
      primaryAction={primary}
      secondaryActions={secondary}
      moreActions={more || undefined}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          {stale && (
            <Callout tone="info" title="The rule table changed after this survey was saved"
              action={writable && (
                <form action={recalculateSurvey}><input type="hidden" name="id" value={s.id} /><SubmitButton size="sm" variant="secondary" pendingText="Checking…">Check again</SubmitButton></form>
              )}>
              Check again to apply the current rules.
            </Callout>
          )}
          {status === "recommended" && !isAdmin && <Callout tone="warning" title="Waiting for the owner">The owner will confirm the systems or change them. You can still edit the answers.</Callout>}
          {status === "approved" && !quoteWrite && <Callout tone="success" title="Approved by the owner">Ask the sales team to create the quotation from this survey.</Callout>}
        </>
      }
      aside={
        <>
          <SectionCard title="Survey answers" icon={ClipboardList} dataHelp="survey-answers">
            <KeyValueGrid columns={1} items={[
              { label: "Occupancy", value: <>{groupLabel(s.groupCode)}<br />{subdivisionLabel(s.subdivision)}</> },
              { label: "Building height", value: m(s.heightM, "m") },
              { label: "Floors above ground", value: s.floorsAbove },
              { label: "Basements", value: s.basements },
              { label: "Rooms for lodging", value: s.rooms },
              { label: "Plot area", value: m(s.plotAreaSqm, "m²") },
              { label: "Built-up area", value: s.builtUpAreaSqm != null ? <>{m(s.builtUpAreaSqm, "m²")}{typeof a.areaAsTold === "string" && a.areaAsTold ? <span className="text-ink-soft"> (told as {a.areaAsTold})</span> : null}</> : null },
              { label: "Setbacks", value: sbText || null },
              { label: "Approach road", value: a.approachRoadM != null && a.approachRoadM !== "" ? `${a.approachRoadM} m` : null },
              { label: "Power supply", value: s.supply },
              { label: "Site address", value: s.siteAddress },
              // v6 (REQ-095): pinned location / map link
              { label: "Location", value: s.mapLink ? <a href={s.mapLink} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline dark:text-brand-300">{s.geoLat != null && s.geoLng != null ? `${s.geoLat}, ${s.geoLng}` : "Open map"}</a> : null },
              { label: "State", value: s.state ?? HOME_STATE },
              { label: "Notes", value: typeof a.notes === "string" ? <span className="whitespace-pre-line">{a.notes}</span> : null },
            ]} />
          </SectionCard>
          <SectionCard title="Record">
            <KeyValueGrid columns={1} items={[
              { label: "Surveyed by", value: nameOf(s.createdBy) ? `${nameOf(s.createdBy)}, ${fmtDate(istDate(s.createdAt))}` : fmtDate(istDate(s.createdAt)) },
              { label: "Lead", value: lead ? (canRead(user, "leads") ? <Link className="text-brand-700 hover:underline dark:text-brand-300" href={`/leads/${lead.id}`}>{lead.number}</Link> : lead.number) : null },
              { label: "Approved by", value: s.approvedBy ? `${nameOf(s.approvedBy) ?? "Owner"}${s.approvedAt ? `, ${fmtDate(istDate(s.approvedAt))}` : ""}` : null },
              { label: "Owner's note", value: s.reviewNote ? <span className="whitespace-pre-line">{s.reviewNote}</span> : null },
              { label: "Quotation", value: quote ? (canRead(user, "quotations") ? <Link className="text-brand-700 hover:underline dark:text-brand-300" href={`/quotations/${quote.id}`}>{quote.number}</Link> : quote.number) : null },
            ]} />
          </SectionCard>
        </>
      }
    >
      <div data-help="survey-result">
        <SectionCard
          title={final ? "Fire protection systems (approved)" : layer ? "Fire protection systems required by NBC" : "Fire protection systems required"}
          description={rec.rule ? `${rec.rule.occupancy}, ${rec.rule.condition.toLowerCase()}` : "No row of the NBC table applies. The owner decides each system."}
          actions={<span data-help="survey-confidence">{review ? <StatusPill semantic="warning" label="Owner review" /> : <StatusPill semantic="success" label="Clear" />}</span>}
        >
          <SystemChecklist systems={rec.systems} final={final?.systems} changed={final?.changed} differs={final ? [] : layer?.differs} />
          <p className="mt-3 text-caption text-ink-soft" data-help="survey-source">
            Source: {rec.rule?.sourceRef ?? "none"}{rec.rule ? ` · ${rec.rule.bands}` : ""}{rec.occupancyNotes.length ? ` · Occupancy heading refers to NBC Note ${rec.occupancyNotes.join(", ")}` : ""}
          </p>
        </SectionCard>
      </div>

      <SectionCard title="Water storage and pumps" icon={Droplets}>
        <FigureList figures={rec.figures} />
      </SectionCard>

      {layer && (
        <SectionCard title={`${layer.label} (${layer.name})`} icon={ClipboardList} dataHelp="survey-state-rules"
          description={layer.rec.rule ? `${layer.rec.rule.occupancy}, ${layer.rec.rule.condition.toLowerCase()}` : `No row of the ${layer.label} table applies. The owner decides.`}>
          <SystemChecklist systems={layer.rec.systems} source={layer.label} differs={layer.differs} />
          <div className="mt-4"><FigureList figures={layer.rec.figures} source={layer.label} /></div>
          <p className="mt-3 text-caption text-ink-soft">
            Source: {layer.rec.rule?.sourceRef ?? "none"}{layer.rec.rule ? ` · ${layer.rec.rule.bands}` : ""}. Shown next to NBC, not merged: where they differ, the owner picks.
          </p>
        </SectionCard>
      )}

      <SectionCard title="Checks for the owner" icon={ShieldQuestion} dataHelp="survey-checks"
        empty={rec.checks.length === 0 && "Nothing to check. The NBC table gives a clear answer for this building."}>
        {reviewChecks.length > 0 && (
          <ul className="space-y-2">
            {reviewChecks.map((c) => <li key={c.text} className="flex gap-2 text-sm text-ink"><span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-warning" />{c.text}</li>)}
          </ul>
        )}
        {infoChecks.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {infoChecks.map((c) => <li key={c.text} className="flex gap-2 text-sm text-ink-soft"><span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ink-faint" />{c.text}</li>)}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="AI second opinion" icon={Sparkles} dataHelp="survey-ai-review"
        description="Advisory only. The systems above come from the NBC and state rule tables, not from this opinion."
        actions={writable && aiReady && (
          <form action={generateAiReview}>
            <input type="hidden" name="id" value={s.id} />
            <SubmitButton size="sm" variant="secondary" pendingText="Asking…" data-help="survey-ai-generate">
              <Sparkles className="icon-sm" aria-hidden /> {ai ? "Ask again" : "Get AI opinion"}
            </SubmitButton>
          </form>
        )}>
        {ai ? (
          <>
            {aiStale && <Callout tone="info" title="Out of date">The survey answers or the rule result changed after this opinion was written. Ask again to refresh it.</Callout>}
            <p className={cx("text-sm text-ink", aiStale && "mt-3")}>{ai.summary}</p>
            {ai.pointsToCheck.length > 0 && (
              <ul className="mt-3 space-y-2">
                {ai.pointsToCheck.map((p) => <li key={p} className="flex gap-2 text-sm text-ink"><span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />{p}</li>)}
              </ul>
            )}
            <p className="mt-3 text-caption text-ink-faint">Written {ai.generatedAt ? fmtDateTime(new Date(ai.generatedAt)) : ""}. Check anything it says at the site before relying on it.</p>
          </>
        ) : (
          <p className="text-sm text-ink-soft">
            {aiReady ? "No AI opinion yet. It reads the survey answers and the rule result, then points out answers worth re-checking and site risks the table does not cover."
              : "AI opinion is not set up. The administrator can turn it on under Settings, System."}
          </p>
        )}
      </SectionCard>

      <SectionCard title="Drawings and photos" icon={Paperclip} count={files.length} dataHelp="survey-files"
        description="Building drawings and site photos for the owner's review. PDF, JPEG, PNG or WebP, up to 4 MB each.">
        {writable && (files.length < SURVEY_FILES_PER_SURVEY
          ? <div className="mb-4"><FileUpload id={s.id} action={uploadSurveyFile} label="Add drawings, photos or CAD files" dataHelp="survey-file-add" cad /></div>
          : <p className="mb-4 text-caption text-ink-soft">This survey holds the most files allowed ({SURVEY_FILES_PER_SURVEY}). Remove one to add another.</p>)}
        <AttachmentList files={files} baseHref={`/site-surveys/${s.id}/files`} ownerId={s.id} remove={canRemoveFiles ? removeSurveyFile : undefined} empty="No drawings or photos yet."
          actions={(f) => canPrintLayout(f.mime) && (
            <LinkButton href={`/site-surveys/${s.id}/files/${f.id}/layout`} variant="secondary" size="sm" data-help="survey-file-layout" aria-label={`Print layout of ${f.name}`}>
              <Printer className="icon-sm" aria-hidden /> Print layout
            </LinkButton>
          )} />
        {files.some((f) => f.mime === "application/pdf") && (
          <p className="mt-3 text-caption text-ink-soft">A PDF cannot be printed on a layout sheet. To print the layout on a drawing sheet, add it as a photo or a PNG or JPEG export.</p>
        )}
      </SectionCard>

      {open && isAdmin && (
        <SectionCard title="Owner decision" icon={CheckCheck} dataHelp="survey-owner-decision"
          description="Approve the list as it is, or change any system and add a note.">
          <form action={approveSurvey} className="space-y-4">
            <input type="hidden" name="surveyId" value={s.id} />
            <details className="group rounded-xl border border-line" open={undecided} data-help="survey-change">
              <summary className="cursor-pointer select-none rounded-xl px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-muted dark:text-brand-300">
                Change systems {undecided && <span className="text-warning">(some are not decided)</span>}
              </summary>
              <div className="grid gap-3 border-t border-line p-4 sm:grid-cols-2">
                {NBC_SYSTEMS.map((x) => (
                  <Field key={x.key} label={x.label}
                    hint={layer?.differs.includes(x.key) ? `NBC: ${said(rec.systems, x.key)} · ${layer.label}: ${said(layer.rec.systems, x.key)}` : undefined}>
                    <Select name={`sys_${x.key}`} defaultValue={defaults[x.key] ?? ""}>
                      {!defaults[x.key] && <option value="">Decide</option>}
                      <option value="R">Required</option>
                      <option value="NR">Not required</option>
                    </Select>
                  </Field>
                ))}
              </div>
            </details>
            <Field label="Note" hint="Needed when you change a system. The sales team sees it.">
              <Textarea name="note" rows={2} maxLength={2000} className="min-h-16" data-help="survey-approve-note" />
            </Field>
            <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">
              {!undecided && <SubmitButton name="mode" value="as_is" pendingText="Approving…" data-help="survey-approve">Approve as recommended</SubmitButton>}
              <SubmitButton name="mode" value="change" variant={undecided ? "primary" : "secondary"} pendingText="Approving…" data-help="survey-change-approve">Change and approve</SubmitButton>
            </div>
          </form>
        </SectionCard>
      )}
    </DetailPage>
  );
}
