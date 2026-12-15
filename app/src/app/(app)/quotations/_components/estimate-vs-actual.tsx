/**
 * "Estimated vs actual" card: the cost and margin we expected when the quotation was won, against what the job
 * actually cost (project: rule 5, orders: rule 17). Used on the quotation page and on the project page.
 * Internal only: render it only when the viewer can see cost. Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { eq } from "drizzle-orm";
import { Scale } from "lucide-react";
import { getDb } from "@/db";
import { quotations } from "@/db/schema";
import { cx } from "@/components/ui";
import { SectionCard, StatusPill } from "@/components/patterns";
import { money0, pct } from "@/lib/format";
import { marginGap } from "@/lib/estimate";
import { actualsForQuotations, estimatesForQuotations } from "@/lib/estimate-data";

const link = "font-medium text-brand-700 hover:underline dark:text-brand-300";

export async function EstimateVsActualCard({ quotationId, showQuoteLink = false }: { quotationId: number; showQuoteLink?: boolean }) {
  const db = await getDb();
  const [q] = await db.select({ id: quotations.id, number: quotations.number, discountPct: quotations.discountPct, status: quotations.status })
    .from(quotations).where(eq(quotations.id, quotationId));
  if (!q) return null;
  const [estimates, actuals] = await Promise.all([estimatesForQuotations(db, [q]), actualsForQuotations(db, [q.id])]);
  const est = estimates.get(q.id)!;
  const act = actuals.get(q.id) ?? null;
  const gap = act?.hasActual ? marginGap(est.marginPct, act.marginPct) : null;

  return (
    <SectionCard title="Estimated vs actual" icon={Scale} dataHelp="quote-estimate-vs-actual"
      description={act
        ? act.kind === "project"
          ? <>Actual is the project cost so far: materials issued to site less returns, plus approved expenses{act.final ? "" : ". It is final once the project is closed"}.</>
          : <>Actual is invoiced value less credit notes, against the cost of goods delivered{act.final ? "" : ". It is final once everything is delivered and billed"}.</>
        : "Shows once the won quotation has a sales order or a project."}
      actions={showQuoteLink ? <Link href={`/quotations/${q.id}?tab=estimate`} className={cx(link, "text-sm")}>{q.number}</Link> : undefined}
      empty={!act && (q.status === "won" ? "No sales order or project is linked to this quotation yet." : "This quotation has not been won yet.")}>
      {act && (
        <div className="space-y-3">
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-72 text-sm">
              <caption className="sr-only">Estimated against actual cost and margin</caption>
              <thead>
                <tr className="text-caption text-ink-soft">
                  <th scope="col" className="px-1 pb-1.5 text-left font-medium"><span className="sr-only">Measure</span></th>
                  <th scope="col" className="px-1 pb-1.5 text-right font-medium">Estimated</th>
                  <th scope="col" className="px-1 pb-1.5 text-right font-medium">Actual{act.final ? "" : " so far"}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                <Row label={act.kind === "project" ? "Contract value" : "Sales value"} a={money0(est.quoted)} b={money0(act.value)} />
                <Row label="Cost" a={money0(est.totalCost)} b={act.hasActual || act.kind === "project" ? money0(act.cost) : "-"} />
                <Row label="Profit" a={money0(est.profit)} b={act.hasActual ? money0(act.profit) : "-"} />
                <tr className="border-t border-line font-semibold">
                  <th scope="row" className="px-1 pt-2 text-left text-ink">Margin</th>
                  <td className="px-1 pt-2 text-right text-ink">{pct(est.marginPct)}</td>
                  <td className={cx("px-1 pt-2 text-right", !act.hasActual ? "text-ink-faint" : act.marginPct < 0 ? "text-danger" : act.marginPct < est.marginPct ? "text-warning" : "text-success")}>
                    {act.hasActual ? pct(act.marginPct) : "Nothing booked yet"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {gap != null && (
            <p className={cx("text-sm font-medium", gap < 0 ? "text-danger" : "text-success")}>
              {gap < 0 ? `${pct(-gap)} points below the estimate` : gap > 0 ? `${pct(gap)} points better than the estimate` : "Exactly on the estimate"}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-caption text-ink-soft">
            <StatusPill status={act.status} />
            {act.refs.map((r) => <Link key={r.href} href={r.href} className={link}>{r.label}</Link>)}
          </div>
        </div>
      )}
    </SectionCard>
  );
}

function Row({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <tr>
      <th scope="row" className="px-1 py-1 text-left font-normal text-ink-soft">{label}</th>
      <td className="px-1 py-1 text-right text-ink">{a}</td>
      <td className="px-1 py-1 text-right text-ink">{b}</td>
    </tr>
  );
}
