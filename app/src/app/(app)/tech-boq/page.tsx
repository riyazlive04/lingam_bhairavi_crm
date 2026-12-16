import Link from "@/components/link";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { ClipboardCheck, FilePlus2 } from "lucide-react";
import { getDb } from "@/db";
import { customers, leads, quotationLines, quotations, siteSurveys } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canReadTechBoq, canWrite } from "@/lib/rbac";
import { fmtDate } from "@/lib/format";
import { EDITABLE_QUOTE_STATUSES } from "@/lib/quotations";
import { quoteScope } from "@/lib/record-scope";
import { parseTechBoqStatus } from "@/lib/offer-templates";
import { EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { createQuotationFromSurvey } from "../site-surveys/actions";
import { TechBoqStatusPill } from "../quotations/_components/offer-tech-boq-panel";

export const metadata = { title: "Technical BOQs" };

/** Site engineer's BOQ list (no prices): approved surveys ready for a BOQ, then every open BOQ, the ones waiting for engineering first. */
export default async function TechBoqListPage() {
  const user = await requireUser();
  if (!canReadTechBoq(user.role)) redirect("/forbidden");
  const db = await getDb();
  const rows = await db
    .select({
      id: quotations.id, number: quotations.number, quoteDate: quotations.quoteDate, projectName: quotations.projectName,
      siteLocation: quotations.siteLocation, techBoqStatus: quotations.techBoqStatus, customer: customers.name,
      flagged: sql<number>`(select count(*) from ${quotationLines} where ${quotationLines.quotationId} = ${quotations.id} and ${quotationLines.specToConfirm})`.mapWith(Number),
    })
    .from(quotations)
    .leftJoin(customers, eq(customers.id, quotations.customerId))
    .where(and(inArray(quotations.status, [...EDITABLE_QUOTE_STATUSES]), quoteScope(user)))
    .orderBy(sql`case when ${quotations.techBoqStatus} in ('pending','rejected') then 0 else 1 end`, desc(quotations.quoteDate), desc(quotations.id))
    .limit(200);
  // v6: the engineer creates the BOQ from an owner-approved survey
  const canCreate = user.role === "engineer" || canWrite(user.role, "quotations");
  const ready = canCreate
    ? await db.select({ id: siteSurveys.id, number: siteSurveys.number, projectName: siteSurveys.projectName, siteAddress: siteSurveys.siteAddress,
        // a survey started from a lead has no customer yet: show the lead's company (or name)
        customer: sql<string | null>`coalesce(${customers.name}, ${leads.company}, ${leads.name})` })
        .from(siteSurveys).leftJoin(customers, eq(customers.id, siteSurveys.customerId)).leftJoin(leads, eq(leads.id, siteSurveys.leadId))
        .where(and(eq(siteSurveys.status, "approved"), isNull(siteSurveys.quotationId))).orderBy(asc(siteSurveys.id)).limit(100)
    : [];

  return (
    <div className="space-y-4">
      <PageHeader title="Technical BOQs" subtitle="Create a BOQ from an approved site survey, change quantities and lines, and approve the technical BOQ. No prices are shown here." />
      {ready.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-body font-semibold">Surveys ready for a BOQ</h2>
          <Table>
            <thead><tr><Th>Survey</Th><Th>Customer</Th><Th>Project / site</Th><Th className="text-right">Action</Th></tr></thead>
            <tbody>
              {ready.map((r) => (
                <tr key={r.id}>
                  <Td><Link href={`/site-surveys/${r.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link></Td>
                  <Td>{r.customer ?? "-"}</Td>
                  <Td>{[r.projectName, r.siteAddress].filter(Boolean).join(" · ") || "-"}</Td>
                  <Td className="text-right">
                    <form action={createQuotationFromSurvey}>
                      <input type="hidden" name="id" value={r.id} />
                      <SubmitButton pendingText="Creating…"><FilePlus2 className="icon-sm" aria-hidden /> Create BOQ</SubmitButton>
                    </form>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      )}
      {ready.length > 0 && <h2 className="text-body font-semibold">Open BOQs</h2>}
      {rows.length === 0 ? (
        <EmptyState title="No open BOQs yet" icon={ClipboardCheck}>
          Open an owner-approved site survey and press Create BOQ. The BOQ then appears here.
        </EmptyState>
      ) : (
        <Table>
          <thead>
            <tr><Th>Quotation</Th><Th>Customer</Th><Th>Project / site</Th><Th className="text-right">Specs to confirm</Th><Th>Status</Th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td>
                  <Link href={`/tech-boq/${r.id}`} className="font-medium text-brand-700 hover:underline dark:text-brand-300">{r.number}</Link>
                  <span className="block text-caption text-ink-soft">{fmtDate(r.quoteDate)}</span>
                </Td>
                <Td>{r.customer ?? "-"}</Td>
                <Td>{[r.projectName, r.siteLocation].filter(Boolean).join(" · ") || "-"}</Td>
                <Td className="text-right tabular-nums">{r.flagged}</Td>
                <Td><TechBoqStatusPill status={parseTechBoqStatus(r.techBoqStatus)} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
