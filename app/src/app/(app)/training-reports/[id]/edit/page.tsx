import { notFound, redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, trainingAttendees, trainingReports } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWriteArea } from "@/lib/rbac";
import { parseCompany } from "@/lib/companies";
import { parseTrainingSections } from "@/lib/training-report";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { updateTrainingReport } from "../../actions";
import { ReportForm } from "../../_components/report-form";
import { reportFormOptions } from "../../_lib/options";

export const metadata = { title: "Edit training report" };

export default async function EditTrainingReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("amc", "training");
  const { id } = await params;
  const sp = await searchParams;
  const reportId = Number(id);
  if (!Number.isInteger(reportId) || reportId <= 0) notFound();
  if (!canWriteArea(user, "amc", "training")) redirect(`/training-reports/${reportId}?err=${encodeURIComponent("You can view training reports but not change them")}`);
  const db = await getDb();
  const [r] = await db.select().from(trainingReports).where(eq(trainingReports.id, reportId));
  if (!r) notFound();
  const [opts, attendees, [cust]] = await Promise.all([
    reportFormOptions(db, parseCompany(r.company), r.orderId),
    db.select().from(trainingAttendees).where(eq(trainingAttendees.reportId, reportId)).orderBy(asc(trainingAttendees.sortOrder), asc(trainingAttendees.id)),
    db.select({ id: customers.id, name: customers.name }).from(customers).where(eq(customers.id, r.customerId)),
  ]);
  const custList = cust && !opts.customers.some((c) => c.id === cust.id) ? [cust, ...opts.customers] : opts.customers;

  return (
    <FormPage title={`Edit ${r.number}`} width="wide" back={{ href: `/training-reports/${reportId}`, label: r.number }} notices={<Flash err={sp.err} />}>
      <ReportForm action={updateTrainingReport} customers={custList} orders={opts.orders} cancelHref={`/training-reports/${reportId}`} submitLabel="Save changes"
        values={{
          id: r.id, customerId: r.customerId, orderId: r.orderId, customerPo: r.customerPo, reportDate: r.reportDate,
          trainerName: r.trainerName, clientRepresentative: r.clientRepresentative,
          sections: parseTrainingSections(r.sections),
          attendees: attendees.map((a) => ({ empNo: a.empNo ?? "", name: a.name, department: a.department ?? "", plant: a.plant ?? "", phone: a.phone ?? "" })),
        }} />
    </FormPage>
  );
}
