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
import { fmtDate, money, money0, pct, qty } from "@/lib/format";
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

export type SupplierLine = {
  id: number; description: string; qty: number; uom: string;
  costRate: number; costDate: string | null; costSource: string | null; vendor: string | null;
  supplyRate: number; erectionRate: number;
  /** latest purchase rate from each vendor for this item (newest first, up to 3) */
  otherVendors?: { vendor: string; rate: number; date: string }[];
};

const SOURCE_LABEL: Record<string, string> = { po: "PO", bill: "purchase bill", purchase: "purchase bill", manual: "typed", list: "list price" };

/** Owner's line-by-line view while approving: supplier and buying price against the selling price, per line. */
export function ApprovalLines({ lines }: { lines: SupplierLine[] }) {
  if (!lines.length) return null;
  const noCost = lines.filter((l) => !(l.costRate > 0)).length;
  return (
    <details open className="rounded-xl border border-line bg-surface p-3" data-help="quote-approval-lines">
      <summary className="cursor-pointer text-sm font-semibold text-ink">Vendor rate, line by line ({lines.length})</summary>
      {noCost > 0 && <p className="mt-1 text-caption text-warning">{noCost} line{noCost === 1 ? " has" : "s have"} no vendor rate yet.</p>}
      <ul className="mt-2 divide-y divide-line">
        {lines.map((l) => {
          const m = l.supplyRate > 0 && l.costRate > 0 ? ((l.supplyRate - l.costRate) / l.supplyRate) * 100 : null;
          const tone = m == null ? "text-ink-soft" : m < 0 ? "text-danger" : m < 10 ? "text-warning" : "text-success";
          return (
            <li key={l.id} className="py-1.5 text-caption">
              <p className="line-clamp-2 font-medium text-ink">{l.description}</p>
              <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-ink-soft">
                <span>{qty(l.qty)} {l.uom}</span>
                <span>Vendor rate <b className="text-ink">{l.costRate > 0 ? money(l.costRate) : "not set"}</b>{l.costRate > 0 && (l.vendor || l.costDate) ? ` (${[l.vendor, l.costDate ? fmtDate(l.costDate) : null, l.costSource ? SOURCE_LABEL[l.costSource] ?? l.costSource : null].filter(Boolean).join(", ")})` : ""}</span>
                <span>Our rate <b className="text-ink">{money(l.supplyRate)}</b>{l.erectionRate > 0 ? ` + erection ${money(l.erectionRate)}` : ""}</span>
                <span className={cx("font-semibold", tone)}>{m == null ? "Margin -" : `Margin ${pct(m)}`}</span>
              </p>
              {l.otherVendors && l.otherVendors.length > 0 && (
                <p className="mt-0.5 text-ink-soft">Other vendors: {l.otherVendors.map((o) => `${o.vendor} ${money(o.rate)} (${fmtDate(o.date)})`).join("; ")}</p>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
