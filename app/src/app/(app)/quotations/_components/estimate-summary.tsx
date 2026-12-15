/**
 * Compact project estimate for the quotation page side column: total cost, margin and how much discount is left
 * before the minimum margin. Links to the Estimate tab. Internal only (cost visible). Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { Calculator } from "lucide-react";
import { getDb } from "@/db";
import { cx } from "@/components/ui";
import { ProgressBar, SectionCard, SummaryRows } from "@/components/patterns";
import { money0, pct } from "@/lib/format";
import { computeEstimate, getEstimateSettings, negotiationRoom } from "@/lib/estimate";
import type { QuoteLineInput } from "@/lib/pricing";

const link = "font-medium text-brand-700 hover:underline dark:text-brand-300";

export async function EstimateSummaryCard({ quotationId, lines, discountPct, minMarginPct }: {
  quotationId: number; lines: QuoteLineInput[]; discountPct: number; minMarginPct: number;
}) {
  const settings = await getEstimateSettings(await getDb());
  const est = computeEstimate(lines, discountPct, settings);
  if (est.quoted <= 0) return null;
  const room = negotiationRoom(est, minMarginPct);
  const tone = est.marginPct < 0 ? "danger" : est.marginPct < minMarginPct ? "warning" : "success";
  return (
    <SectionCard title="Project estimate" icon={Calculator} dataHelp="quote-estimate-summary"
      actions={<Link href={`/quotations/${quotationId}?tab=estimate`} className={cx(link, "text-sm")} data-help="quote-open-estimate">Open</Link>}>
      <SummaryRows rows={[
        ["Total estimated cost", money0(est.totalCost)],
        ["Estimated profit", <span key="p" className={est.profit < 0 ? "text-danger" : undefined}>{money0(est.profit)}</span>],
      ]} />
      <div className="mt-3">
        <ProgressBar value={Math.max(0, est.marginPct)} max={Math.max(30, minMarginPct * 2, est.marginPct)} tone={tone} showValue={false}
          caption={`Margin ${pct(est.marginPct)} · minimum ${pct(minMarginPct, 0)}`} label="Estimated margin" />
      </div>
      <p className={cx("mt-3 text-sm", room.maxDiscountPct > 0 ? "text-ink" : "font-medium text-danger")}>
        {room.maxDiscountPct > 0
          ? <>You can give up to <span className="font-semibold">{pct(room.maxDiscountPct)}</span> more discount ({money0(room.maxDiscountAmount)}) and keep your minimum.</>
          : "No more discount: the margin is already at or under your minimum."}
      </p>
    </SectionCard>
  );
}
