/** A role's user guide as a printable A4 SOP (browser "Save as PDF"), always in step with docs/user-guides. Maintainer: Sirah Digital. */
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { getCompany } from "@/lib/billing";
import { fmtDate, todayIST } from "@/lib/format";
import { renderMarkdown } from "@/lib/markdown";
import { guidesFor } from "@/content/guides";
import { getHelpLang } from "@/lib/help-lang";
import { DocumentSheet, Prose } from "@/components/patterns";

export const metadata = { title: "SOP" };

export default async function SopPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireUser();
  const { slug } = await params;
  // Same language as the guide on /help (Tamil when picked and translated).
  const g = guidesFor(await getHelpLang()).find((x) => x.slug === slug);
  if (!g) notFound();
  const company = await getCompany(await getDb());
  return (
    <DocumentSheet company={company} title="SOP" numberLabel="Role" number={g.title} date={fmtDate(todayIST())}
      toolbar={{ backHref: `/help?guide=${g.slug}#guide`, backLabel: "Back to help", printLabel: "Print or save PDF" }}>
      <Prose as="div" html={renderMarkdown(g.markdown.replace(/^#\s+.+\n+/, ""))} className="max-w-none" />
    </DocumentSheet>
  );
}
