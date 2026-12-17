/** Add a row to the NBC rule table (admin only). Maintainer: Sirah Digital. */
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { RuleForm } from "../../_components/rule-form";

export const metadata = { title: "Add NBC rule" };

export default async function NewRulePage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("surveys", "surveys");
  if (user.role !== "admin") redirect(`/site-surveys/rules?err=${encodeURIComponent("Only the owner (admin) can change the rule table")}`);
  const sp = await searchParams;
  return (
    <FormPage width="wide" title="Add NBC rule" subtitle="One row of NBC 2016 Part 4 Table 7, copied exactly as printed."
      back={{ href: "/site-surveys/rules", label: "NBC rule table" }} notices={<Flash err={sp.err} />}>
      <RuleForm rule={null} />
    </FormPage>
  );
}
