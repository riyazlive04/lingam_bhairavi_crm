import type { ReactNode } from "react";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  ArrowRightLeft, Building2, CalendarClock, CheckCircle2, ClipboardList, FileText, FolderKanban, Mail, MapPin, MessageCircle, Pencil,
  Phone, RotateCcw, StickyNote, UserPlus, Users, Wallet, XCircle,
} from "lucide-react";
import { getDb } from "@/db";
import { customers, leadActivities, leads, projects, quotations, salesOrders, siteSurveys, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canRead, canSeeBuyingCost, canWrite } from "@/lib/rbac";
import { canSeeLead } from "@/lib/record-scope"; // v5 follow-up and control
import { RecordHistory } from "@/components/record-history";
import { LostVerificationBadge, LostVerificationPanel } from "../_components/lost-verification";
import { addDays, daysBetween, fmtDate, fmtDateTime, money0, todayIST } from "@/lib/format";
import {
  followUpState, isOpenLead, LEAD_ACTIVITY_LABEL, LEAD_ACTIVITY_MODES, LEAD_INTEREST_LABEL, LEAD_OUTCOMES, LEAD_OUTCOME_LABEL, LEAD_STATUS_LABEL,
  LEAD_STATUS_SEMANTIC, leadOutstanding, leadSourceLabel, leadTypeLabel, openLeadsWithPhone, phoneKey, emailKey, syncLeadStatuses, type LeadInterest, type LeadStatus,
} from "@/lib/leads";
import { telLink, whatsappLink } from "@/lib/quotations";
import { Field, Flash, Input, LinkButton, Select, Textarea, cx } from "@/components/ui";
import { LostCategoryField } from "@/components/lost-category-field";
import { lostCategoryLabel } from "@/lib/lost-reasons";
import {
  Callout, DetailPage, KeyValueGrid, MenuLink, MetaChip, SectionCard, StatusPill, StatusTimeline, type TimelineItem,
} from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { VisitsPanel } from "../../site-visits/_components/visits-panel";
import {
  changeLeadStatus, createCustomerFromLead, linkLeadCustomer, logLeadActivity, markLeadLost, quoteFromLead, reopenLead,
} from "../actions";

export const metadata = { title: "Lead" };

const MODE_ICON: Record<string, typeof Phone> = {
  call: Phone, whatsapp: MessageCircle, visit: MapPin, email: Mail, meeting: Users, note: StickyNote, status: ArrowRightLeft,
};
const linkCls = "font-medium text-brand-700 hover:underline dark:text-brand-300";

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("leads");
  const { id } = await params;
  const sp = await searchParams;
  const leadId = Number(id);
  if (!Number.isInteger(leadId) || leadId <= 0) notFound();
  const db = await getDb();

  // Keep the status in step with the linked quotation (cheap: one lead).
  const [pre] = await db.select({ quotationId: leads.quotationId }).from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!pre) notFound();
  if (pre.quotationId) await syncLeadStatuses(db, { leadId });

  const creator = alias(users, "creator");
  const leadOf = alias(users, "lead_of");
  const [row] = await db
    .select({ l: leads, ownerName: users.name, creatorName: creator.name, leadOfName: leadOf.name })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.ownerId))
    .leftJoin(creator, eq(creator.id, leads.createdBy))
    .leftJoin(leadOf, eq(leadOf.id, leads.leadOfId))
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!row || !canSeeLead(user, row.l)) notFound(); // v5: sales sees only its own leads
  const l = row.l;
  const today = todayIST();
  const writable = canWrite(user, "leads");
  const open = isOpenLead(l.status);

  const surveyConds: SQL[] = [eq(siteSurveys.leadId, l.id)];
  if (l.siteSurveyId) surveyConds.push(eq(siteSurveys.id, l.siteSurveyId));
  const [activities, [customer], [quote], [project], [survey], orders, outstanding, dupes] = await Promise.all([
    db.select({ a: leadActivities, by: users.name }).from(leadActivities).leftJoin(users, eq(users.id, leadActivities.userId))
      .where(eq(leadActivities.leadId, l.id)).orderBy(desc(leadActivities.date), desc(leadActivities.id)),
    l.customerId ? db.select({ id: customers.id, name: customers.name, city: customers.city }).from(customers).where(eq(customers.id, l.customerId)) : Promise.resolve([]),
    l.quotationId
      ? db.select({ id: quotations.id, number: quotations.number, status: quotations.status, grandTotal: quotations.grandTotal, nextFollowUpDate: quotations.nextFollowUpDate })
        .from(quotations).where(eq(quotations.id, l.quotationId))
      : Promise.resolve([]),
    l.projectId ? db.select({ id: projects.id, code: projects.code, name: projects.name, status: projects.status }).from(projects).where(eq(projects.id, l.projectId)) : Promise.resolve([]),
    db.select({ id: siteSurveys.id, number: siteSurveys.number, status: siteSurveys.status }).from(siteSurveys).where(or(...surveyConds)).orderBy(desc(siteSurveys.id)).limit(1),
    l.quotationId ? db.select({ id: salesOrders.id, number: salesOrders.number, status: salesOrders.status }).from(salesOrders).where(eq(salesOrders.quotationId, l.quotationId)).orderBy(asc(salesOrders.id)) : Promise.resolve([]),
    leadOutstanding(db, l.quotationId, l.projectId),
    open ? openLeadsWithPhone(db, l.phone, l.id) : Promise.resolve([]),
  ]);

  // Existing customers with the same phone or email (offered for linking when the lead has no customer yet).
  const pk = phoneKey(l.phone), ek = emailKey(l.email);
  const matchConds: SQL[] = [];
  if (pk) matchConds.push(sql`right(regexp_replace(coalesce(${customers.phone}, ''), '[^0-9]', '', 'g'), 10) = ${pk}`);
  if (ek) matchConds.push(sql`lower(${customers.email}) = ${ek}`);
  const matches = !l.customerId && matchConds.length
    ? await db.select({ id: customers.id, name: customers.name, city: customers.city }).from(customers).where(and(eq(customers.active, true), or(...matchConds))).limit(3)
    : [];

  const canQuote = canWrite(user, "quotations");
  const canCustomer = canWrite(user, "customers");
  const fs = followUpState(l.status, l.nextFollowUpDate, today);
  const statusLabel = LEAD_STATUS_LABEL[l.status as LeadStatus] ?? l.status;
  const tel = telLink(l.phone);
  const wa = whatsappLink(l.phone, `Dear ${l.name}, thank you for your enquiry with Linga Bhairavi Enterprise${l.requirement ? ` about ${l.requirement.split(/\r?\n/)[0].slice(0, 80)}` : ""}. ${user.name} here. When is a good time to talk?`);

  // ------------------------------------------------------------------ actions
  const quoteForm = (variant: "primary" | "secondary", help: string) => (
    <form action={quoteFromLead}>
      <input type="hidden" name="id" value={l.id} />
      <SubmitButton data-help={help} variant={variant} pendingText="Opening…"><FileText className="icon-sm" aria-hidden /> Create quotation</SubmitButton>
    </form>
  );
  const primary = quote
    ? <LinkButton href={`/quotations/${quote.id}`} data-help="lead-open-quote"><FileText className="icon-sm" aria-hidden /> Open quotation</LinkButton>
    : writable && canQuote && open ? quoteForm("primary", "lead-create-quote") : null;
  const secondary = (
    <>
      {writable && open && <LinkButton variant="secondary" href="#log" data-help="lead-log-activity"><CalendarClock className="icon-sm" aria-hidden /> Log a call</LinkButton>}
      {tel && <LinkButton variant="secondary" href={tel} data-help="lead-call"><Phone className="icon-sm" aria-hidden /> Call</LinkButton>}
      {wa && <LinkButton variant="secondary" href={wa} target="_blank" rel="noopener noreferrer" data-help="lead-whatsapp"><MessageCircle className="icon-sm" aria-hidden /> WhatsApp</LinkButton>}
    </>
  );
  const more = writable && (
    <>
      <MenuLink href={`/leads/${l.id}/edit`} icon={Pencil}>Edit lead</MenuLink>
      {open && <MenuLink href="#status" icon={XCircle} danger>Mark lost</MenuLink>}
      {!open && (
        <form action={reopenLead}>
          <input type="hidden" name="id" value={l.id} />
          <SubmitButton data-help="lead-reopen" variant="ghost" className="w-full justify-start" pendingText="Reopening…"><RotateCcw className="icon-sm" aria-hidden /> Reopen lead</SubmitButton>
        </form>
      )}
    </>
  );

  // ------------------------------------------------------------------ journey
  type Step = { key: string; title: string; done: boolean; optional?: boolean; body: ReactNode; icon: typeof Phone };
  const order = orders[0];
  const steps: Step[] = [
    {
      key: "enquiry", title: l.leadType === "introduction" ? "Introduction" : "Enquiry", done: true, icon: ClipboardList,
      body: <>{leadSourceLabel(l.source)}{l.source === "branch" && l.branch ? ` (${l.branch})` : ""} on {fmtDate(l.createdAt)}</>,
    },
    {
      key: "customer", title: "Customer", done: !!customer, icon: Building2,
      body: customer ? (
        canRead(user, "customers") ? <Link href={`/customers/${customer.id}`} className={linkCls}>{customer.name}</Link> : <span>{customer.name}</span>
      ) : (
        <div className="space-y-2">
          <p className="text-ink-soft">Not a customer yet.</p>
          {writable && matches.map((m) => (
            <form key={m.id} action={linkLeadCustomer} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={l.id} />
              <input type="hidden" name="customerId" value={m.id} />
              <span className="text-ink">Same phone or email as <strong>{m.name}</strong>{m.city ? `, ${m.city}` : ""}.</span>
              <SubmitButton data-help="lead-link-customer" variant="secondary" size="sm" pendingText="Linking…">Link to this customer</SubmitButton>
            </form>
          ))}
          {writable && canCustomer && (
            <form action={createCustomerFromLead}>
              <input type="hidden" name="id" value={l.id} />
              <SubmitButton data-help="lead-create-customer" variant="secondary" size="sm" pendingText="Creating…"><UserPlus className="icon-sm" aria-hidden /> Create customer from lead</SubmitButton>
            </form>
          )}
        </div>
      ),
    },
    {
      key: "survey", title: "Site survey", done: !!survey, optional: true, icon: MapPin,
      body: survey ? (
        <span className="inline-flex flex-wrap items-center gap-2"><Link href={`/site-surveys/${survey.id}`} className={linkCls}>{survey.number}</Link><StatusPill status={survey.status} /></span>
      ) : (
        <div className="space-y-1.5">
          <p className="text-ink-soft">Optional. Visit the building and answer the fire-safety questions.</p>
          {open && canWrite(user, "surveys") && <LinkButton data-help="lead-site-survey" size="sm" variant="secondary" href={`/site-surveys/new?leadId=${l.id}`}><MapPin className="icon-sm" aria-hidden /> Start site survey</LinkButton>}
        </div>
      ),
    },
    {
      key: "quote", title: "Quotation", done: !!quote, icon: FileText,
      body: quote ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <Link href={`/quotations/${quote.id}`} className={linkCls}>{quote.number}</Link>
          <StatusPill status={quote.status} />
          <span className="tabular-nums text-ink">{money0(quote.grandTotal)}</span>
          {quote.nextFollowUpDate && <span className="text-caption text-ink-soft">Next follow-up {fmtDate(quote.nextFollowUpDate)}</span>}
        </span>
      ) : (
        <div className="space-y-1.5">
          <p className="text-ink-soft">{open ? "Price it when the requirement is clear. The customer is created for you if needed." : "No quotation was sent."}</p>
          {writable && canQuote && open && quoteForm("secondary", "lead-journey-quote")}
        </div>
      ),
    },
    {
      key: "project", title: "Project or order", done: !!project || !!order, icon: FolderKanban,
      body: project ? (
        <span className="inline-flex flex-wrap items-center gap-2"><Link href={`/projects/${project.id}`} className={linkCls}>{project.code}</Link><span className="text-ink">{project.name}</span><StatusPill status={project.status} /></span>
      ) : order ? (
        <span className="inline-flex flex-wrap items-center gap-2"><Link href={`/orders/${order.id}`} className={linkCls}>{order.number}</Link><StatusPill status={order.status} /></span>
      ) : <p className="text-ink-soft">{l.status === "won" ? "Won. The order or project appears here once the quotation is marked won." : "Created when the quotation is won."}</p>,
    },
    {
      key: "payment", title: "Payment", done: outstanding.invoices > 0 && outstanding.outstanding < 0.5, icon: Wallet,
      body: outstanding.invoices ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span className="tabular-nums text-ink">{money0(outstanding.invoiced)} invoiced</span>
          {outstanding.outstanding >= 0.5
            ? <StatusPill status="pending" label={`${money0(outstanding.outstanding)} outstanding`} />
            : <StatusPill status="paid" label="Fully paid" />}
          {canRead(user, "billing") && <Link href="/billing" className="text-caption text-brand-700 hover:underline dark:text-brand-300">Billing</Link>}
        </span>
      ) : <p className="text-ink-soft">No invoice yet.</p>,
    },
  ];
  const nextStep = steps.find((s) => !s.done && !s.optional)?.key;

  // ------------------------------------------------------------------ history
  const history: TimelineItem[] = [
    ...activities.map(({ a, by }) => ({
      id: a.id,
      title: a.mode === "status" ? (a.notes ?? "Status changed") : LEAD_ACTIVITY_LABEL[a.mode] ?? a.mode,
      at: fmtDate(a.date),
      by: [by, a.nextDate ? `next follow-up ${fmtDate(a.nextDate)}` : null].filter(Boolean).join(" · ") || undefined,
      body: a.mode === "status" ? undefined : a.notes ?? undefined,
      icon: MODE_ICON[a.mode] ?? StickyNote,
      semantic: (a.mode === "status" ? "progress" : "info") as "progress" | "info",
    })),
    { id: "created", title: "Lead captured", at: fmtDateTime(l.createdAt), by: row.creatorName ?? undefined, icon: ClipboardList, semantic: "neutral" },
  ];

  return (
    <DetailPage
      back={{ href: "/leads", label: "Leads" }}
      eyebrow={`Lead ${l.number}`}
      title={l.company ? `${l.name}, ${l.company}` : l.name}
      status={
        <>
          <StatusPill semantic={LEAD_STATUS_SEMANTIC[l.status as LeadStatus] ?? "neutral"} label={statusLabel} />
          {fs === "overdue" && <StatusPill status="overdue" label="Follow-up overdue" />}
          {fs === "today" && <StatusPill status="due" label="Follow up today" />}
        </>
      }
      meta={
        <>
          <MetaChip label="Lead of">{l.leadOfId === user.id ? "You" : row.leadOfName ?? "Not set"}</MetaChip>
          <MetaChip label="Type">{leadTypeLabel(l.leadType)}</MetaChip>
          <MetaChip label="Source">{leadSourceLabel(l.source)}{l.source === "branch" && l.branch ? ` · ${l.branch}` : ""}</MetaChip>
          <MetaChip label="Owner">{l.ownerId === user.id ? "You" : row.ownerName ?? "Nobody"}</MetaChip>
          {open && <MetaChip label="Next follow-up">{l.nextFollowUpDate ? fmtDate(l.nextFollowUpDate) : "Not set"}</MetaChip>}
          {Number(l.estValue) > 0 && <MetaChip label="Est. value">{money0(l.estValue)}</MetaChip>}
        </>
      }
      primaryAction={primary}
      secondaryActions={secondary}
      moreActions={more || undefined}
      notices={
        <>
          <Flash ok={sp.ok} err={sp.err} />
          {fs === "overdue" && l.nextFollowUpDate && (
            <Callout tone="warning" title={`Follow-up is ${daysBetween(l.nextFollowUpDate, today)} day${daysBetween(l.nextFollowUpDate, today) === 1 ? "" : "s"} late`}>
              Call {l.name}{l.phone ? ` on ${l.phone}` : ""}, then log the call with the next date.
            </Callout>
          )}
          {l.status === "lost" && <Callout tone="danger" title="Lost" action={<LostVerificationBadge status={l.lostVerificationStatus} />}><span className="font-medium">{lostCategoryLabel(l.lostCategory)}</span>{l.lostReason ? `: ${l.lostReason}` : ""}</Callout>}
          {l.status === "won" && <Callout tone="success" title="Won">{project ? `Now project ${project.code}.` : order ? `Order ${order.number} is open.` : "Well done."} Track delivery and payment below.</Callout>}
          {dupes.length > 0 && (
            <Callout tone="info" title="Another open lead has this phone number">
              {dupes.map((d, i) => <span key={d.id}>{i > 0 && ", "}<Link href={`/leads/${d.id}`} className="underline">{d.number} · {d.name}</Link></span>)}. Keep one and mark the other lost as a duplicate.
            </Callout>
          )}
        </>
      }
      aside={
        <>
          <div data-help="lead-details"><SectionCard title="Lead details" icon={ClipboardList}>
            <KeyValueGrid columns={1} items={[
              { label: "Name", value: l.name },
              { label: "Company", value: l.company },
              { label: "Phone", value: l.phone && (tel ? <a href={tel} className={linkCls}>{l.phone}</a> : l.phone) },
              { label: "Email", value: l.email && <a href={`mailto:${l.email}`} className={linkCls}>{l.email}</a> },
              { label: "City", value: l.city },
              { label: "Interested in", value: LEAD_INTEREST_LABEL[l.interest as LeadInterest] ?? l.interest },
              { label: "Requirement", value: l.requirement && <span className="whitespace-pre-line">{l.requirement}</span> },
              { label: "Estimated value", value: Number(l.estValue) > 0 ? money0(l.estValue) : null },
              { label: "Captured", value: `${fmtDateTime(l.createdAt)}${row.creatorName ? ` by ${row.creatorName}` : ""}` },
              ...(l.closedAt ? [{ label: "Closed", value: fmtDateTime(l.closedAt) }] : []),
            ]} />
          </SectionCard></div>
          <div data-help="lead-history"><SectionCard title="Activity" count={activities.length}>
            <StatusTimeline items={history} />
          </SectionCard></div>
          <RecordHistory db={db} entityType="lead" entityId={l.id} showCost={canSeeBuyingCost(user.role)} />
        </>
      }
    >
      <div data-help="lead-journey"><SectionCard title="Journey" icon={CheckCircle2} description="From enquiry to payment. Each step links to the record.">
        <ol className="space-y-4">
          {steps.map((s, i) => {
            const Icon = s.icon;
            const isNext = s.key === nextStep && open;
            return (
              <li key={s.key} className="relative flex gap-3">
                {i < steps.length - 1 && <span className="absolute left-[15px] top-9 h-[calc(100%-1rem)] w-px bg-line" aria-hidden />}
                <span className={cx("relative z-[1] grid h-8 w-8 shrink-0 place-items-center rounded-full ring-4 ring-surface",
                  s.done ? "bg-success-soft text-success" : isNext ? "bg-brand-600 text-white" : "bg-muted text-ink-soft")}>
                  {s.done ? <CheckCircle2 className="icon-sm" aria-hidden /> : <Icon className="icon-sm" aria-hidden />}
                </span>
                <div className="min-w-0 flex-1 pt-1 text-sm">
                  <p className="font-medium text-ink">{s.title}{s.optional && !s.done && <span className="ml-1.5 text-caption font-normal text-ink-faint">optional</span>}{isNext && <span className="ml-1.5 text-caption font-normal text-brand-700 dark:text-brand-300">next step</span>}</p>
                  <div className="mt-0.5">{s.body}</div>
                </div>
              </li>
            );
          })}
        </ol>
      </SectionCard></div>

      {(open || l.status === "won") && (
        <VisitsPanel db={db} user={user} today={today} scope={{ leadId: l.id }} back={`/leads/${l.id}`} allowAssign={open}
          defaults={{ leadId: l.id, customerId: l.customerId ?? undefined, siteName: l.company || l.name, contactName: l.name, phone: l.phone, address: l.city }} />
      )}

      {l.status === "lost" && <LostVerificationPanel db={db} entity="lead" id={l.id} role={user.role} back={`/leads/${l.id}`} />}

      {writable && open && (
        <SectionCard id="log" title="Log a call or visit" icon={CalendarClock} description="What happened, and when to call next. A new lead becomes contacted.">
          <form action={logLeadActivity} className="space-y-4">
            <input type="hidden" name="leadId" value={l.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="How" required>
                <Select data-help="lead-activity-mode" name="mode" defaultValue="call" required className="h-11 sm:h-9.5">
                  {LEAD_ACTIVITY_MODES.map((m) => <option key={m} value={m}>{LEAD_ACTIVITY_LABEL[m]}</option>)}
                </Select>
              </Field>
              <Field label="Date" required>
                <Input name="date" type="date" defaultValue={today} max={today} required className="h-11 sm:h-9.5" />
              </Field>
              <Field label="Outcome">
                <Select data-help="lead-activity-outcome" name="outcome" defaultValue="" className="h-11 sm:h-9.5">
                  <option value="">No outcome</option>
                  {LEAD_OUTCOMES.map((o) => <option key={o} value={o}>{LEAD_OUTCOME_LABEL[o]}</option>)}
                </Select>
              </Field>
              <Field label="Next follow-up" hint="Leave empty if no call is needed.">
                <Input data-help="lead-activity-next" name="nextDate" type="date" min={today} defaultValue={addDays(today, 2)} className="h-11 sm:h-9.5" />
              </Field>
              <Field label="Notes" className="sm:col-span-2">
                <Textarea data-help="lead-activity-notes" name="notes" rows={3} maxLength={2000} placeholder="e.g. Wants 5 ABC 6 kg. Asked for price with installation. Call after Monday." />
              </Field>
            </div>
            <div className="flex justify-end">
              <SubmitButton data-help="lead-activity-save" size="lg" pendingText="Saving…" className="w-full sm:w-auto">Save activity</SubmitButton>
            </div>
          </form>
        </SectionCard>
      )}

      {writable && open && (
        <SectionCard id="status" title="Status" icon={ArrowRightLeft} description="Move the lead along by hand. A linked quotation also moves it: sent, negotiation, won and lost.">
          <div className="space-y-4">
            <form action={changeLeadStatus} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <input type="hidden" name="id" value={l.id} />
              <Field label="Change status to" className="flex-1">
                <Select data-help="lead-status-select" name="status" defaultValue="" required className="h-11 sm:h-9.5">
                  <option value="" disabled>Choose a status</option>
                  {(["new", "contacted", "quoted", "negotiation", "won"] as const).filter((s) => s !== l.status).map((s) => <option key={s} value={s}>{LEAD_STATUS_LABEL[s]}</option>)}
                </Select>
              </Field>
              <SubmitButton data-help="lead-status-save" variant="secondary" className="max-sm:h-11" pendingText="Saving…">Change status</SubmitButton>
            </form>
            <details className="rounded-xl border border-line" data-help="lead-mark-lost">
              <summary className="flex min-h-11 cursor-pointer select-none items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-danger hover:bg-muted">
                <XCircle className="icon-sm" aria-hidden /> Mark lost
              </summary>
              <form action={markLeadLost} className="space-y-3 border-t border-line p-3">
                <input type="hidden" name="id" value={l.id} />
                <LostCategoryField id="lead-lost-category" help="lead-lost-category" />
                <Field label="Note" hint="Optional, but needed when the category is Other.">
                  <Textarea data-help="lead-lost-reason" name="reason" maxLength={1000} rows={2} placeholder="e.g. Chose a cheaper local vendor, no budget this year, duplicate enquiry" />
                </Field>
                <div className="flex justify-end">
                  <SubmitButton data-help="lead-lost-save" variant="danger" pendingText="Saving…" className="w-full sm:w-auto">Mark lead lost</SubmitButton>
                </div>
              </form>
            </details>
          </div>
        </SectionCard>
      )}
    </DetailPage>
  );
}
