import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { todayIST } from "@/lib/format";
import { LEAD_INTERESTS, LEAD_SOURCES, type LeadInterest, type LeadSource } from "@/lib/leads";
import { EmptyState, Flash, LinkButton } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { LeadForm } from "../_components/lead-form";
import { createLead } from "../actions";
import { leadFormOptions } from "../_lib/data";

export const metadata = { title: "New lead" };

type SP = { source?: string; interest?: string; customerId?: string; err?: string; ok?: string };

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("leads");
  const sp = await searchParams;
  if (!canWrite(user, "leads")) {
    return <EmptyState title="You can view leads but not add them" action={<LinkButton href="/leads">Back to leads</LinkButton>} />;
  }
  const db = await getDb();
  const opts = await leadFormOptions(db);
  const source = (LEAD_SOURCES as readonly string[]).includes(sp.source ?? "") ? (sp.source as LeadSource) : "walk_in";
  const interest = (LEAD_INTERESTS as readonly string[]).includes(sp.interest ?? "") ? (sp.interest as LeadInterest) : "product";
  const customerId = opts.customers.find((c) => c.id === Number(sp.customerId))?.id ?? "";
  const isOwner = opts.owners.some((o) => o.id === user.id);

  return (
    <FormPage title="New lead" width="narrow"
      subtitle="A walk-in, a call, a Google enquiry or a branch message. Capture it now and follow up later."
      back={{ href: "/leads", label: "Leads" }} notices={<Flash ok={sp.ok} err={sp.err} />}>
      <LeadForm
        action={createLead}
        initial={{
          leadType: "", leadOfId: "", name: "", company: "", phone: "", email: "", city: "", source, branch: "", interest, requirement: "", estValue: "",
          ownerId: isOwner ? user.id : "", nextFollowUpDate: todayIST(1), customerId,
        }}
        customers={opts.customers}
        openLeads={opts.openLeads}
        owners={opts.owners}
        staff={opts.staff}
        selfId={user.id}
        cancelHref="/leads"
        submitLabel="Save lead"
      />
    </FormPage>
  );
}
