/**
 * Fire licence application, Form 3 (Appendix III, "See Section 13"), filled from the site survey.
 * Laid out like the TN Fire & Rescue Services form so it prints on A4 ready to sign.
 * Maintainer: Sirah Digital.
 */
import type { Metadata } from "next";
import { printTitle } from "@/lib/print-title";
import { eq } from "drizzle-orm";
import { siteSurveys } from "@/db/schema";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { FORM3_KEYS, FORM3_ROWS } from "@/lib/form3";
import { Flash, LinkButton, cx } from "@/components/ui";
import { Callout, DocTable } from "@/components/patterns";
import { PrintButton } from "@/components/patterns/print-button";
import { loadForm3 } from "../../_lib/form3";

/** Tab and PDF name: the document number. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = Number((await params).id) || 0;
  return printTitle("Fire licence application (Form 3)", async () => (await (await getDb()).select({ n: siteSurveys.number }).from(siteSurveys).where(eq(siteSurveys.id, id)))[0]?.n);
}

const INDENT = ["", "pl-4", "pl-8"] as const;

export default async function Form3Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("surveys", "surveys");
  const { id } = await params;
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid <= 0) notFound();
  const sp = await searchParams;
  const db = await getDb();
  const data = await loadForm3(db, sid);
  if (!data) notFound();
  const { survey: s, values } = data;
  const empty = FORM3_KEYS.filter((k) => k !== "division" && !values[k].trim()).length;
  const writable = canWrite(user, "surveys");

  return (
    <>
      <div className="no-print mx-auto mb-4 max-w-[210mm] space-y-3">
        <Flash ok={sp.ok} err={sp.err} />
        <Callout tone="info" title="Fire licence application (Form 3)">
          Filled from survey {s.number} where the CRM knows the answer: client, address, occupancy, floors, road width and the recommended systems.
          {empty > 0 ? ` ${empty} row${empty === 1 ? " is" : "s are"} still empty. ` : " Every row has an answer. "}
          {writable ? "Use Edit details to type the rest, then print and get it signed by the owner of the building." : "Print and get it signed by the owner of the building."}
        </Callout>
      </div>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2">
        <Link href={`/site-surveys/${s.id}`} data-help="doc-back" className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-ink-soft hover:text-brand-700 dark:hover:text-brand-300">
          <ArrowLeft className="icon-sm" aria-hidden /> Back to {s.number}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {writable && (
            <LinkButton href={`/site-surveys/${s.id}/form3/edit`} variant="secondary" data-help="form3-edit"><Pencil className="icon-sm" aria-hidden /> Edit details</LinkButton>
          )}
          <span data-help="doc-print" className="inline-flex"><PrintButton /></span>
        </div>
      </div>

      <article className="doc-sheet" aria-label="Form of application for applying fire license">
        <header className="mb-3 text-center leading-snug">
          <p className="font-semibold">APPENDIX-III</p>
          <h1 className="text-[0.9375rem] font-semibold">FORM OF APPLICATION FOR APPLYING FIRE LICENSE</h1>
          <p>(See Section 13)</p>
        </header>

        <DocTable>
          <thead>
            <tr><th className="w-12">S.No</th><th className="w-[45%]">Description</th><th>Particulars</th></tr>
          </thead>
          <tbody>
            {FORM3_ROWS.map((r, i) => (
              <tr key={i} data-row={r.key ?? `heading-${r.sno ?? i}`}>
                <td>{r.sno ?? ""}</td>
                <td className={cx("whitespace-normal", INDENT[r.level], r.sno && "font-medium")}>
                  {r.label}
                  {r.hint && <span className="block text-[0.75rem] text-[var(--doc-soft)]">({r.hint})</span>}
                </td>
                <td className="whitespace-pre-line">{r.key ? values[r.key] : ""}</td>
              </tr>
            ))}
          </tbody>
        </DocTable>

        <section className="doc-avoid-break mt-6 space-y-8">
          <p>Certified that the above particulars furnished are true to the best of my knowledge.</p>
          <div className="flex items-end justify-between gap-6">
            <address className="not-italic leading-relaxed">
              To,<br />
              The Divisional Officer,<br />
              Fire &amp; Rescue Services,<br />
              {values.division ? <>{values.division}.</> : <span className="inline-block w-48 border-b border-[var(--doc-line)]">&nbsp;</span>}
            </address>
            <div className="min-w-48 text-center">
              <div className="h-12 border-b border-[var(--doc-line)]" />
              <p className="mt-1">Signature</p>
              {values.ownerName && <p className="text-[var(--doc-soft)]">{values.ownerName}</p>}
            </div>
          </div>
        </section>
      </article>
    </>
  );
}
