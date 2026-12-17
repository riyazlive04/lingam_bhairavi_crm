/**
 * Compact project estimate beside the owner's Approve / Request changes buttons (owner meeting 17 Dec 2026): the actual
 * cost (materials at buying cost, erection labour, overheads) against the quoted value after discount, the margin, and
 * lines selling under cost or under their floor. Internal only: render it only for cost-visible roles.
 * Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { Calculator } from "lucide-react";
import { cx } from "@/components/ui";
import { SummaryRows } from "@/components/patterns";
import { money0, pct } from "@/lib/format";
import type { OwnerReview } from "@/lib/owner-review";

const link = "font-medium text-brand-700 hover:underline dark:text-brand-300";

export function ApprovalEstimate({ quotationId, review }: { quotationId: number; review: OwnerReview }) {
  const r = review;
  const tone = r.marginPct < 0 ? "text-danger" : r.marginPct < r.minMarginPct ? "text-warning" : "text-success";
  return (
    <div className="rounded-xl border border-line bg-muted/50 p-3" data-help="quote-approval-estimate">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink"><Calculator className="icon-sm text-ink-soft" aria-hidden />Project estimate</p>
        <Link href={`/quotations/${quotationId}?tab=estimate`} className={cx(link, "text-caption")} data-help="quote-approval-open-estimate">Full estimate</Link>
      </div>
      <SummaryRows rows={[
        ["Materials (buying cost)", money0(r.materials)],
        ["Erection labour", money0(r.labour)],
        ["Overheads", money0(r.overheads)],
        ["Actual cost", <span key="c" className="font-semibold">{money0(r.totalCost)}</span>],
        [r.discountPct > 0 ? `Quoted after ${pct(r.discountPct)} discount` : "Quoted value", money0(r.quoted)],
        ["Margin", <span key="m" className={cx("font-semibold", tone)}>{money0(r.profit)} ({pct(r.marginPct)})</span>],
      ]} />
      <p className="mt-2 text-caption text-ink-soft">Before GST. Minimum margin {pct(r.minMarginPct, 0)}, usual owner discount limit {pct(r.ownerLimitPct, 0)}.</p>
      {(r.linesBelowCost > 0 || r.linesBelowFloor > 0 || r.belowProjectFloor) && (
        <ul className="mt-2 space-y-0.5 text-caption font-medium text-danger">
          {r.linesBelowCost > 0 && <li>{r.linesBelowCost} line{r.linesBelowCost === 1 ? "" : "s"} selling below buying cost</li>}
          {r.linesBelowFloor > 0 && <li>{r.linesBelowFloor} line{r.linesBelowFloor === 1 ? "" : "s"} below the item&apos;s minimum price</li>}
          {r.belowProjectFloor && <li>Total below the project&apos;s minimum price</li>}
        </ul>
      )}
    </div>
  );
}
