/** Site surveys list: every survey with its NBC check status. Maintainer: Sirah Digital. */
import Link from "@/components/link";
import { and, count, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { BookOpen, Plus } from "lucide-react";
import { getDb } from "@/db";
import { customers, siteSurveys, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { fmtDate } from "@/lib/format";
import { istDate } from "@/lib/quotations";
import {
  SURVEY_STATUSES, SURVEY_STATUS_LABEL, SURVEY_STATUS_SEMANTIC, groupByCode, parseRecommendation, parseSurveyStatus, type SurveyStatus,
} from "@/lib/nbc";
import { Flash, LinkButton } from "@/components/ui";
import {
  FilterPills, ListEmpty, ListFilters, ListPage, Metric, MetricStrip, Pagination, ResponsiveTable, StatusPill, type Column, type FilterPillItem,
} from "@/components/patterns";

export const metadata = { title: "Site surveys" };

type SP = { q?: string; status?: string; page?: string; ok?: string; err?: string };
const PAGE = 50;

export default async function SiteSurveysPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("surveys", "surveys");
  const db = await getDb();
  const sp = await searchParams;
  const writable = canWrite(user, "surveys");
  const status = (SURVEY_STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as SurveyStatus) : null;
  const page = Math.max(1, Number(sp.page) || 1);

  const base: SQL[] = [];
  if (sp.q?.trim()) {
    const like = `%${sp.q.trim()}%`;
    const c = or(ilike(siteSurveys.number, like), ilike(siteSurveys.projectName, like), ilike(siteSurveys.siteAddress, like), ilike(customers.name, like));
    if (c) base.push(c);
  }
  const where = and(...base, ...(status ? [eq(siteSurveys.status, status)] : []));
  const [rows, [{ total }], byStatus] = await Promise.all([
    db.select({
      id: siteSurveys.id, number: siteSurveys.number, projectName: siteSurveys.projectName, siteAddress: siteSurveys.siteAddress,
      groupCode: siteSurveys.groupCode, subdivision: siteSurveys.subdivision, heightM: siteSurveys.heightM, status: siteSurveys.status,
      result: siteSurveys.result, createdAt: siteSurveys.createdAt, customerName: customers.name, by: users.name,
    }).from(siteSurveys)
      .leftJoin(customers, eq(customers.id, siteSurveys.customerId))
      .leftJoin(users, eq(users.id, siteSurveys.createdBy))
      .where(where).orderBy(desc(siteSurveys.createdAt), desc(siteSurveys.id)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ total: count() }).from(siteSurveys).leftJoin(customers, eq(customers.id, siteSurveys.customerId)).where(where),
    db.select({ status: siteSurveys.status, n: count() }).from(siteSurveys).leftJoin(customers, eq(customers.id, siteSurveys.customerId))
      .where(and(...base)).groupBy(siteSurveys.status),
  ]);
  const n = (s: string) => Number(byStatus.find((b) => b.status === s)?.n ?? 0);
  const all = byStatus.reduce((a, b) => a + Number(b.n), 0);
  const totalN = Number(total);
  const qs = (patch: Partial<SP>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q, status: sp.status, page: sp.page, ...patch })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `/site-surveys?${s}` : "/site-surveys";
  };
  const pills: FilterPillItem[] = [
    { label: "All", href: qs({ status: undefined, page: undefined }), active: !status, count: all },
    ...SURVEY_STATUSES.map((s) => ({
      label: SURVEY_STATUS_LABEL[s], href: qs({ status: s, page: undefined }), active: status === s, count: n(s), attention: s === "recommended" && n(s) > 0,
    })),
  ];

  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    {
      key: "number", header: "Survey", card: "title", nowrap: true,
      cell: (r, i) => (
        <>
          <Link href={`/site-surveys/${r.id}`} data-help={i === 0 ? "survey-first-row" : undefined} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link>
          <div className="text-caption font-normal text-ink-soft">{fmtDate(istDate(r.createdAt))}</div>
        </>
      ),
    },
    {
      key: "project", header: "Customer / project", card: "subtitle", className: "max-w-xs whitespace-normal",
      cell: (r) => (
        <>
          <div className="font-medium text-ink">{r.customerName ?? "No customer yet"}</div>
          <div className="truncate text-caption text-ink-soft">{r.projectName}</div>
        </>
      ),
    },
    {
      key: "occupancy", header: "Occupancy", card: "field",
      cell: (r) => {
        const g = groupByCode(r.groupCode);
        return g ? <>{g.name}{r.subdivision ? ` · ${r.subdivision}` : ""}</> : "-";
      },
    },
    { key: "height", header: "Height", align: "right", card: "field", nowrap: true, cell: (r) => (r.heightM != null ? `${r.heightM} m` : "-") },
    {
      key: "check", header: "NBC check", card: "field",
      cell: (r) => {
        const rec = parseRecommendation(r.result);
        if (!rec) return "-";
        return rec.confidence === "clear" ? <StatusPill semantic="success" label="Clear" noDot /> : <StatusPill semantic="warning" label="Owner review" noDot />;
      },
    },
    {
      key: "status", header: "Status", card: "badge",
      cell: (r) => { const s = parseSurveyStatus(r.status); return <StatusPill semantic={SURVEY_STATUS_SEMANTIC[s]} label={SURVEY_STATUS_LABEL[s]} />; },
    },
    { key: "by", header: "By", priority: 3, nowrap: true, className: "text-ink-soft", cell: (r) => r.by ?? "-" },
  ];

  return (
    <ListPage
      title="Site surveys"
      subtitle="Questions answered at the building, checked against NBC 2016 Table 7 and confirmed by the owner."
      primaryAction={writable && <LinkButton href="/site-surveys/new" data-help="survey-new"><Plus className="icon-sm" aria-hidden /> New site survey</LinkButton>}
      secondaryActions={<LinkButton href="/site-surveys/rules" variant="secondary" data-help="survey-rules-link"><BookOpen className="icon-sm" aria-hidden /> NBC rule table</LinkButton>}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      stats={
        <MetricStrip>
          <Metric label="Awaiting owner" value={n("recommended")} tone={n("recommended") > 0 ? "warn" : "default"} href={qs({ status: "recommended", page: undefined })} hint="Sent for approval" />
          <Metric label="Approved, not quoted" value={n("approved")} href={qs({ status: "approved", page: undefined })} hint="Ready for a quotation" />
          <Metric label="Quoted" value={n("quoted")} href={qs({ status: "quoted", page: undefined })} />
          <Metric label="Drafts" value={n("draft")} href={qs({ status: "draft", page: undefined })} />
        </MetricStrip>
      }
      filters={
        <>
          <div data-help="survey-status-filters"><FilterPills label="Filter by status" items={pills} /></div>
          <ListFilters q={sp.q} placeholder="Search number, customer, project, address" clearHref={qs({ q: undefined, page: undefined })} activeCount={sp.q?.trim() ? 1 : 0} hidden={{ status }} />
        </>
      }
      isEmpty={rows.length === 0}
      empty={
        <ListEmpty filtered={base.length > 0 || !!status} noun="site surveys" clearHref="/site-surveys"
          action={writable && <LinkButton href="/site-surveys/new"><Plus className="icon-sm" aria-hidden /> Start the first survey</LinkButton>}>
          Fill a survey at the building and the NBC check lists the fire protection systems required.
        </ListEmpty>
      }
      resultSummary={`${totalN} survey${totalN === 1 ? "" : "s"}`}
      pagination={<Pagination page={page} pages={Math.max(1, Math.ceil(totalN / PAGE))} total={totalN} noun="surveys" href={(p) => qs({ page: String(p) })} />}
    >
      <div data-help="survey-list"><ResponsiveTable rows={rows} columns={columns} rowKey={(r) => r.id} caption="Site surveys" /></div>
    </ListPage>
  );
}
