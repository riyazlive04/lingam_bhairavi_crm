"use client";
/**
 * Negotiation room on the quotation estimate: how far the price can come down before the margin hits the
 * minimum, the break-even price, and a live what-if for the discount the client asks for (nothing is saved).
 * Internal only (cost visible). Maintainer: Sirah Digital.
 */
import { useId, useState } from "react";
import { Button, Field, Input, cx } from "@/components/ui";
import { money0, moneyShort, pct } from "@/lib/format";
import { negotiationRoom, whatIfDiscount, type Estimate } from "@/lib/estimate";

type Tone = "good" | "warn" | "bad";
const toneOf = (margin: number, min: number): Tone => (margin < 0 ? "bad" : margin < min ? "warn" : "good");
const TEXT: Record<Tone, string> = { good: "text-success", warn: "text-warning", bad: "text-danger" };
const DOT: Record<Tone, string> = { good: "bg-success", warn: "bg-warning", bad: "bg-danger" };

export function NegotiationRoom({ estimate, minMarginPct }: { estimate: Estimate; minMarginPct: number }) {
  const room = negotiationRoom(estimate, minMarginPct);
  const [raw, setRaw] = useState("");
  const id = useId();
  const extra = Math.min(100, Math.max(0, Number(raw) || 0));
  const w = whatIfDiscount(estimate, extra);
  const asking = extra > 0;
  const nowTone = toneOf(estimate.marginPct, minMarginPct);
  const ifTone = toneOf(w.marginPct, minMarginPct);

  // meter scale: always shows 0 and the minimum, with room either side
  const values = [estimate.marginPct, minMarginPct, 0, ...(asking ? [w.marginPct] : [])];
  const lo = Math.max(-50, Math.floor(Math.min(...values) / 5) * 5);
  const hi = Math.min(100, Math.max(30, Math.ceil((Math.max(...values) + 5) / 5) * 5));
  const pos = (v: number) => `${((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 100}%`;
  const zeroAt = ((0 - lo) / (hi - lo)) * 100;
  const minAt = ((Math.min(hi, Math.max(lo, minMarginPct)) - lo) / (hi - lo)) * 100;

  const verdict = !asking ? null
    : ifTone === "good" ? `You can accept this and still keep your ${pct(minMarginPct, 0)} minimum.`
      : ifTone === "warn" ? `Below your ${pct(minMarginPct, 0)} minimum. You still make money, but it needs the owner's approval.`
        : "You would lose money on this job at that price.";

  return (
    <div className="space-y-5">
      {/* meter: margin now vs minimum (and the what-if) */}
      <div data-help="quote-margin-meter">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-ink">Margin now <span className={cx("font-display text-heading font-bold", TEXT[nowTone])}>{pct(estimate.marginPct)}</span></p>
          <p className="text-caption text-ink-soft">
            {room.belowMinimum
              ? <span className="font-medium text-danger">{pct(-room.headroomPts)} under your minimum</span>
              : <>{pct(room.headroomPts)} above your {pct(minMarginPct, 0)} minimum</>}
          </p>
        </div>
        <div role="img" className="relative pb-6 pt-1"
          aria-label={`Margin now ${pct(estimate.marginPct)}. Minimum ${pct(minMarginPct, 0)}.${asking ? ` After ${pct(extra)} off: ${pct(w.marginPct)}.` : ""}`}>
          <div className="relative h-3 overflow-hidden rounded-full ring-1 ring-inset ring-line">
            <div className="absolute inset-y-0 left-0 bg-danger-soft" style={{ width: `${zeroAt}%` }} />
            <div className="absolute inset-y-0 bg-warning-soft" style={{ left: `${zeroAt}%`, width: `${Math.max(0, minAt - zeroAt)}%` }} />
            <div className="absolute inset-y-0 right-0 bg-success-soft" style={{ left: `${minAt}%` }} />
          </div>
          {/* minimum margin line */}
          <div className="absolute top-0 h-5 w-0.5 -translate-x-1/2 bg-ink-soft" style={{ left: `${minAt}%` }} aria-hidden />
          {/* what-if marker */}
          {asking && (
            <div className={cx("absolute top-[-2px] h-5 w-5 -translate-x-1/2 rotate-45 rounded-sm border-2 border-surface shadow-sm", DOT[ifTone])} style={{ left: pos(w.marginPct) }} aria-hidden />
          )}
          {/* now marker */}
          <div className={cx("absolute top-[-2px] h-5 w-5 -translate-x-1/2 rounded-full border-2 border-surface shadow-sm", DOT[nowTone])} style={{ left: pos(estimate.marginPct) }} aria-hidden />
          {/* scale */}
          <div className="absolute inset-x-0 bottom-0 text-caption tabular-nums text-ink-faint" aria-hidden>
            <span className="absolute left-0">{lo}%</span>
            {lo < 0 && zeroAt > 12 && zeroAt < 88 && Math.abs(zeroAt - minAt) > 12 && <span className="absolute -translate-x-1/2" style={{ left: `${zeroAt}%` }}>0%</span>}
            {minAt > 12 && minAt < 88 && <span className="absolute -translate-x-1/2 font-medium text-ink-soft" style={{ left: `${minAt}%` }}>min {minMarginPct}%</span>}
            <span className="absolute right-0">{hi}%</span>
          </div>
        </div>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-soft">
          <li className="inline-flex items-center gap-1.5"><span className={cx("h-2.5 w-2.5 rounded-full", DOT[nowTone])} aria-hidden />Now</li>
          {asking && <li className="inline-flex items-center gap-1.5"><span className={cx("h-2.5 w-2.5 rotate-45 rounded-[2px]", DOT[ifTone])} aria-hidden />After {pct(extra)} off</li>}
          <li className="inline-flex items-center gap-1.5"><span className="h-3 w-0.5 bg-ink-soft" aria-hidden />Your minimum</li>
        </ul>
      </div>

      {/* the three numbers that decide the negotiation */}
      <dl className="grid gap-3 sm:grid-cols-3" data-help="quote-negotiation-limits">
        <Limit label="Lowest price you can accept" value={room.minPrice != null ? moneyShort(room.minPrice) : "Not reachable"}
          hint={room.minPrice != null ? `${money0(room.minPrice)} before GST, keeps ${pct(minMarginPct, 0)}` : "Costs are too high for this margin"} strong />
        <Limit label="Most discount you can give" value={pct(room.maxDiscountPct)}
          hint={room.maxDiscountAmount > 0 ? `${money0(room.maxDiscountAmount)} off today's price` : "No room left at this price"} tone={room.maxDiscountPct > 0 ? undefined : "bad"} />
        <Limit label="Break-even price" value={room.breakEven != null ? moneyShort(room.breakEven) : "-"}
          hint="Price at 0% margin. Below this you lose money." />
      </dl>

      {/* what-if */}
      <div className="rounded-xl border border-line bg-muted/50 p-3 sm:p-4" data-help="quote-what-if">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Client asks for a discount of (%)" className="sm:w-56">
            <Input id={`${id}-d`} type="number" inputMode="decimal" min={0} max={100} step="0.5" placeholder="0" value={raw}
              onChange={(e) => setRaw(e.target.value)} className="text-right" data-help="quote-what-if-input" />
          </Field>
          <div className="flex flex-wrap gap-2">
            {[2, 5, 10].map((d) => (
              <Button key={d} type="button" variant="secondary" onClick={() => setRaw(String(d))} aria-pressed={extra === d}>{d}%</Button>
            ))}
            {room.maxDiscountPct > 0 && (
              <Button type="button" variant="secondary" onClick={() => setRaw(String(Math.floor(room.maxDiscountPct * 10) / 10))}>Max</Button>
            )}
            {asking && <Button type="button" variant="ghost" onClick={() => setRaw("")}>Clear</Button>}
          </div>
        </div>
        <div aria-live="polite" className="mt-3 text-sm">
          {asking ? (
            <>
              <p className="text-ink">
                New price <span className="font-semibold tabular-nums">{money0(w.price)}</span> before GST.
                Profit <span className="font-semibold tabular-nums">{money0(w.profit)}</span>.
                Margin <span className={cx("font-semibold tabular-nums", TEXT[ifTone])}>{pct(w.marginPct)}</span>.
              </p>
              <p className={cx("mt-1 font-medium", TEXT[ifTone])}>{verdict}</p>
              <p className="mt-1 text-caption text-ink-soft">Total discount on the quote would be {pct(w.totalDiscountPct)}. Nothing is saved; this is only a what-if.</p>
            </>
          ) : (
            <p className="text-ink-soft">Type the discount the client wants to see the new margin straight away. Nothing is saved.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Limit({ label, value, hint, strong, tone }: { label: string; value: string; hint: string; strong?: boolean; tone?: "bad" }) {
  return (
    <div className={cx("rounded-xl border p-3", strong ? "border-brand-200 bg-brand-50 dark:border-brand-800 dark:bg-brand-950/40" : "border-line bg-surface")}>
      <dt className="text-caption font-medium text-ink-soft">{label}</dt>
      <dd className={cx("mt-0.5 font-display text-heading font-bold tabular-nums", tone === "bad" ? "text-danger" : "text-ink")}>{value}</dd>
      <dd className="mt-0.5 text-caption text-ink-soft">{hint}</dd>
    </div>
  );
}
