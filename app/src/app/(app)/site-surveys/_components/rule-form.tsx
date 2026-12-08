/**
 * Form for one row of NBC Table 7 (add or edit). Server component, no hooks. Admin only (checked in the action).
 * Maintainer: Sirah Digital.
 */
import { Field, Input, Select } from "@/components/ui";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { INDIAN_STATES, NBC_FIGURES, NBC_GROUPS, NBC_SYSTEMS, parseRequirements, type NbcRuleLike } from "@/lib/nbc";
import { saveRule } from "../actions";

const numVal = (v: number | null | undefined) => (v == null ? "" : String(v));

export function RuleForm({ rule }: { rule: NbcRuleLike | null }) {
  const req = parseRequirements(rule?.requirements);
  return (
    <form action={saveRule} className="space-y-4">
      {rule && <input type="hidden" name="id" value={rule.id} />}
      <FormSection title="Which buildings" description="Copy the wording from the printed table.">
        <Field label="Applies in" hint="All India for NBC rows. Pick a state for its own fire rules, for example Tamil Nadu for the TN Fire Act">
          <Select name="state" defaultValue={rule?.state ?? ""} data-help="rule-state">
            <option value="">All India (NBC)</option>
            {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Source name" hint="Shown on surveys, for example NBC 2016 or TN Fire Act">
          <Input name="edition" defaultValue={rule?.edition ?? "NBC 2016"} maxLength={20} />
        </Field>
        <Field label="Occupancy group" required>
          <Select name="groupCode" defaultValue={rule?.groupCode ?? "A"} required>
            {NBC_GROUPS.map((g) => <option key={g.code} value={g.code}>Group {g.code}, {g.name}</option>)}
          </Select>
        </Field>
        <Field label="Sub-division" required hint="For example A-1. A row shared by two, write A-3/A-4">
          <Input name="subdivision" defaultValue={rule?.subdivision ?? ""} maxLength={20} required data-help="rule-subdivision" />
        </Field>
        <Field label="Occupancy" required className="sm:col-span-2">
          <Input name="occupancy" defaultValue={rule?.occupancy ?? ""} maxLength={160} required placeholder="For example: Hotels (A-5)" />
        </Field>
        <Field label="Condition as printed" required className="sm:col-span-2">
          <Input name="condition" defaultValue={rule?.condition ?? ""} maxLength={200} required placeholder="For example: 15 m and above but not exceeding 35 m in height" />
        </Field>
        <Field label="Note on the occupancy heading" hint="Note numbers only, for example 3">
          <Input name="occupancyNote" defaultValue={req.notes.occupancy ?? ""} maxLength={40} inputMode="numeric" />
        </Field>
        <Field label="Source reference">
          <Input name="sourceRef" defaultValue={rule?.sourceRef ?? "NBC 2016 Part 4, Table 7, "} maxLength={120} />
        </Field>
      </FormSection>

      <FormSection title="Bands" description="Leave a box empty when the row has no limit on that side." columns={2}>
        <Field label="Height above (m)" hint="Lower limit">
          <Input name="minHeightM" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={numVal(rule?.minHeightM)} className="text-right" data-help="rule-height" />
        </Field>
        <Field label="Height up to (m)" hint="Upper limit">
          <Input name="maxHeightM" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={numVal(rule?.maxHeightM)} className="text-right" />
        </Field>
        <label className="flex min-h-10 items-center gap-2 text-sm text-ink">
          <input type="checkbox" name="minInclusive" defaultChecked={rule?.minInclusive ?? false} className="accent-brand-600" />
          Includes the lower limit (&quot;15 m and above&quot;)
        </label>
        <label className="flex min-h-10 items-center gap-2 text-sm text-ink">
          <input type="checkbox" name="maxInclusive" defaultChecked={rule?.maxInclusive ?? true} className="accent-brand-600" />
          Includes the upper limit (&quot;not exceeding 35 m&quot;). Untick for &quot;less than&quot;
        </label>
        <Field label="Rooms more than">
          <Input name="minRooms" type="number" inputMode="numeric" min={0} step={1} defaultValue={numVal(rule?.minRooms)} className="text-right" />
        </Field>
        <Field label="Rooms up to">
          <Input name="maxRooms" type="number" inputMode="numeric" min={0} step={1} defaultValue={numVal(rule?.maxRooms)} className="text-right" />
        </Field>
        <Field label="Built-up area more than (m²)">
          <Input name="minAreaSqm" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={numVal(rule?.minAreaSqm)} className="text-right" />
        </Field>
        <Field label="Built-up area up to (m²)">
          <Input name="maxAreaSqm" type="number" inputMode="decimal" min={0} step="0.01" defaultValue={numVal(rule?.maxAreaSqm)} className="text-right" />
        </Field>
      </FormSection>

      <FormSection title="Type of installation" description="R or NR as printed. If the cell says &quot;see Note n&quot;, write the note number.">
        {NBC_SYSTEMS.map((s) => (
          <div key={s.key} className="grid grid-cols-[1fr_7rem] gap-2">
            <Field label={`(${s.column}) ${s.label}`}>
              <Select name={`cell_${s.key}`} defaultValue={req[s.key]} data-help={s.key === "extinguisher" ? "rule-cell" : undefined}>
                <option value="R">R, required</option>
                <option value="NR">NR, not required</option>
              </Select>
            </Field>
            <Field label="Note no.">
              <Input name={`note_${s.key}`} defaultValue={req.notes[s.key] ?? ""} maxLength={40} inputMode="numeric" />
            </Field>
            <Field label="Condition in words" hint="Only when the rule prints a condition instead of a note number, copied word for word" className="col-span-2">
              <Input name={`cond_${s.key}`} defaultValue={req.conds?.[s.key] ?? ""} maxLength={120} />
            </Field>
          </div>
        ))}
      </FormSection>

      <FormSection title="Water supply and pumps" description="Figures in litre or litre/min. Empty means NR, or &quot;see Note n&quot; when a note number is given.">
        {NBC_FIGURES.map((f) => (
          <div key={f.key} className="space-y-2 rounded-xl border border-line p-3">
            <div className="text-sm font-medium text-ink">({f.column}) {f.label} <span className="font-normal text-ink-soft">({f.unit})</span></div>
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <Field label="Figure">
                <Input name={`fig_${f.key}`} type="number" inputMode="numeric" min={0} step={1} defaultValue={numVal(req[f.key])} className="text-right" />
              </Field>
              <Field label="Note no.">
                <Input name={`note_${f.key}`} defaultValue={req.notes[f.key] ?? ""} maxLength={40} inputMode="numeric" />
              </Field>
            </div>
            <Field label="As printed" hint="For example: 5 000 (5 000) (see Note 6)">
              <Input name={`printed_${f.key}`} defaultValue={req.printed?.[f.key] ?? ""} maxLength={120} />
            </Field>
            <Field label="Condition in words" hint="Only when the rule prints a condition, copied word for word">
              <Input name={`cond_${f.key}`} defaultValue={req.conds?.[f.key] ?? ""} maxLength={120} />
            </Field>
          </div>
        ))}
      </FormSection>

      <FormSection title="Order" columns={1}>
        <Field label="Sort order" hint="Rows show in this order within the group">
          <Input name="sortOrder" type="number" inputMode="numeric" min={0} step={10} defaultValue={rule?.sortOrder ?? 100} className="max-w-40 text-right" />
        </Field>
      </FormSection>

      <FormFooter cancelHref="/site-surveys/rules" note="Open surveys pick up the change when someone checks them again.">
        <SubmitButton pendingText="Saving…" data-help="rule-save">{rule ? "Save rule" : "Add rule"}</SubmitButton>
      </FormFooter>
    </form>
  );
}
