import { Field, Input, Select, Textarea } from "@/components/ui";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { saveExtinguisher } from "../extinguisher-actions";

export type ExtinguisherFormValues = {
  id?: number;
  site?: string | null;
  serialNo?: string | null;
  location?: string | null;
  feType?: string;
  capacity?: string;
  make?: string | null;
  lastRefillDate?: string | null;
  nextDueDate?: string | null;
  hptDueDate?: string | null;
  notes?: string | null;
  status?: string;
};

export const FE_TYPES = ["ABC", "CO2", "Foam", "M.Foam", "DCP", "WATER", "Clean Agent"] as const;
export const FE_CAPACITIES = ["2 KG", "4 KG", "4.5 KG", "6 KG", "9 KG", "22.5 KG", "25 KG", "50 KG", "9 LTRS", "50 LTRS"] as const;

/** Add or edit one extinguisher on an AMC contract's register (server component). */
export function ExtinguisherForm({ contractId, values, sites, cancelHref }: {
  contractId: number; values: ExtinguisherFormValues; sites: string[]; cancelHref: string;
}) {
  const v = values;
  return (
    <form action={saveExtinguisher} className="space-y-4">
      <input type="hidden" name="contractId" value={contractId} />
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <datalist id="fe-sites">{sites.map((s) => <option key={s} value={s} />)}</datalist>
      <datalist id="fe-types">{FE_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
      <datalist id="fe-capacities">{FE_CAPACITIES.map((t) => <option key={t} value={t} />)}</datalist>
      <FormSection title="Extinguisher" description="As written on the customer's list.">
        <Field label="Site" hint="Each site prints on its own page">
          <Input data-help="amc-ext-site" name="site" list="fe-sites" maxLength={120} defaultValue={v.site ?? ""} placeholder="e.g. Hanger 1" />
        </Field>
        <Field label="FE Cylinder Sl. No" hint="Leave blank for a spare">
          <Input data-help="amc-ext-cylinder" name="serialNo" maxLength={60} defaultValue={v.serialNo ?? ""} placeholder="e.g. H1/01" />
        </Field>
        <Field label="Department location" className="sm:col-span-2">
          <Input name="location" maxLength={200} defaultValue={v.location ?? ""} placeholder="e.g. Security Office" />
        </Field>
        <Field label="FE Type">
          <Input name="feType" list="fe-types" maxLength={40} defaultValue={v.feType ?? ""} placeholder="e.g. ABC" />
        </Field>
        <Field label="F/E Capacity">
          <Input name="capacity" list="fe-capacities" maxLength={40} defaultValue={v.capacity ?? ""} placeholder="e.g. 6 KG" />
        </Field>
        <Field label="Make">
          <Input name="make" maxLength={60} defaultValue={v.make ?? ""} />
        </Field>
        {v.id && (
          <Field label="Status">
            <Select name="status" defaultValue={v.status ?? "active"}>
              <option value="active">In use</option>
              <option value="retired">Removed from site</option>
            </Select>
          </Field>
        )}
      </FormSection>
      <FormSection title="Dates" description="Refill reminders use the next refilling due date.">
        <Field label="Refilling date"><Input type="date" name="lastRefillDate" defaultValue={v.lastRefillDate ?? ""} /></Field>
        <Field label="Next refilling due date" hint="Blank: refilling date plus 12 months"><Input type="date" name="nextDueDate" defaultValue={v.nextDueDate ?? ""} /></Field>
        <Field label="Next HP test due date"><Input type="date" name="hptDueDate" defaultValue={v.hptDueDate ?? ""} /></Field>
        <Field label="Remarks"><Textarea name="notes" rows={2} maxLength={300} defaultValue={v.notes ?? ""} /></Field>
      </FormSection>
      <FormFooter cancelHref={cancelHref}>
        <SubmitButton data-help="amc-ext-save" pendingText="Saving…">{v.id ? "Save extinguisher" : "Add extinguisher"}</SubmitButton>
      </FormFooter>
    </form>
  );
}
