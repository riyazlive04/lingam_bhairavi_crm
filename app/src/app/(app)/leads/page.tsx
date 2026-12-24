import Link from "@/components/link";
import { asc, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { CalendarClock, Inbox, Plus, Target, TrendingUp } from "lucide-react";
import { getDb } from "@/db";
import { customers, leads, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canRead, canVerifyLost, canWrite } from "@/lib/rbac";
import { leadScope } from "@/lib/record-scope"; // v5 follow-up and control
import { lostVerificationCounts } from "@/lib/control-metrics";
import { addDays, daysBetween, fmtDate, moneyShort, money0, pct, todayIST } from "@/lib/format";
import {
  conversionRate, followUpState, isFollowUpDue, LEAD_INTEREST_LABEL, LEAD_SOURCES, LEAD_SOURCE_LABEL, LEAD_STATUSES, LEAD_STATUS_LABEL,
  LEAD_STATUS_SEMANTIC, LEAD_TYPES, LEAD_TYPE_LABEL, leadSourceLabel, leadTypeLabel, pipelineSummary, statsBySource, type LeadInterest, type LeadStatus,
} from "@/lib/leads";
import { qs as toQs } from "@/lib/url";
import { Badge, Flash, LinkButton, Select, cx } from "@/components/ui";
import {
  FilterPills, ListEmpty, ListFilters, ListPage, Metric, MetricStrip, Pagination, ResponsiveTable, SectionCard, StatusPill, Tabs,
  activeTab, type Column, type FilterPillItem,
} from "@/components/patterns";
import { leadOfOptions, leadOwners } from "./_lib/data";

export const metadata = { title: "Leads" };

type SP = { tab?: string; status?: string; source?: string; type?: string; leadOf?: string; owner?: string; due?: string; q?: string; page?: string; ok?: string; err?: string };
const DUE_FILTERS: Record<string, string> = { due: "Due today or overdue", overdue: "Overdue", week: "Next 7 days", none: "No follow-up date" };
const PAGE_SIZE = 50;
const PIPELINE_CARDS = 25;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("leads");
  const sp = await searchParams;
  const db = await getDb();
  const writable = canWrite(user, "leads");
  const today = todayIST();
  const view = activeTab(sp.tab, ["list", "pipeline"] as const);

  const leadOfUser = alias(users, "lead_of");
  const [all, owners, staff] = await Promise.all([
    db.select({
      id: leads.id, number: leads.number, name: leads.name, company: leads.company, phone: leads.phone, city: leads.city,
      source: leads.source, leadType: leads.leadType, branch: leads.branch, interest: leads.interest, requirement: leads.requirement, estValue: leads.estValue,
      status: leads.status, ownerId: leads.ownerId, nextFollowUpDate: leads.nextFollowUpDate, createdAt: leads.createdAt, closedAt: leads.closedAt,
      ownerName: users.name, customerName: customers.name, leadOfId: leads.leadOfId, leadOfName: leadOfUser.name,
    })
      .from(leads)
      .leftJoin(users, eq(users.id, leads.ownerId))
      .leftJoin(customers, eq(customers.id, leads.customerId))
      .leftJoin(leadOfUser, eq(leadOfUser.id, leads.leadOfId))
      .where(leadScope(user)) // v5: sales sees only its own leads
      .orderBy(asc(leads.nextFollowUpDate), desc(leads.id))
      .limit(5000),
    leadOwners(db),
    leadOfOptions(db),
  ]);
  const lostToVerify = canVerifyLost(user.role) ? (await lostVerificationCounts(db, today)).pending : null; // v5
  type Row = (typeof all)[number];
  const istDay = (d: Date | null) => (d ? new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) : null);

  // ------------------------------------------------------------ metrics (whole book, not the filters)
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const weekStart = addDays(today, -dow);
  const since90 = addDays(today, -90);
  const newThisWeek = all.filter((l) => (istDay(l.createdAt) ?? "") >= weekStart).length;
  const dueToday = all.filter((l) => followUpState(l.status, l.nextFollowUpDate, today) === "today").length;
  const overdueN = all.filter((l) => followUpState(l.status, l.nextFollowUpDate, today) === "overdue").length;
  const closed90 = all.filter((l) => (l.status === "won" || l.status === "lost") && (istDay(l.closedAt) ?? "") >= since90);
  const won90 = closed90.filter((l) => l.status === "won").length;
  const conv90 = conversionRate(won90, closed90.length - won90);
  const bySource = statsBySource(all.filter((l) => (istDay(l.createdAt) ?? "") >= since90 || closed90.includes(l)));
  const bestSource = [...bySource].filter((s) => s.won > 0).sort((a, b) => b.won - a.won || (b.conversion ?? 0) - (a.conversion ?? 0))[0];

  // ------------------------------------------------------------ filters
  const ownerId = sp.owner === "me" ? user.id : Number(sp.owner) || 0;
  const source = (LEAD_SOURCES as readonly string[]).includes(sp.source ?? "") ? sp.source! : "";
  const leadType = sp.type === "none" || (LEAD_TYPES as readonly string[]).includes(sp.type ?? "") ? sp.type! : "";
  const leadOfId = sp.leadOf === "me" ? user.id : sp.leadOf === "none" ? -1 : Number(sp.leadOf) || 0;
  const due = sp.due && sp.due in DUE_FILTERS ? sp.due : "";
  const q = sp.q?.trim().toLowerCase() ?? "";
  const status = (LEAD_STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as LeadStatus) : null;
  const matchDue = (l: Row) => {
    const s = followUpState(l.status, l.nextFollowUpDate, today);
    if (due === "due") return isFollowUpDue(l.status, l.nextFollowUpDate, today);
    if (due === "overdue") return s === "overdue";
    if (due === "week") return s === "today" || s === "soon";
    if (due === "none") return s === "none";
    return true;
  };
  const base = all.filter((l) =>
    (!ownerId || l.ownerId === ownerId) && (!source || l.source === source) && (!leadType || (leadType === "none" ? !l.leadType : l.leadType === leadType)) && (!leadOfId || (leadOfId === -1 ? !l.leadOfId : l.leadOfId === leadOfId)) && matchDue(l) &&
    (!q || [l.number, l.name, l.company, l.phone, l.city, l.requirement, l.customerName].some((v) => v?.toLowerCase().includes(q))));
  const filtered = status ? base.filter((l) => l.status === status) : base;
  // open leads first, then by next follow-up (empty last), newest first
  const sorted = [...filtered].sort((a, b) => {
    const ao = a.status === "won" || a.status === "lost" ? 1 : 0, bo = b.status === "won" || b.status === "lost" ? 1 : 0;
    if (ao !== bo) return ao - bo;
    const ad = a.nextFollowUpDate ?? "9999", bd = b.nextFollowUpDate ?? "9999";
    return ad.localeCompare(bd) || b.id - a.id;
  });
  const page = Math.max(1, Number(sp.page) || 1);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const rows = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const params = { tab: view === "list" ? undefined : view, status: status ?? undefined, source: source || undefined, type: leadType || undefined, leadOf: sp.leadOf || undefined, owner: sp.owner || undefined, due: due || undefined, q: sp.q || undefined };
  const href = (over: Record<string, string | number | undefined>) => `/leads${toQs(params, over)}`;
  const activeFilters = [source, leadType, sp.leadOf, sp.owner, due, q].filter(Boolean).length;
  const pills: FilterPillItem[] = [
    { label: "All", href: href({ status: undefined, page: undefined }), active: !status, count: base.length },
    ...LEAD_STATUSES.map((s) => ({
      label: LEAD_STATUS_LABEL[s], href: href({ status: s, page: undefined }), active: status === s,
      count: base.filter((l) => l.status === s).length, attention: s === "new" && base.some((l) => l.status === "new"),
    })),
  ];

  // ------------------------------------------------------------ list columns
  const firstId = rows[0]?.id;
  const followCell = (l: Row) => {
    const s = followUpState(l.status, l.nextFollowUpDate, today);
    if (s === "closed") return <span className="text-ink-faint">Closed</span>;
    if (s === "none") return <span className="text-ink-faint">Not set</span>;
    if (s === "overdue") return <StatusPill status="overdue" label={`${daysBetween(l.nextFollowUpDate!, today)}d late · ${fmtDate(l.nextFollowUpDate)}`} />;
    if (s === "today") return <StatusPill status="due" label="Today" />;
    return <span>{fmtDate(l.nextFollowUpDate)}</span>;
  };
  const statusPill = (s: string) => <StatusPill semantic={LEAD_STATUS_SEMANTIC[s as LeadStatus] ?? "neutral"} label={LEAD_STATUS_LABEL[s as LeadStatus] ?? s} />;
  const columns: Column<Row>[] = [
    {
      key: "lead", header: "Lead", card: "title",
      cell: (l) => (
        <div className="min-w-0">
          <Link href={`/leads/${l.id}`} data-help={l.id === firstId ? "leads-first-row" : undefined} className="rt-stretch font-semibold text-brand-700 hover:underline dark:text-brand-300">{l.name}</Link>
          <p className="truncate text-caption text-ink-soft">{l.number}{l.company ? ` · ${l.company}` : ""}{l.city ? ` · ${l.city}` : ""}</p>
        </div>
      ),
    },
    { key: "status", header: "Status", card: "badge", cell: (l) => statusPill(l.status) },
    { key: "leadOf", header: "Lead of", label: "Lead of", card: "field", cell: (l) => l.leadOfId === user.id ? "You" : l.leadOfName ?? <span className="text-ink-faint">Not set</span> },
    { key: "type", header: "Type", label: "Type", card: "field", cell: (l) => l.leadType ? <Badge tone={l.leadType === "enquiry" ? "blue" : "amber"}>{leadTypeLabel(l.leadType)}</Badge> : <span className="text-ink-faint">Not set</span> },
    { key: "source", header: "Source", label: "Source", card: "field", cell: (l) => <>{leadSourceLabel(l.source)}{l.source === "branch" && l.branch ? ` · ${l.branch}` : ""}</> },
    { key: "interest", header: "Interest", label: "Interest", card: "field", priority: 3, cell: (l) => LEAD_INTEREST_LABEL[l.interest as LeadInterest] ?? l.interest },
    { key: "owner", header: "Owner", label: "Owner", card: "field", priority: 3, cell: (l) => l.ownerId === user.id ? "You" : l.ownerName ?? <span className="text-ink-faint">Nobody</span> },
    { key: "next", header: "Next follow-up", label: "Follow-up", card: "field", nowrap: true, cell: followCell },
    { key: "value", header: "Est. value", align: "right", card: "amount", cell: (l) => (Number(l.estValue) > 0 ? money0(l.estValue) : <span className="text-ink-faint">-</span>) },
  ];

  // ------------------------------------------------------------ pipeline
  const pipeRows = filtered.filter((l) => (l.status !== "won" && l.status !== "lost") || (istDay(l.closedAt) ?? today) >= since90);
  const stages = pipelineSummary(pipeRows);
  const sourceCols: Column<(typeof bySource)[number]>[] = [
    { key: "source", header: "Source", card: "title", cell: (s) => <span className="font-medium text-ink">{LEAD_SOURCE_LABEL[s.source]}</span> },
    { key: "leads", header: "Leads", label: "Leads", align: "right", card: "field", cell: (s) => s.leads },
    { key: "won", header: "Won", label: "Won", align: "right", card: "field", cell: (s) => s.won },
    { key: "lost", header: "Lost", label: "Lost", align: "right", card: "field", cell: (s) => s.lost },
    { key: "open", header: "Open value", label: "Open value", align: "right", card: "field", cell: (s) => (s.value ? moneyShort(s.value) : "-") },
    { key: "conv", header: "Conversion", align: "right", card: "badge", cell: (s) => (s.conversion == null ? <span className="text-ink-faint">No closes</span> : pct(s.conversion, 0)) },
  ];

  return (
    <ListPage
      title="Leads"
      subtitle="Every enquiry from first call to closed project: walk-ins, calls, Google, branch messages and cold calls."
      primaryAction={writable && <LinkButton href="/leads/new" data-help="leads-new"><Plus className="icon-sm" aria-hidden /> New lead</LinkButton>}
      secondaryActions={<>
        {lostToVerify != null && <LinkButton variant="secondary" href="/leads/lost-review">Lost to verify{lostToVerify > 0 && <Badge tone="amber">{lostToVerify}</Badge>}</LinkButton>}
        {canRead(user, "followups") && <LinkButton variant="secondary" href="/follow-ups">Quotation follow-ups</LinkButton>}
      </>}
      tabs={<Tabs label="Lead views" basePath="/leads" params={{ ...params, tab: undefined }} active={view} items={[
        { id: "list", label: "List", count: filtered.length },
        { id: "pipeline", label: "Pipeline" },
      ]} />}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      stats={
        <div data-help="leads-metrics"><MetricStrip>
          <Metric label="New this week" value={newThisWeek} icon={Inbox} hint="Since Monday" href={href({ status: "new", page: undefined })} />
          <Metric dataHelp="leads-metric-due" label="Follow-ups due today" value={dueToday} icon={CalendarClock} tone={overdueN ? "bad" : dueToday ? "warn" : "good"}
            hint={overdueN ? `${overdueN} overdue` : "Nothing overdue"} href={`/leads${toQs({ due: "due" })}`} />
          <Metric href={href({ status: "won", page: undefined })} label="Conversion (90 days)" value={conv90 == null ? "-" : pct(conv90, 0)} icon={Target}
            hint={closed90.length ? `${won90} won of ${closed90.length} closed` : "No leads closed yet"} />
          <Metric label="Best source (90 days)" value={bestSource ? LEAD_SOURCE_LABEL[bestSource.source] : "-"} icon={TrendingUp}
            hint={bestSource ? `${bestSource.won} won${bestSource.conversion != null ? ` · ${pct(bestSource.conversion, 0)} conversion` : ""}` : "No wins yet"}
            href={`/leads${toQs({ tab: "pipeline" })}#by-source`} />
        </MetricStrip></div>
      }
      filters={
        <>
          <div data-help="leads-status-filters"><FilterPills label="Filter by status" items={pills} /></div>
          <div data-help="leads-filters"><ListFilters q={sp.q} placeholder="Name, company, phone, city" clearHref={href({ source: undefined, type: undefined, leadOf: undefined, owner: undefined, due: undefined, q: undefined, page: undefined })}
            activeCount={activeFilters} hidden={{ tab: params.tab, status: params.status }}>
            <Select name="source" defaultValue={source} aria-label="Source">
              <option value="">All sources</option>
              {LEAD_SOURCES.map((s) => <option key={s} value={s}>{LEAD_SOURCE_LABEL[s]}</option>)}
            </Select>
            <Select name="type" defaultValue={leadType} aria-label="Introduction or enquiry">
              <option value="">Introduction and enquiry</option>
              {LEAD_TYPES.map((t) => <option key={t} value={t}>{LEAD_TYPE_LABEL[t]}</option>)}
              <option value="none">Not set (older leads)</option>
            </Select>
            <Select name="leadOf" defaultValue={sp.leadOf ?? ""} aria-label="Lead of">
              <option value="">Lead of anyone</option>
              <option value="me">Lead of me</option>
              {staff.map((u) => <option key={u.id} value={u.id}>Lead of {u.name}</option>)}
              <option value="none">Lead of not set (older leads)</option>
            </Select>
            <Select name="owner" defaultValue={sp.owner ?? ""} aria-label="Owner">
              <option value="">Everyone</option>
              <option value="me">My leads</option>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </Select>
            <Select name="due" defaultValue={due} aria-label="Follow-up">
              <option value="">Any follow-up date</option>
              {Object.entries(DUE_FILTERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </ListFilters></div>
        </>
      }
      density={view === "list"}
      resultSummary={view === "list" ? `${filtered.length} lead${filtered.length === 1 ? "" : "s"}` : undefined}
      isEmpty={view === "list" ? filtered.length === 0 : all.length === 0}
      empty={
        <ListEmpty filtered={all.length > 0} noun="leads" clearHref="/leads" title={all.length ? undefined : "No leads yet"}
          action={writable && <LinkButton href="/leads/new"><Plus className="icon-sm" aria-hidden /> Add the first lead</LinkButton>}>
          Add every enquiry here, even a quick phone call, so nothing is forgotten.
        </ListEmpty>
      }
      pagination={view === "list" && <Pagination page={page} pages={pages} total={sorted.length} noun="leads" href={(p) => href({ page: p > 1 ? p : undefined })} />}
    >
      {view === "list" ? (
        <ResponsiveTable dataHelp="leads-list" rows={rows} columns={columns} rowKey={(l) => l.id} caption="Leads" />
      ) : (
        <div className="space-y-4">
          <div data-help="leads-pipeline" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {stages.map((st) => {
              const list = pipeRows.filter((l) => l.status === st.status);
              const closedStage = st.status === "won" || st.status === "lost";
              return (
                <div key={st.status} className="self-start" data-help={`leads-stage-${st.status}`}>
                  <SectionCard title={LEAD_STATUS_LABEL[st.status]} count={st.count} flush
                    description={`${st.value ? `${moneyShort(st.value)} estimated` : "No value entered"}${closedStage ? " · last 90 days" : ""}`}
                    actions={list.length > PIPELINE_CARDS ? <Link href={href({ tab: undefined, status: st.status })} className="text-sm font-medium text-brand-700 hover:underline dark:text-brand-300">See all</Link> : undefined}
                    empty={list.length === 0 && (closedStage ? `No leads ${st.status} in the last 90 days.` : `No ${LEAD_STATUS_LABEL[st.status].toLowerCase()} leads.`)}>
                    <ul className="space-y-2 bg-muted/40 p-3">
                      {list.slice(0, PIPELINE_CARDS).map((l) => {
                        const fs = followUpState(l.status, l.nextFollowUpDate, today);
                        return (
                          <li key={l.id} className={cx("relative rounded-xl border bg-surface p-3 shadow-xs transition hover:border-line-strong hover:shadow-sm",
                            fs === "overdue" ? "border-danger-line" : "border-line")}>
                            <div className="flex items-start justify-between gap-2">
                              <Link href={`/leads/${l.id}`} className="min-w-0 truncate text-sm font-semibold text-brand-700 after:absolute after:inset-0 after:rounded-xl hover:underline dark:text-brand-300">{l.name}</Link>
                              {Number(l.estValue) > 0 && <span className="shrink-0 text-sm font-medium tabular-nums text-ink">{moneyShort(l.estValue)}</span>}
                            </div>
                            {l.company && <p className="truncate text-caption text-ink-soft">{l.company}</p>}
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-caption text-ink-soft">
                              <span>{leadSourceLabel(l.source)}</span>
                              <span aria-hidden>·</span>
                              <span>{l.ownerId === user.id ? "You" : l.ownerName ?? "Nobody"}</span>
                              {l.leadOfId && <><span aria-hidden>·</span><span>Lead of {l.leadOfId === user.id ? "you" : l.leadOfName}</span></>}
                              {fs === "overdue" && <StatusPill status="overdue" label="Follow-up late" />}
                              {fs === "today" && <StatusPill status="due" label="Call today" />}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </SectionCard>
                </div>
              );
            })}
          </div>
          <div id="by-source" data-help="leads-by-source">
            <SectionCard title="Leads by source" description="Leads created or closed in the last 90 days. Conversion is won divided by closed." flush
              empty={bySource.length === 0 && "No leads in the last 90 days."}>
              <ResponsiveTable flush rows={bySource} columns={sourceCols} rowKey={(s) => s.source} caption="Leads by source" />
            </SectionCard>
          </div>
        </div>
      )}
    </ListPage>
  );
}
