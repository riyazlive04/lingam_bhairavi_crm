/**
 * Quotation "Estimate" tab: project estimate (what the job will cost us), negotiation room, re-check of today's
 * prices with its history, and estimated vs actual once won. Internal only (cost visible).
 * Client review 30 Nov 2026, topic 11. Maintainer: Sirah Digital.
 */
import type { ReactNode } from "react";
import { Calculator, History, Handshake, RefreshCw } from "lucide-react";
import { getDb } from "@/db";
import type { quotationLines } from "@/db/schema";
import { cx } from "@/components/ui";
import { Callout, ConfirmButton, ResponsiveTable, SectionCard, StatusPill, SummaryRows, StatusTimeline, type Column } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { fmtDate, fmtDateTime, money, money0, moneyShort, pct, qty } from "@/lib/format";
import { computeEstimate, detailChanged, getEstimateSettings, movers, priceCheckHeadline, type PriceCheckDetail } from "@/lib/estimate";
import { loadPriceChecks, vendorNameMap } from "@/lib/estimate-data";
import { isEditableStatus } from "@/lib/quotations";
import { applyPriceCheck, recheckPrices } from "../estimate-actions";
import { NegotiationRoom } from "./negotiation-room";
import { EstimateVsActualCard } from "./estimate-vs-actual";

type Line = typeof quotationLines.$inferSelect;

export async function EstimateSection({ quotationId, status, discountPct, lines, minMarginPct, writable }: {
  quotationId: number; status: string; discountPct: number; lines: Line[]; minMarginPct: number; writable: boolean;
}) {
  const db = await getDb();
  const [settings, checks] = await Promise.all([getEstimateSettings(db), loadPriceChecks(db, quotationId)]);
  const est = computeEstimate(lines, discountPct, settings);
  const latest = checks[0];
  const vendorName = await vendorNameMap(db, latest ? latest.details.flatMap((d) => [d.oldVendorId, d.newVendorId]) : []);
  const editable = isEditableStatus(status);
  const canCheck = writable && editable && lines.some((l) => l.itemId != null && l.qty > 0);
  const canApply = canCheck && latest && !latest.applied;

  return (
    <div className="space-y-4">
      {status === "won" && <EstimateVsActualCard quotationId={quotationId} />}

      {/* ------------------------------------------------------------ the estimate */}
      <SectionCard title="Project estimate" icon={Calculator} dataHelp="quote-estimate"
        description="What this job will cost us, before GST. Internal only. Never printed or sent.">
        {est.quoted > 0 ? (
          <div className="grid gap-5 lg:grid-cols-2">
            <div>
              <p className="text-body text-ink">
                This <span className="font-semibold">{moneyShort(est.quoted)}</span> job will cost us about{" "}
                <span className="font-semibold">{moneyShort(est.totalCost)}</span>, leaving{" "}
                <span className={cx("font-semibold", est.profit < 0 ? "text-danger" : "text-success")}>{moneyShort(est.profit)}</span> profit.
              </p>
              <p className={cx("mt-2 font-display text-display font-bold tabular-nums", est.marginPct < 0 ? "text-danger" : est.marginPct < minMarginPct ? "text-warning" : "text-success")}>
                {pct(est.marginPct)} <span className="text-sm font-medium text-ink-soft">margin</span>
              </p>
            </div>
            <div data-help="quote-estimate-breakdown">
              <SummaryRows rows={[
                ["Materials (quantity × cost)", money(est.materials)],
                [`Labour and erection (${est.labourPct}% of ${money0(est.erection)} erection)`, money(est.labour)],
                [`Transport and overheads (${est.overheadPct}% of quoted)`, money(est.overheads)],
              ]} />
              <Total label="Total estimated cost" value={money(est.totalCost)} />
              <SummaryRows className="mt-3" rows={[
                [est.discount > 0 ? `Quoted value (after ${pct(est.discountPct)} discount, before GST)` : "Quoted value (before GST)", money(est.quoted)],
              ]} />
              <Total label={`Estimated profit (${pct(est.marginPct)})`} value={money(est.profit)} tone={est.profit < 0 ? "bad" : "good"} />
              <p className="mt-3 text-caption text-ink-soft">Labour and overhead rates come from Settings, Pricing defaults.</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-soft">Add priced lines to see the estimate.</p>
        )}
      </SectionCard>

      {/* ------------------------------------------------------------ negotiation room */}
      {est.quoted > 0 && editable && (
        <SectionCard title="How far you can negotiate" icon={Handshake} dataHelp="quote-negotiation"
          description={`Based on your ${pct(minMarginPct, 0)} minimum margin from Settings.`}>
          <NegotiationRoom estimate={est} minMarginPct={minMarginPct} />
        </SectionCard>
      )}

      {/* ------------------------------------------------------------ re-check today's prices */}
      <SectionCard id="price-check" title="Today's prices" icon={RefreshCw} dataHelp="quote-price-check"
        description="Compare the costs on this quotation with the latest purchase prices. Selling prices are never changed."
        actions={canCheck && (
          <form action={recheckPrices}>
            <input type="hidden" name="id" value={quotationId} />
            <SubmitButton variant="secondary" size="sm" pendingText="Checking…" data-help="quote-recheck-prices">
              <RefreshCw className="icon-sm" aria-hidden /> Re-check today&apos;s prices
            </SubmitButton>
          </form>
        )}>
        {latest ? (
          <LatestCheck check={latest} vendorName={vendorName} quotationId={quotationId} canApply={!!canApply} />
        ) : (
          <p className="text-sm text-ink-soft">
            {canCheck
              ? "Not checked yet. When the customer comes back after a few weeks, re-check before you agree a price. Pipe prices move the most."
              : editable ? "Not checked yet." : "Prices can be re-checked while the quotation is a draft, sent or in negotiation."}
          </p>
        )}
      </SectionCard>

      {checks.length > 0 && (
        <SectionCard title="Price re-check history" icon={History} count={checks.length} dataHelp="quote-price-check-history">
          <StatusTimeline items={checks.map((c) => {
            const down = c.marginPctAfter < c.marginPctBefore - 0.005;
            const costDiff = c.costAfter - c.costBefore;
            return {
              id: c.id,
              title: <>Margin {pct(c.marginPctBefore)} to {pct(c.marginPctAfter)}{c.applied && <span className="ml-2 inline-block align-middle"><StatusPill semantic="success" label="Applied" noDot /></span>}</>,
              at: fmtDateTime(c.createdAt),
              by: c.userName ?? undefined,
              semantic: down ? "warning" : Math.abs(costDiff) < 0.5 ? "neutral" : "success",
              body: <p className="text-caption">Cost {money0(c.costBefore)} to {money0(c.costAfter)} ({costDiff >= 0 ? "up" : "down"} {money0(Math.abs(costDiff))}) · {movers(c.details).length} item{movers(c.details).length === 1 ? "" : "s"} moved</p>,
            };
          })} />
        </SectionCard>
      )}

    </div>
  );
}

// ------------------------------------------------------------------------------------------------ latest check
function LatestCheck({ check, vendorName, quotationId, canApply }: {
  check: Awaited<ReturnType<typeof loadPriceChecks>>[number]; vendorName: Map<number, string>; quotationId: number; canApply: boolean;
}) {
  const moved = movers(check.details);
  const datedOnly = check.details.filter((d) => !moved.includes(d) && detailChanged(d)).length;
  const unchanged = check.details.length - moved.length - datedOnly;
  const headline = priceCheckHeadline(check.details, check.marginPctBefore, check.marginPctAfter);
  const worse = check.marginPctAfter < check.marginPctBefore - 0.005;
  const biggest = moved.length ? Math.max(...moved.map((d) => Math.abs(d.impact))) : 0;
  const vName = (id: number | null) => (id != null ? vendorName.get(id) ?? null : null);
  const meta = (rate: number, date: string | null, vendor: string | null) => (
    <>
      <span className="font-medium tabular-nums text-ink">{money(rate)}</span>
      <span className="block text-caption text-ink-soft">{[date ? fmtDate(date) : "No date", vendor].filter(Boolean).join(" · ")}</span>
    </>
  );
  const cols: Column<PriceCheckDetail>[] = [
    { key: "item", header: "Item", card: "title", className: "max-w-72 whitespace-normal",
      cell: (d) => <><div className="font-medium">{d.label}</div><div className="text-caption font-normal text-ink-soft">{d.description}</div></> },
    { key: "qty", header: "Qty", align: "right", nowrap: true, priority: 3, cell: (d) => qty(d.qty) },
    { key: "old", header: "Cost on quote", align: "right", nowrap: true, cell: (d) => meta(d.oldRate, d.oldDate, vName(d.oldVendorId)) },
    { key: "new", header: "Cost today", align: "right", nowrap: true, cell: (d) => meta(d.newRate, d.newDate, vName(d.newVendorId)) },
    { key: "change", header: "Change", align: "right", card: "badge", nowrap: true,
      cell: (d) => <StatusPill semantic={d.changePct > 0 ? "danger" : "success"} label={`${d.changePct > 0 ? "Up" : "Down"} ${pct(Math.abs(d.changePct))}`} noDot /> },
    { key: "impact", header: "Effect on cost", align: "right", card: "amount", nowrap: true,
      cell: (d) => <span className={cx("font-medium tabular-nums", d.impact > 0 ? "text-danger" : "text-success")}>{d.impact > 0 ? "+" : "-"}{money0(Math.abs(d.impact))}</span> },
  ];

  return (
    <div className="space-y-4">
      <Callout tone={worse ? "warning" : moved.length ? "success" : "info"} title={headline}
        action={canApply && (
          <form action={applyPriceCheck}>
            <input type="hidden" name="id" value={quotationId} />
            <input type="hidden" name="checkId" value={check.id} />
            <ConfirmButton variant="primary" size="sm" stacked pendingText="Updating…" confirmLabel="Yes, update costs" data-help="quote-apply-prices"
              confirm="Put today's costs on this quotation? Selling prices stay the same. If the margin drops under the minimum, the quotation needs approval again.">
              Update quote costs to today&apos;s prices
            </ConfirmButton>
          </form>
        )}>
        Checked {fmtDateTime(check.createdAt)}{check.userName ? ` by ${check.userName}` : ""}.
        Total cost {money0(check.costBefore)} to {money0(check.costAfter)}.
        {check.applied ? " These costs are now on the quotation." : ""}
      </Callout>

      <SummaryRows rows={[
        ["Margin on the quote's costs", pct(check.marginPctBefore)],
        ["Margin at today's costs", <span key="m" className={worse ? "text-danger" : "text-success"}>{pct(check.marginPctAfter)}</span>],
      ] as [ReactNode, ReactNode][]} />

      {moved.length > 0 ? (
        <div data-help="quote-price-check-lines">
          <ResponsiveTable rows={moved} columns={cols} rowKey={(d) => d.lineId} caption="Items whose cost changed, biggest effect first"
            rowClassName={(d) => (Math.abs(d.impact) === biggest && biggest > 0 ? (d.impact > 0 ? "bg-danger-soft" : "bg-success-soft") : undefined)} />
        </div>
      ) : (
        <p className="text-sm text-ink-soft">No item cost has changed since this quotation was priced.</p>
      )}
      <p className="text-caption text-ink-soft">
        {check.details.length} item line{check.details.length === 1 ? "" : "s"} checked
        {moved.length ? `, ${moved.length} changed in price` : ""}{datedOnly ? `, ${datedOnly} with a newer date at the same price` : ""}
        {unchanged ? `, ${unchanged} unchanged` : ""}. Free-text lines are not checked.
      </p>
    </div>
  );
}

function Total({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className={cx("mt-2 flex items-baseline justify-between gap-3 border-t border-line pt-2 text-sm font-semibold",
      tone === "good" ? "text-success" : tone === "bad" ? "text-danger" : "text-ink")}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
