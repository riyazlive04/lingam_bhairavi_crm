/**
 * v5 discount and negotiation card on the quotation page (Quotation Reference Pack, pages 5 to 7).
 * Server component: plain forms posting to ../pricing-actions. Floor and cost figures are passed in ONLY for
 * buying-cost roles (`numbers` is null for everyone else, so nothing reaches the HTML). Maintainer: Sirah Digital.
 */
import { BadgePercent } from "lucide-react";
import { Field, Input, Textarea } from "@/components/ui";
import { Callout, SectionCard, StatusPill, SummaryRows, type StatusSemantic } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { fmtDateTime, money, pct } from "@/lib/format";
import { TIER_LABEL, tierCovers, type DiscountTier, type FloorCheck } from "@/lib/price-controls";
import type { DiscountTiers } from "@/lib/pricing";
import { approveDiscount, rejectDiscount, requestDiscount, setProjectFloorInputs, withdrawDiscount } from "../pricing-actions";
import { checkDiscountApproval } from "../owner-review-actions";
import { OwnerConfirmGuard } from "./owner-confirm-guard";

export type NegotiationRow = {
  id: number; discountPct: number; proposedPrice: number | null; reason: string | null; customerRequest: string | null;
  paymentTerms: string | null; requestedBy: number | null; requestedByName: string | null; approverName: string | null;
  approverTier: string | null; status: string; decisionNote: string | null; createdAt: Date; decidedAt: Date | null;
};

const STATUS: Record<string, { label: string; semantic: StatusSemantic }> = {
  pending: { label: "Waiting for approval", semantic: "warning" },
  approved: { label: "Approved", semantic: "success" },
  auto: { label: "Within own limit", semantic: "success" },
  rejected: { label: "Rejected", semantic: "danger" },
  withdrawn: { label: "Withdrawn", semantic: "neutral" },
};
const asTier = (t: string | null): DiscountTier => (t === "owner" ? "owner" : t === "operations" ? "operations" : "sales");

export function NegotiationCard(props: {
  quotationId: number;
  rows: NegotiationRow[];
  discountPct: number;
  /** issued to the customer: an approval waits for Revise */
  locked: boolean;
  /** draft / sent / negotiation */
  open: boolean;
  canRequest: boolean;
  userId: number;
  isAdmin: boolean;
  myTier: DiscountTier | null;
  tiers: DiscountTiers;
  salesDiscountEnabled: boolean;
  floorOk: boolean;
  floorReasons: string[];
  /** cost figures: only for buying-cost roles */
  numbers: (FloorCheck & { targetMarginPct: number; fixedOverhead: number }) | null;
  /** the quotation's own target margin (null = policy default); owner form only */
  quoteTargetMarginPct?: number | null;
}) {
  const { quotationId, rows, myTier, tiers } = props;
  const pending = rows.find((r) => r.status === "pending");
  const ownLimit = myTier === "sales" ? (props.salesDiscountEnabled ? tiers.sales : 0) : myTier ? tiers[myTier] : 0;
  const n = props.numbers;

  return (
    <div data-help="quote-negotiation">
      <SectionCard id="negotiation" title="Discount and negotiation" icon={BadgePercent} count={rows.length || undefined}
        description={`Up to ${tiers.sales}% sales${props.salesDiscountEnabled ? "" : " (switched off)"}, ${tiers.operations}% operations, ${tiers.owner}% owner. More than that goes to the owner, who decides.`}>
        <div className="space-y-4">
          {props.floorOk ? (
            <Callout tone="success" title="Price is within the allowed minimum">
              {props.discountPct > 0 ? `Current discount ${pct(props.discountPct)}.` : "No discount on this quotation."}
            </Callout>
          ) : (
            <Callout tone="warning" title="Below the minimum allowed price">
              {props.floorReasons.join(". ")}. It needs the owner&apos;s approval before it is sent, emailed or won. The owner can approve it as it is or ask for a scope change.
            </Callout>
          )}

          {n && (
            <div data-help="quote-floor-numbers">
              <p className="mb-1 text-caption font-medium text-ink-soft">Internal only. Never shown to sales or printed.</p>
              <SummaryRows rows={[
                ["Price before discount", money(n.initialPrice)],
                ["Price after discount", money(n.finalPrice)],
                ["Fully loaded cost", `${money(n.fullyLoadedCost)}${n.fixedOverhead > 0 ? ` (incl. ${money(n.fixedOverhead)} overhead)` : ""}`],
                [`Project floor (${pct(n.targetMarginPct, 0)} target margin)`, n.projectFloor != null ? money(Math.ceil(n.projectFloor)) : "-"],
                ["Sum of line floors", n.sumLineFloors > 0 ? money(n.sumLineFloors) : "No line floors"],
                ["Most discount allowed", pct(n.maxDiscountPct)],
                ["Profit after overhead", <span key="p" className={n.profit < 0 ? "text-danger" : undefined}>{money(n.profit)} ({pct(n.marginPct)})</span>],
              ]} />
              {props.isAdmin && props.open && (
                <form action={setProjectFloorInputs} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" data-help="quote-floor-inputs">
                  <input type="hidden" name="id" value={quotationId} />
                  <Field label="Overhead and risk (₹)">
                    <Input type="number" name="fixedOverheadAmount" min={0} step="1" required inputMode="decimal" className="text-right" defaultValue={n.fixedOverhead} />
                  </Field>
                  <Field label="Target margin (%)" hint="Blank = policy default">
                    <Input type="number" name="targetMarginPct" min={0} max={90} step="0.1" inputMode="decimal" className="text-right" defaultValue={props.quoteTargetMarginPct ?? ""} />
                  </Field>
                  <SubmitButton variant="secondary" size="sm" pendingText="Saving…">Save</SubmitButton>
                </form>
              )}
            </div>
          )}

          {rows.length > 0 && (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {rows.map((r) => {
                const st = STATUS[r.status] ?? { label: r.status, semantic: "neutral" as StatusSemantic };
                const canDecide = r.status === "pending" && myTier !== "sales" && tierCovers(myTier, asTier(r.approverTier));
                const canWithdraw = r.status === "pending" && (r.requestedBy === props.userId || props.isAdmin);
                return (
                  <li key={r.id} className="space-y-2 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-ink">{pct(r.discountPct)} off{r.proposedPrice != null && <span className="font-normal text-ink-soft"> · {money(r.proposedPrice)} before GST</span>}</p>
                      <StatusPill semantic={st.semantic} label={st.label} noDot />
                    </div>
                    <p className="text-caption text-ink-soft">
                      {r.requestedByName ?? "Someone"} · {fmtDateTime(r.createdAt)}
                      {r.status === "pending" && ` · needs ${TIER_LABEL[asTier(r.approverTier)].toLowerCase()} approval`}
                      {r.decidedAt && r.status !== "pending" && r.status !== "auto" && ` · ${st.label.toLowerCase()} by ${r.approverName ?? "-"} ${fmtDateTime(r.decidedAt)}`}
                    </p>
                    {r.customerRequest && <p className="text-ink"><span className="text-ink-soft">Customer asked: </span>{r.customerRequest}</p>}
                    {r.reason && <p className="text-ink"><span className="text-ink-soft">Reason: </span>{r.reason}</p>}
                    {r.paymentTerms && <p className="text-ink"><span className="text-ink-soft">Payment terms: </span>{r.paymentTerms}</p>}
                    {r.decisionNote && r.status !== "auto" && <p className="text-ink"><span className="text-ink-soft">Note: </span>{r.decisionNote}</p>}
                    {canDecide && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <form action={approveDiscount} className="space-y-2">
                          <input type="hidden" name="id" value={quotationId} />
                          <input type="hidden" name="negotiationId" value={r.id} />
                          {props.isAdmin && <OwnerConfirmGuard check={checkDiscountApproval} />}
                          <Field label="Approval note" hint="Optional"><Textarea name="note" rows={2} maxLength={1000} className="min-h-16" /></Field>
                          <SubmitButton className="w-full" pendingText="Approving…" data-help="quote-discount-approve">Approve {pct(r.discountPct)}</SubmitButton>
                        </form>
                        <form action={rejectDiscount} className="space-y-2">
                          <input type="hidden" name="id" value={quotationId} />
                          <input type="hidden" name="negotiationId" value={r.id} />
                          <Field label="Why not?" required><Textarea name="note" rows={2} required minLength={2} maxLength={1000} className="min-h-16" /></Field>
                          <SubmitButton variant="danger" className="w-full" pendingText="Saving…" data-help="quote-discount-reject">Reject</SubmitButton>
                        </form>
                      </div>
                    )}
                    {canWithdraw && !canDecide && (
                      <form action={withdrawDiscount}>
                        <input type="hidden" name="id" value={quotationId} />
                        <input type="hidden" name="negotiationId" value={r.id} />
                        <SubmitButton variant="ghost" size="sm" pendingText="Withdrawing…">Withdraw request</SubmitButton>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {props.canRequest && props.open && !pending && (
            <form action={requestDiscount} className="space-y-3 rounded-xl border border-line bg-muted/50 p-3" data-help="quote-discount-request">
              <input type="hidden" name="id" value={quotationId} />
              {props.isAdmin && <OwnerConfirmGuard check={checkDiscountApproval} confirmLabel="Give it anyway" />}
              <p className="text-sm font-medium text-ink">{props.isAdmin ? "Give a discount" : "Request a discount"}</p>
              <p className="text-caption text-ink-soft">
                {props.isAdmin
                  ? `As the owner you can give any discount. Above ${pct(tiers.owner)}, or under the minimum price, you confirm a warning first.`
                  : ownLimit > 0 ? `You can give up to ${pct(ownLimit)} yourself; more goes to the approver (above ${pct(tiers.operations)} the owner decides).` : "Every discount you ask for goes to an approver."}
                {props.locked && " This quotation is already issued: once approved, use Revise to send the new price."}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Discount (%)" required>
                  <Input type="number" name="discountPct" min={0.1} max={100} step="0.1" inputMode="decimal" required className="text-right" />
                </Field>
                <Field label="Payment terms offered" required>
                  <Input name="paymentTerms" required minLength={2} maxLength={500} placeholder="e.g. 50% advance with PO" />
                </Field>
                <Field label="What the customer asked for" required className="sm:col-span-2">
                  <Textarea name="customerRequest" rows={2} required minLength={2} maxLength={1000} className="min-h-16" />
                </Field>
                <Field label="Why we should agree" required className="sm:col-span-2" hint="For example confirmed volume, faster payment or an optional scope change. Never remove mandatory safety items.">
                  <Textarea name="reason" rows={2} required minLength={2} maxLength={1000} className="min-h-16" />
                </Field>
              </div>
              <div className="flex justify-end">
                <SubmitButton pendingText="Sending…" className="max-sm:w-full">Request discount</SubmitButton>
              </div>
            </form>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
