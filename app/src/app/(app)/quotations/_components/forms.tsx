/** Server-rendered forms shared by the quotation detail page and the follow-up tracker. */
import { Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { FOLLOWUP_MODES } from "@/lib/constants";
import { addDays, todayIST } from "@/lib/format";
import { FOLLOWUP_MODE_LABEL, FOLLOWUP_OUTCOMES, FOLLOWUP_OUTCOME_LABEL } from "@/lib/quotations";
import { logFollowUp } from "../../follow-ups/actions";
import { markLost } from "../actions";
import { LostCategoryField } from "@/components/lost-category-field";

/** `help` adds the data-help ids used by the contextual help tour (set it on one form per page only). */
export function FollowUpForm({ quotationId, back, idPrefix, compact, help }: { quotationId: number; back: string; idPrefix: string; compact?: boolean; help?: boolean }) {
  const today = todayIST();
  const h = (id: string) => (help ? id : undefined);
  return (
    <form action={logFollowUp} className={compact ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-5" : "grid gap-3 sm:grid-cols-2"}>
      <input type="hidden" name="quotationId" value={quotationId} />
      <input type="hidden" name="back" value={back} />
      <Field label="Date">
        <Input id={`${idPrefix}-date`} data-help={h("fu-date")} type="date" name="date" defaultValue={today} max={today} required />
      </Field>
      <Field label="Mode">
        <Select id={`${idPrefix}-mode`} data-help={h("fu-mode")} name="mode" defaultValue="call" required>
          {FOLLOWUP_MODES.map((m) => <option key={m} value={m}>{FOLLOWUP_MODE_LABEL[m] ?? m}</option>)}
        </Select>
      </Field>
      <Field label="Outcome">
        <Select id={`${idPrefix}-outcome`} data-help={h("fu-outcome")} name="outcome" defaultValue="">
          <option value="">Not recorded</option>
          {FOLLOWUP_OUTCOMES.map((o) => <option key={o} value={o}>{FOLLOWUP_OUTCOME_LABEL[o]}</option>)}
        </Select>
      </Field>
      <Field label="Next follow-up" hint="Leave empty if none">
        <Input id={`${idPrefix}-next`} data-help={h("fu-next-date")} type="date" name="nextDate" defaultValue={addDays(today, 3)} min={today} />
      </Field>
      <Field label="Notes" className={compact ? "sm:col-span-2 lg:col-span-4" : "sm:col-span-2"}>
        <Textarea id={`${idPrefix}-notes`} data-help={h("fu-notes")} name="notes" rows={2} maxLength={2000} placeholder="What did the customer say?" />
      </Field>
      <div className={compact ? "flex items-end" : "sm:col-span-2 flex justify-end"}>
        <SubmitButton size="md" pendingText="Logging…" data-help={h("fu-submit")}>Log follow-up</SubmitButton>
      </div>
    </form>
  );
}

export function LostForm({ quotationId, back, idPrefix, help }: { quotationId: number; back: string; idPrefix: string; help?: boolean }) {
  return (
    <form action={markLost} className="space-y-3">
      <input type="hidden" name="id" value={quotationId} />
      <input type="hidden" name="back" value={back} />
      <LostCategoryField id={`${idPrefix}-category`} help={help ? "quote-lost-category" : undefined} />
      <Field label="Note" hint="Optional, but needed when the category is Other. For example: competitor quoted 8% lower.">
        <Textarea id={`${idPrefix}-reason`} data-help={help ? "quote-lost-reason" : undefined} name="reason" rows={2} maxLength={1000} placeholder="For example: price higher than a competitor, project deferred" />
      </Field>
      <SubmitButton variant="danger" pendingText="Saving…" confirm="Mark this quotation as lost?" data-help={help ? "quote-lost-submit" : undefined}>Mark lost</SubmitButton>
    </form>
  );
}
