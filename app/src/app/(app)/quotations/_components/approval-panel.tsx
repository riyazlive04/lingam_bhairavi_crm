/**
 * Rule 11 approval panel on the quotation page: status, reasons, the owner's project estimate, history and the
 * request / approve / request changes / send back forms (owner meeting 17 Dec 2026).
 */
import { ShieldCheck } from "lucide-react";
import { Field, Textarea } from "@/components/ui";
import { ActivityFeed, SectionCard, StatusPill, type StatusSemantic } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { fmtDateTime } from "@/lib/format";
import { APPROVAL_MODE_LABEL, parseApprovalStatus, type ApprovalMode } from "@/lib/pricing";
import type { OwnerReview } from "@/lib/owner-review";
import { approveQuotation, requestApproval, requestQuoteChanges } from "../actions";
import { checkQuoteApproval } from "../owner-review-actions";
import { ApprovalEstimate, ApprovalLines, type SupplierLine } from "./approval-estimate";
import { OwnerConfirmGuard } from "./owner-confirm-guard";

export type ApprovalHistoryEntry = {
  id: number; at: Date; userName: string | null; status: string; note: string | null; reason: string | null;
  /** "Changed: total ... to ..., discount ... to ..." when the team sent it back after changes */
  changed?: string | null;
  /** warnings the owner confirmed when approving anyway */
  override?: string[] | null;
};

type Props = {
  quotationId: number;
  approvalStatus: string;
  approvalNote: string | null;
  requestedAt: Date | null;
  requestedByName: string | null;
  decidedAt: Date | null;
  decidedByName: string | null;
  /** why approval is needed now (empty = not needed) */
  reasons: string[];
  mode: ApprovalMode;
  /** quotation is still draft / sent / negotiation */
  editable: boolean;
  canRequest: boolean;
  isAdmin: boolean;
  history: ApprovalHistoryEntry[];
  /** project estimate for the decision: only passed for cost-visible roles */
  review?: OwnerReview | null;
  /** owner only: supplier and buying price per line, to decide the approval */
  supplierLines?: SupplierLine[];
};

const HISTORY_LABEL: Record<string, string> = {
  pending: "Approval requested", approved: "Approved", changes_requested: "Changes requested", rejected: "Changes requested",
  not_required: "Approval no longer needed",
};
const HISTORY_SEMANTIC: Record<string, StatusSemantic> = { pending: "warning", approved: "success", changes_requested: "danger", rejected: "danger", not_required: "neutral" };

export function approvalChip(status: string, needs: boolean): { label: string; semantic: StatusSemantic } {
  const s = parseApprovalStatus(status);
  if (s === "pending") return { label: "Awaiting approval", semantic: "warning" };
  if (s === "approved") return { label: "Approved", semantic: "success" };
  if (s === "changes_requested") return { label: "Changes requested", semantic: "danger" };
  return needs ? { label: "Approval needed", semantic: "warning" } : { label: "No approval needed", semantic: "neutral" };
}

export function ApprovalPanel(p: Props) {
  const status = parseApprovalStatus(p.approvalStatus);
  const needs = p.reasons.length > 0;
  const chip = approvalChip(status, needs);
  const changes = status === "changes_requested";
  const showRequest = p.editable && p.canRequest && needs && status === "not_required";
  const showSendBack = p.editable && p.canRequest && changes;
  const showDecide = p.editable && p.isAdmin && status === "pending";
  const showDirectApprove = p.editable && p.isAdmin && ((needs && status === "not_required") || changes);
  const showEstimate = !!p.review && p.review.quoted > 0 && (needs || status !== "not_required");

  const trail: string[] = [];
  if (p.requestedAt) trail.push(`Requested by ${p.requestedByName ?? "someone"} at ${fmtDateTime(p.requestedAt)}`);
  if (p.decidedAt && (status === "approved" || changes)) {
    trail.push(`${status === "approved" ? "approved" : "changes requested"} by ${p.decidedByName ?? "the owner"} at ${fmtDateTime(p.decidedAt)}`);
  }

  return (
    <div data-help="quote-approval-panel"><SectionCard id="approval" title="Approval" icon={ShieldCheck} actions={<StatusPill semantic={chip.semantic} label={chip.label} />}>
      <div className="space-y-3 text-sm">
        {needs ? (
          <ul className="list-disc space-y-0.5 pl-5 text-ink-soft" data-help="quote-approval-reasons">
            {p.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        ) : !changes && (
          <p className="text-ink-soft">
            {p.mode === "off" ? "Approval before sending is switched off in Settings." : "Prices meet the margin policy, so this quotation can be sent without approval."}
          </p>
        )}
        {trail.length > 0 && <p className="text-caption text-ink-soft">{trail.join(", ")}.</p>}
        {changes && p.approvalNote ? (
          <div className="rounded-lg border border-danger/30 bg-danger-soft p-2.5 text-ink" data-help="quote-approval-change-note">
            <p className="text-caption font-semibold text-danger">Changes the owner asked for</p>
            <p className="mt-0.5 whitespace-pre-line">{p.approvalNote}</p>
          </div>
        ) : p.approvalNote && (status !== "not_required" || needs) && (
          <p className="whitespace-pre-line rounded-lg bg-muted p-2.5 text-caption text-ink"><span className="font-medium">Note: </span>{p.approvalNote}</p>
        )}
        {status === "pending" && !p.isAdmin && <p className="text-caption text-ink-soft">Sending, emailing and marking won are locked until the owner approves.</p>}
        {changes && !p.isAdmin && <p className="text-caption text-ink-soft">Make the changes, then send it back for approval with a short reply. Sending, emailing and marking won stay locked until then.</p>}
        {changes && p.isAdmin && <p className="text-caption text-ink-soft">The team is updating this quotation. You can still approve it now if you are happy with it.</p>}

        {showEstimate && <ApprovalEstimate quotationId={p.quotationId} review={p.review!} />}
        {showEstimate && p.isAdmin && p.supplierLines && <ApprovalLines lines={p.supplierLines} />}

        {showRequest && (
          <form action={requestApproval} className="space-y-2">
            <input type="hidden" name="id" value={p.quotationId} />
            <Field label="Note for the owner" hint="Optional, for example why the price is lower than usual">
              <Textarea name="note" rows={2} maxLength={1000} className="min-h-16" data-help="quote-approval-request-note" />
            </Field>
            <SubmitButton className="w-full" pendingText="Requesting…" data-help="quote-request-approval">Request approval</SubmitButton>
          </form>
        )}

        {showSendBack && (
          <form action={requestApproval} className="space-y-2" data-help="quote-send-back">
            <input type="hidden" name="id" value={p.quotationId} />
            <Field label="Your reply to the owner" required hint="What you changed, for example “Removed the pump room scope and set discount to 4%”">
              <Textarea name="note" rows={2} required minLength={3} maxLength={1000} className="min-h-16" data-help="quote-send-back-note" />
            </Field>
            <SubmitButton className="w-full" pendingText="Sending…" data-help="quote-send-back-submit">Send back for approval</SubmitButton>
          </form>
        )}

        {showDecide && (
          <div className="space-y-3">
            <form action={approveQuotation} className="space-y-2">
              <input type="hidden" name="id" value={p.quotationId} />
              <OwnerConfirmGuard check={checkQuoteApproval} />
              <Field label="Approval note" hint="Optional"><Textarea name="note" rows={2} maxLength={1000} className="min-h-16" data-help="quote-approve-note" /></Field>
              <SubmitButton className="w-full" pendingText="Approving…" data-help="quote-approve">Approve</SubmitButton>
            </form>
            <details className="group rounded-lg border border-line">
              <summary className="cursor-pointer select-none rounded-lg px-3 py-2 text-sm font-medium text-ink hover:bg-muted" data-help="quote-reject-open">Request changes</summary>
              <form action={requestQuoteChanges} className="space-y-2 border-t border-line p-3">
                <input type="hidden" name="id" value={p.quotationId} />
                <Field label="What should the team change?" required hint="For example the scope, a rate or the discount. They see this at the top of their Home">
                  <Textarea name="note" rows={3} required minLength={3} maxLength={1000} className="min-h-16" data-help="quote-reject-note" />
                </Field>
                <SubmitButton variant="danger" className="w-full" pendingText="Saving…" data-help="quote-reject">Send back for changes</SubmitButton>
              </form>
            </details>
          </div>
        )}

        {showDirectApprove && (
          <form action={approveQuotation}>
            <input type="hidden" name="id" value={p.quotationId} />
            <OwnerConfirmGuard check={checkQuoteApproval} />
            <SubmitButton variant="secondary" size="sm" className="w-full" pendingText="Approving…" data-help="quote-approve-now">Approve now</SubmitButton>
          </form>
        )}

        {p.history.length > 0 && (
          <div className="border-t border-line pt-3" data-help="quote-approval-history">
            <p className="mb-2 text-overline uppercase text-ink-faint">History</p>
            <ActivityFeed items={p.history.map((h) => ({
              id: h.id,
              title: <>{h.reason === "sent back after changes" ? "Sent back for approval" : HISTORY_LABEL[h.status] ?? h.status}
                {h.override?.length ? " anyway" : null}
                {h.reason && h.reason !== "sent back after changes" ? <span className="text-ink-soft"> ({h.reason})</span> : null}</>,
              by: h.userName ?? "System",
              at: fmtDateTime(h.at),
              semantic: HISTORY_SEMANTIC[h.status] ?? "neutral",
              body: h.note || h.changed || h.override?.length ? (
                <span className="block space-y-0.5">
                  {h.note && <span className="block whitespace-pre-line">“{h.note}”</span>}
                  {h.changed && <span className="block text-ink-soft">{h.changed}</span>}
                  {h.override?.length ? <span className="block text-ink-soft">Confirmed: {h.override.join("; ")}</span> : null}
                </span>
              ) : undefined,
            }))} />
          </div>
        )}
        <p className="text-caption text-ink-faint">Policy: {APPROVAL_MODE_LABEL[p.mode]}.</p>
      </div>
    </SectionCard></div>
  );
}
