/** v5: form to record a planned day 1 / 5 / 15 coordinator call (posts to recordCadenceFollowUp). */
import { Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { FOLLOWUP_MODES } from "@/lib/constants";
import { RECEIPT_LABEL, RECEIPT_OPTIONS } from "@/lib/follow-up-cadence";
import { todayIST } from "@/lib/format";
import { FOLLOWUP_MODE_LABEL, FOLLOWUP_OUTCOMES, FOLLOWUP_OUTCOME_LABEL } from "@/lib/quotations";
import { recordCadenceFollowUp } from "../cadence-actions";

export function CadenceRecordForm({ followUpId, back, idPrefix }: { followUpId: number; back: string; idPrefix: string }) {
  const today = todayIST();
  return (
    <form action={recordCadenceFollowUp} className="space-y-3">
      <input type="hidden" name="id" value={followUpId} />
      <input type="hidden" name="back" value={back} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="How" required>
          <Select id={`${idPrefix}-mode`} name="mode" defaultValue="call" required className="h-11 sm:h-9.5">
            {FOLLOWUP_MODES.map((m) => <option key={m} value={m}>{FOLLOWUP_MODE_LABEL[m] ?? m}</option>)}
          </Select>
        </Field>
        <Field label="Date" required>
          <Input id={`${idPrefix}-date`} name="date" type="date" defaultValue={today} max={today} required className="h-11 sm:h-9.5" />
        </Field>
        <Field label="Quotation received?" required>
          <Select id={`${idPrefix}-received`} name="received" defaultValue="yes" required className="h-11 sm:h-9.5">
            {RECEIPT_OPTIONS.map((r) => <option key={r} value={r}>{RECEIPT_LABEL[r]}</option>)}
          </Select>
        </Field>
        <Field label="What the customer said" required>
          <Select id={`${idPrefix}-outcome`} name="outcome" defaultValue="" required className="h-11 sm:h-9.5">
            <option value="" disabled>Choose</option>
            {FOLLOWUP_OUTCOMES.map((o) => <option key={o} value={o}>{FOLLOWUP_OUTCOME_LABEL[o]}</option>)}
          </Select>
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea id={`${idPrefix}-notes`} name="notes" rows={2} maxLength={2000} placeholder="e.g. Received by email, comparing with two other offers, decision next week" />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Saving…" className="w-full sm:w-auto">Record call</SubmitButton>
      </div>
    </form>
  );
}
