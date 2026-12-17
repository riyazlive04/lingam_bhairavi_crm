import Link from "@/components/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { Pencil, Printer, Trash2, Users } from "lucide-react";
import { getDb } from "@/db";
import { customers, salesOrders, trainingAttendees, trainingReports } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canOpen, canWriteArea } from "@/lib/rbac";
import { fmtDate } from "@/lib/format";
import { TRAINING_SECTION_LABELS, parseTrainingSections, type TrainingSections } from "@/lib/training-report";
import { Flash, LinkButton } from "@/components/ui";
import { ConfirmButton, DetailPage, KeyValueGrid, MetaChip, ResponsiveTable, SectionCard, type Column } from "@/components/patterns";
import { deleteTrainingReport } from "../actions";

export const metadata = { title: "Training report" };

const lnk = "text-brand-700 hover:underline dark:text-brand-300";

export default async function TrainingReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("amc", "training");
  const { id } = await params;
  const sp = await searchParams;
  const reportId = Number(id);
  if (!Number.isInteger(reportId) || reportId <= 0) notFound();
  const db = await getDb();
  const [row] = await db.select({ r: trainingReports, customerName: customers.name, orderNumber: salesOrders.number, orderPo: salesOrders.customerPoNumber })
    .from(trainingReports).innerJoin(customers, eq(customers.id, trainingReports.customerId))
    .leftJoin(salesOrders, eq(salesOrders.id, trainingReports.orderId)).where(eq(trainingReports.id, reportId));
  if (!row) notFound();
  const { r } = row;
  const attendees = await db.select().from(trainingAttendees).where(eq(trainingAttendees.reportId, reportId)).orderBy(asc(trainingAttendees.sortOrder), asc(trainingAttendees.id));
  const sections = parseTrainingSections(r.sections);
  const write = canWriteArea(user, "amc", "training");
  const base = `/training-reports/${r.id}`;

  type A = (typeof attendees)[number];
  const cols: Column<A>[] = [
    { key: "sno", header: "S. no", nowrap: true, cell: (a) => attendees.indexOf(a) + 1 },
    { key: "emp", header: "Emp No", cell: (a) => a.empNo || "-" },
    { key: "name", header: "Name", card: "title", cell: (a) => <span className="font-medium">{a.name}</span> },
    { key: "dept", header: "Department", card: "subtitle", cell: (a) => a.department || "-" },
    { key: "plant", header: "Plant", cell: (a) => a.plant || "-" },
    { key: "phone", header: "Phone / ID", cell: (a) => a.phone || "-" },
  ];
  const order: (keyof TrainingSections)[] = ["objective", "topics", "practicalIntro", "practical", "participation", "observations", "conclusion", "recommendations"];

  return (
    <DetailPage
      back={{ href: "/training-reports", label: "Training reports" }}
      eyebrow="Fire fighting training report"
      title={r.number}
      meta={<>
        <MetaChip label="Customer" href={canOpen(user, `/customers/${r.customerId}`) ? `/customers/${r.customerId}` : undefined}>{row.customerName}</MetaChip>
        <MetaChip label="Date">{fmtDate(r.reportDate)}</MetaChip>
        <MetaChip label="Attendees">{attendees.length}</MetaChip>
      </>}
      primaryAction={<LinkButton href={`${base}/print`} data-help="tr-print"><Printer className="icon-sm" aria-hidden /> Print report</LinkButton>}
      secondaryActions={write ? <LinkButton href={`${base}/edit`} variant="secondary" data-help="tr-edit"><Pencil className="icon-sm" aria-hidden /> Edit</LinkButton> : undefined}
      moreActions={write ? (
        <form action={deleteTrainingReport}>
          <input type="hidden" name="id" value={r.id} />
          <ConfirmButton variant="ghost" confirm={`Delete training report ${r.number} and its attendee list? This cannot be undone.`} confirmLabel="Yes, delete it" pendingText="Deleting…">
            <Trash2 className="icon-sm" aria-hidden /> Delete report
          </ConfirmButton>
        </form>
      ) : undefined}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      aside={
        <SectionCard title="Details">
          <KeyValueGrid columns={1} items={[
            { label: "Customer", value: row.customerName },
            { label: "Training date", value: fmtDate(r.reportDate) },
            { label: "Customer order", value: r.orderId && row.orderNumber ? (canOpen(user, `/orders/${r.orderId}`) ? <Link href={`/orders/${r.orderId}`} className={lnk}>{row.orderNumber}</Link> : row.orderNumber) : null },
            { label: "Customer PO", value: r.customerPo || row.orderPo },
            { label: "Trainer", value: r.trainerName },
            { label: "Client representative", value: r.clientRepresentative },
          ]} />
        </SectionCard>
      }
    >
      <div className="space-y-4">
        <SectionCard title="List of attendees" icon={Users} count={attendees.length} flush
          empty={attendees.length ? undefined : "No attendees yet. Edit the report to add them or import a sheet."}>
          {attendees.length > 0 && <ResponsiveTable flush rows={attendees} columns={cols} rowKey={(a) => a.id} caption="Attendees" />}
        </SectionCard>
        <SectionCard title="Report text">
          <div className="space-y-3 text-sm text-ink">
            {order.map((k) => {
              const v = sections[k];
              if (Array.isArray(v) ? !v.length : !v) return null;
              return (
                <div key={k}>
                  <p className="font-semibold">{TRAINING_SECTION_LABELS[k]}</p>
                  {Array.isArray(v) ? <ul className="list-disc pl-5">{v.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-ink-soft">{v}</p>}
                </div>
              );
            })}
          </div>
        </SectionCard>
      </div>
    </DetailPage>
  );
}
