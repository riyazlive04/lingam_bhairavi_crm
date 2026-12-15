import Link from "@/components/link";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { ClipboardCheck } from "lucide-react";
import { getDb } from "@/db";
import { customers, quotationLines, quotations } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canReadTechBoq } from "@/lib/rbac";
import { fmtDate } from "@/lib/format";
import { EDITABLE_QUOTE_STATUSES } from "@/lib/quotations";
import { quoteScope } from "@/lib/record-scope";
import { parseTechBoqStatus } from "@/lib/offer-templates";
import { EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { TechBoqStatusPill } from "../quotations/_components/offer-tech-boq-panel";

export const metadata = { title: "Technical BOQs" };

/** Site engineer's queue: open quotations whose technical BOQ waits for (or failed) engineering approval. No prices. */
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
    .where(and(inArray(quotations.techBoqStatus, ["pending", "rejected"]), inArray(quotations.status, [...EDITABLE_QUOTE_STATUSES]), quoteScope(user)))
    .orderBy(desc(quotations.quoteDate), desc(quotations.id))
    .limit(200);

  return (
    <div className="space-y-4">
      <PageHeader title="Technical BOQs" subtitle="Quotations with specifications to confirm. Approve or reject the technical BOQ before the customer copy is issued." />
      {rows.length === 0 ? (
        <EmptyState title="Nothing waiting for engineering approval" icon={ClipboardCheck}>
          When a quotation line is flagged as spec to confirm, it appears here.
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
