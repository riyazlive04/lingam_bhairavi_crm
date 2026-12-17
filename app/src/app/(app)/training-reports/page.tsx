import Link from "@/components/link";
import { and, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { Plus } from "lucide-react";
import { getDb } from "@/db";
import { customers, salesOrders, trainingAttendees, trainingReports } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWriteArea } from "@/lib/rbac";
import { getActiveCompany } from "@/lib/active-company";
import { fmtDate } from "@/lib/format";
import { Flash, LinkButton } from "@/components/ui";
import { ListEmpty, ListFilters, ListPage, ResponsiveTable, type Column } from "@/components/patterns";

export const metadata = { title: "Training reports" };

/** Fire fighting training and mock drill reports, newest first. */
export default async function TrainingReportsPage({ searchParams }: { searchParams: Promise<{ q?: string; customerId?: string; ok?: string; err?: string }> }) {
  const user = await requireUser("amc", "training");
  const sp = await searchParams;
  const db = await getDb();
  const company = await getActiveCompany(user);
  const write = canWriteArea(user, "amc", "training");
  const conds: (SQL | undefined)[] = [eq(trainingReports.company, company)];
  const customerId = Number(sp.customerId) || 0;
  if (customerId) conds.push(eq(trainingReports.customerId, customerId));
  const q = sp.q?.trim();
  if (q) {
    const like = `%${q}%`;
    conds.push(or(ilike(trainingReports.number, like), ilike(customers.name, like), ilike(trainingReports.trainerName, like), ilike(trainingReports.customerPo, like), ilike(salesOrders.number, like)));
  }
  const rows = await db.select({
    id: trainingReports.id, number: trainingReports.number, reportDate: trainingReports.reportDate, trainerName: trainingReports.trainerName,
    customerPo: trainingReports.customerPo, customerName: customers.name, orderId: trainingReports.orderId, orderNumber: salesOrders.number,
    attendees: sql<number>`(select count(*) from ${trainingAttendees} where ${trainingAttendees.reportId} = ${trainingReports.id})`.mapWith(Number),
  }).from(trainingReports)
    .innerJoin(customers, eq(customers.id, trainingReports.customerId))
    .leftJoin(salesOrders, eq(salesOrders.id, trainingReports.orderId))
    .where(and(...conds)).orderBy(desc(trainingReports.reportDate), desc(trainingReports.id)).limit(500);

  type R = (typeof rows)[number];
  const columns: Column<R>[] = [
    { key: "no", header: "Report", card: "title", nowrap: true, cell: (r) => (
      <>
        <Link href={`/training-reports/${r.id}`} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link>
        <div className="text-caption font-normal text-ink-soft">{fmtDate(r.reportDate)}</div>
      </>
    ) },
    { key: "customer", header: "Customer", card: "subtitle", className: "max-w-72 truncate", cell: (r) => r.customerName },
    { key: "po", header: "Order / PO", priority: 3, cell: (r) => [r.orderNumber, r.customerPo ? `PO ${r.customerPo}` : ""].filter(Boolean).join(" · ") || "-" },
    { key: "trainer", header: "Trainer", priority: 3, cell: (r) => r.trainerName || "-" },
    { key: "att", header: "Attendees", align: "right", card: "amount", cell: (r) => r.attendees },
  ];
  const filtered = !!(q || customerId);

  return (
    <ListPage
      title="Training reports"
      subtitle="Fire fighting training and mock drills done for customers, with the list of attendees."
      primaryAction={write && <LinkButton href="/training-reports/new" data-help="tr-new"><Plus className="icon-sm" aria-hidden /> New training report</LinkButton>}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      filters={<ListFilters q={sp.q} placeholder="Search report, customer, trainer or PO" clearHref="/training-reports" activeCount={filtered ? 1 : 0} hidden={{ customerId: customerId || undefined }} />}
      isEmpty={!rows.length}
      empty={<ListEmpty filtered={filtered} noun="training reports" clearHref="/training-reports"
        action={write && !filtered ? <LinkButton href="/training-reports/new"><Plus className="icon-sm" aria-hidden /> New training report</LinkButton> : undefined} />}
      resultSummary={`${rows.length} report${rows.length === 1 ? "" : "s"}`}
    >
      <ResponsiveTable rows={rows} columns={columns} rowKey={(r) => r.id} caption="Training reports" />
    </ListPage>
  );
}
