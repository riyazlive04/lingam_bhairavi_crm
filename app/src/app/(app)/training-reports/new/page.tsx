import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { salesOrders } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWriteArea } from "@/lib/rbac";
import { getActiveCompany } from "@/lib/active-company";
import { todayIST } from "@/lib/format";
import { getTrainingDefaults } from "@/lib/training-report";
import { EmptyState, Flash, LinkButton } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { createTrainingReport } from "../actions";
import { ReportForm } from "../_components/report-form";
import { reportFormOptions } from "../_lib/options";

export const metadata = { title: "New training report" };

export default async function NewTrainingReportPage({ searchParams }: { searchParams: Promise<{ customerId?: string; orderId?: string; err?: string }> }) {
  const user = await requireUser("amc", "training");
  const sp = await searchParams;
  if (!canWriteArea(user, "amc", "training")) {
    return <EmptyState title="You can view training reports but not add them" action={<LinkButton href="/training-reports">Back to training reports</LinkButton>} />;
  }
  const db = await getDb();
  const company = await getActiveCompany(user);
  const orderId = Number(sp.orderId) || undefined;
  const [order] = orderId
    ? await db.select({ id: salesOrders.id, customerId: salesOrders.customerId, po: salesOrders.customerPoNumber, company: salesOrders.company }).from(salesOrders).where(eq(salesOrders.id, orderId))
    : [];
  const [opts, defaults] = await Promise.all([reportFormOptions(db, company, order?.id), getTrainingDefaults(db, company)]);

  return (
    <FormPage title="New training report" width="wide"
      subtitle="Fire fighting training or mock drill done for a customer. Prints as the Fire Fighting Training Report with the list of attendees."
      back={{ href: "/training-reports", label: "Training reports" }} notices={<Flash err={sp.err} />}>
      <ReportForm action={createTrainingReport} customers={opts.customers} orders={opts.orders} cancelHref={order ? `/orders/${order.id}` : "/training-reports"} submitLabel="Save training report"
        values={{
          customerId: order?.customerId ?? (Number(sp.customerId) || undefined), orderId: order?.id ?? null, customerPo: order?.po ?? null,
          reportDate: todayIST(), sections: defaults, attendees: [],
        }} />
    </FormPage>
  );
}
