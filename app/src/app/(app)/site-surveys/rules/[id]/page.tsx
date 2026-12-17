/** Edit one row of the NBC rule table (admin only). Maintainer: Sirah Digital. */
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { nbcRules } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { RuleForm } from "../../_components/rule-form";

export const metadata = { title: "Edit NBC rule" };

export default async function EditRulePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("surveys", "surveys");
  if (user.role !== "admin") redirect(`/site-surveys/rules?err=${encodeURIComponent("Only the owner (admin) can change the rule table")}`);
  const { id } = await params;
  const rid = Number(id);
  if (!Number.isInteger(rid) || rid <= 0) notFound();
  const db = await getDb();
  const sp = await searchParams;
  const [rule] = await db.select().from(nbcRules).where(eq(nbcRules.id, rid));
  if (!rule) notFound();
  return (
    <FormPage width="wide" eyebrow={rule.subdivision} title="Edit NBC rule" subtitle={rule.condition}
      back={{ href: "/site-surveys/rules", label: "NBC rule table" }} notices={<Flash err={sp.err} />}>
      <RuleForm rule={rule} />
    </FormPage>
  );
}
