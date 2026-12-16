/**
 * Technical BOQ panel: flag lines whose specification is still to be confirmed, and the site engineer's
 * (or admin's) approve / reject decision. Used on the quotation Documents tab and on /tech-boq/[id].
 * Shows no prices. Server component; posts to document-actions. Maintainer: Sirah Digital.
 */
import { ClipboardCheck } from "lucide-react";
import { Field, Textarea } from "@/components/ui";
import { SectionCard, StatusPill, type StatusSemantic } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { fmtDateTime } from "@/lib/format";
import { TECH_BOQ_STATUS_LABEL, type TechBoqStatus } from "@/lib/offer-templates";
import { decideTechBoq, saveSpecFlags } from "../document-actions";
import { SpecFlagList } from "./spec-flag-list";

const SEMANTIC: Record<TechBoqStatus, StatusSemantic> = { not_required: "neutral", pending: "warning", approved: "success", rejected: "danger" };

export type TechBoqLine = { id: number; boqRef: string | null; description: string; qty: number; uom: string; remarks: string | null; specToConfirm: boolean };

export function TechBoqStatusPill({ status }: { status: TechBoqStatus }) {
  return <StatusPill semantic={SEMANTIC[status]} label={TECH_BOQ_STATUS_LABEL[status]} noDot />;
}

export function OfferTechBoqPanel({ quotationId, lines, status, note, decidedByName, decidedAt, canFlag, canDecide, editable, from }: {
  quotationId: number; lines: TechBoqLine[]; status: TechBoqStatus; note: string | null; decidedByName: string | null; decidedAt: Date | null;
  canFlag: boolean; canDecide: boolean; editable: boolean; from: "quote" | "tech";
}) {
  const live = lines.filter((l) => l.qty > 0);
  const flaggedCount = live.filter((l) => l.specToConfirm).length;
  return (
    <SectionCard id="tech-boq" title="Technical BOQ" icon={ClipboardCheck} dataHelp="quote-tech-boq"
      description="Flag lines whose make, size or rating is still to be confirmed. The site engineer then approves the technical BOQ before the customer copy is issued."
      actions={<TechBoqStatusPill status={status} />}>
      <div className="space-y-4">
        {(status === "approved" || status === "rejected") && (
          <p className="text-sm text-ink-soft">
            {status === "approved" ? "Approved" : "Rejected"}{decidedByName ? ` by ${decidedByName}` : ""}{decidedAt ? ` on ${fmtDateTime(decidedAt)}` : ""}
            {note ? <span className="block whitespace-pre-line text-ink">“{note}”</span> : null}
          </p>
        )}
        {live.length === 0 ? <p className="text-sm text-ink-soft">No lines with a quantity yet.</p> : canFlag && editable ? (
          <form action={saveSpecFlags} className="space-y-3">
            <input type="hidden" name="id" value={quotationId} />
            <input type="hidden" name="back" value={from} />
            <SpecFlagList lines={live} />
          </form>
        ) : (
          <p className="text-sm text-ink-soft">{flaggedCount} of {live.length} lines flagged as spec to confirm.</p>
        )}
        {canDecide && editable && status !== "not_required" && (
          <form action={decideTechBoq} className="space-y-3 border-t border-line pt-4">
            {/* not name="id": a field named id breaks the clicked button's name/value (see form-id-shadowing test) */}
            <input type="hidden" name="quotationId" value={quotationId} />
            <input type="hidden" name="back" value={from} />
            <Field label="Engineer's note" hint="Required when you reject. Say what must change.">
              <Textarea name="note" rows={2} maxLength={1000} defaultValue={status === "rejected" ? note ?? "" : ""} />
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              <SubmitButton name="decision" value="reject" variant="secondary" pendingText="Saving…">Reject</SubmitButton>
              <SubmitButton name="decision" value="approve" pendingText="Saving…">Approve technical BOQ</SubmitButton>
            </div>
          </form>
        )}
      </div>
    </SectionCard>
  );
}
