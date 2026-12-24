import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { canSeeLead } from "@/lib/record-scope";
import { LEAD_INTERESTS, LEAD_SOURCES, type LeadInterest, type LeadSource, LEAD_TYPES, type LeadType } from "@/lib/leads";
import { EmptyState, Flash, LinkButton } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { LeadForm } from "../../_components/lead-form";
import { updateLead } from "../../actions";
import { leadFormOptions } from "../../_lib/data";

export const metadata = { title: "Edit lead" };

export default async function EditLeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; ok?: string }> }) {
  const user = await requireUser("leads");
  const { id } = await params;
  const sp = await searchParams;
  const leadId = Number(id);
  if (!Number.isInteger(leadId) || leadId <= 0) notFound();
  if (!canWrite(user, "leads")) {
    return <EmptyState title="You can view leads but not edit them" action={<LinkButton href={`/leads/${leadId}`}>Back to the lead</LinkButton>} />;
  }
  const db = await getDb();
  const [l] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!l || !canSeeLead(user, l)) notFound(); // v5: sales edits only its own leads
  const opts = await leadFormOptions(db);

  return (
    <FormPage title={`Edit ${l.number}`} width="narrow" back={{ href: `/leads/${l.id}`, label: l.name }} notices={<Flash ok={sp.ok} err={sp.err} />}>
      <LeadForm
        action={updateLead}
        initial={{
          id: l.id, leadType: (LEAD_TYPES as readonly string[]).includes(l.leadType ?? "") ? (l.leadType as LeadType) : "",
          leadOfId: opts.staff.some((u) => u.id === l.leadOfId) ? l.leadOfId! : "", name: l.name, company: l.company ?? "", phone: l.phone ?? "", email: l.email ?? "", city: l.city ?? "",
          source: (LEAD_SOURCES as readonly string[]).includes(l.source) ? (l.source as LeadSource) : "other",
          branch: l.branch ?? "",
          interest: (LEAD_INTERESTS as readonly string[]).includes(l.interest) ? (l.interest as LeadInterest) : "product",
          requirement: l.requirement ?? "", estValue: Number(l.estValue) || "", ownerId: l.ownerId ?? "",
          nextFollowUpDate: l.nextFollowUpDate ?? "", customerId: l.customerId ?? "",
        }}
        customers={opts.customers}
        openLeads={opts.openLeads}
        owners={opts.owners}
        staff={opts.staff}
        selfId={user.id}
        cancelHref={`/leads/${l.id}`}
        submitLabel="Save changes"
      />
    </FormPage>
  );
}
