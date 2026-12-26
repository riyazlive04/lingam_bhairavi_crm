import { notFound, redirect } from "next/navigation";
import { and, asc, count, eq, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { amcContracts, amcVisits, customers, projects, quotations, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { AMC_SYSTEMS, BILLING_FREQUENCIES, COVERAGE, SCOPE_PARTS, toAmcSystem } from "@/lib/amc";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { ContractForm, type ProjectOpt } from "../../_components/contract-form";
import { amcAccess } from "../../_lib/access";
import { salespersonOptions } from "@/lib/salesperson-server";

export const metadata = { title: "Edit AMC contract" };

export default async function EditContractPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("amc", "contracts");
  const cid = Number((await params).id);
  if (!Number.isInteger(cid) || cid <= 0) notFound();
  const sp = await searchParams;
  if (!amcAccess(user).edit) redirect(`/amc/${cid}?err=` + encodeURIComponent("Only the owner, sales or the coordinator can edit contracts"));
  const db = await getDb();
  const [row] = await db.select({ c: amcContracts, customerName: customers.name, customerAddress: customers.address, customerCity: customers.city })
    .from(amcContracts).innerJoin(customers, eq(customers.id, amcContracts.customerId)).where(eq(amcContracts.id, cid)).limit(1);
  if (!row) notFound();
  const { c } = row;
  if (c.status === "cancelled" || c.status === "renewed") redirect(`/amc/${cid}?err=` + encodeURIComponent(`A ${c.status} contract cannot be edited`));
  const today = todayIST();
  const [projectRows, engineerList, [future]] = await Promise.all([
    db.select({ id: projects.id, name: projects.name, code: projects.code, customerId: projects.customerId, siteAddress: projects.siteAddress, system: quotations.system })
      .from(projects).leftJoin(quotations, eq(quotations.id, projects.quotationId))
      .where(eq(projects.customerId, c.customerId)).orderBy(asc(projects.name)),
    db.select({ id: users.id, name: users.name }).from(users).where(and(eq(users.role, "engineer"), eq(users.active, true))).orderBy(asc(users.name)),
    db.select({ n: count() }).from(amcVisits).where(and(eq(amcVisits.contractId, cid), eq(amcVisits.status, "scheduled"), gte(amcVisits.scheduledDate, today))),
  ]);
  const projectOpts: ProjectOpt[] = projectRows.map((r) => {
    const s = toAmcSystem(r.system);
    return { id: r.id, name: r.name, code: r.code, customerId: r.customerId, siteAddress: r.siteAddress, systems: s ? [s] : [] };
  });
  // a contract's engineer who is no longer an active engineer still shows, so saving does not drop them silently
  const engineers = c.engineerId && !engineerList.some((e) => e.id === c.engineerId)
    ? [...engineerList, ...(await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, c.engineerId)))]
    : engineerList;

  return (
    <FormPage title={`Edit ${c.number}`} subtitle={row.customerName} back={{ href: `/amc/${cid}`, label: c.number }} notices={<Flash err={sp.err} />}>
      <ContractForm
        customers={[{ id: c.customerId, name: row.customerName, address: [row.customerAddress, row.customerCity].filter(Boolean).join(", ") || null }]}
        projects={projectOpts} engineers={engineers} systems={AMC_SYSTEMS} frequencies={BILLING_FREQUENCIES} coverage={COVERAGE} scopeParts={SCOPE_PARTS}
        today={today} defaultEnd={c.endDate}
        salespeople={await salespersonOptions(db, c.salespersonId)}
        initial={{
          id: c.id, customerId: c.customerId, projectId: c.projectId, siteAddress: c.siteAddress, systems: c.systems ?? [], scope: c.scope,
          startDate: c.startDate, endDate: c.endDate, value: Number(c.value), billingFrequency: c.billingFrequency, visitsPerYear: c.visitsPerYear,
          coverage: c.coverage, responseHours: c.responseHours, engineerId: c.engineerId, notes: c.notes, salespersonId: c.salespersonId, futureVisits: Number(future?.n ?? 0),
        }}
      />
    </FormPage>
  );
}
