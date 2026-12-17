import { Field, Input, Select, Textarea } from "@/components/ui";
import { COMMON_UOMS } from "@/lib/units";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { SYSTEMS } from "@/lib/constants";
import type { items } from "@/db/schema";
import { SimilarItems } from "./similar-items";

type Item = typeof items.$inferSelect;

/** Create / edit item form (server component). `action` is a bound server action. */
export function ItemForm({ action, item, groups, makes, cancelHref, showMarkup = true }: {
  action: (fd: FormData) => Promise<void>;
  item?: Item;
  groups: string[];
  makes: string[];
  cancelHref: string;
  /** markup % is our margin: shown to admin and accounts only (rbac canSeeBuyingCost) */
  showMarkup?: boolean;
}) {
  return (
    <form action={action} className="space-y-4">
      <FormSection title="What the item is" description="Code, name and where it sits in the price master.">
          <Field label="Item code" required hint="Unique, e.g. HS-PGI-150">
            <Input name="code" data-help="item-code" required maxLength={40} defaultValue={item?.code} autoCapitalize="characters" />
          </Field>
          <Field label="Name" required>
            <Input name="name" data-help="item-name" required maxLength={200} defaultValue={item?.name} />
          </Field>
          <Field label="System" required>
            <Select name="system" required defaultValue={item?.system ?? "hydrant_sprinkler"}>
              {Object.entries(SYSTEMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Group" required hint="Price master row, e.g. Pipe GI, Butterfly Valve">
            <Input name="groupName" data-help="item-group" required maxLength={120} list="item-groups" defaultValue={item?.groupName} />
            <datalist id="item-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
          </Field>
          <Field label="Size" hint="Use NB for pipe sizes (150NB) so they appear in the size matrix">
            <Input name="size" data-help="item-size" maxLength={40} defaultValue={item?.size ?? ""} />
          </Field>
          <Field label="Make or brand">
            <Input name="make" data-help="item-make" maxLength={80} list="item-makes" defaultValue={item?.make ?? ""} />
            <datalist id="item-makes">{makes.map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <Field label="UOM" required hint="LS = lump sum (prints as Lump sum, quantity 1)">
            <Input name="uom" required maxLength={20} list="item-uoms" defaultValue={item?.uom ?? "Nos"} />
            <datalist id="item-uoms">{[...COMMON_UOMS, { value: "Roll", label: "Roll" }].map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</datalist>
          </Field>
          <Field label="HSN code">
            <Input name="hsn" maxLength={20} defaultValue={item?.hsn ?? ""} inputMode="numeric" />
          </Field>
          <SimilarItems excludeId={item?.id} />
          <Field label="Description" className="sm:col-span-2">
            <Textarea name="description" defaultValue={item?.description ?? ""} />
          </Field>
      </FormSection>
      <FormSection title="Pricing and stock" description="Tax, markup and when to reorder.">
          <Field label="GST %" required>
            <Input name="gstRate" data-help="item-gst" type="number" step="0.01" min={0} max={28} required defaultValue={item?.gstRate ?? 18} />
          </Field>
          <Field label="List price (₹)" hint={item ? "Use Update list price on the item page so the change is kept in the history" : "Used until the first purchase invoice is posted"}>
            <Input name="listPrice" data-help="item-list-price" type="number" step="0.01" min={0} defaultValue={item?.listPrice ?? ""} disabled={!!item} />
          </Field>
          {showMarkup && (
            <Field label="Default markup %" required>
              <Input name="markupPct" data-help="item-markup" type="number" step="0.01" min={0} max={500} required defaultValue={item?.markupPct ?? 40} />
            </Field>
          )}
          <Field label="Erection rate (₹/unit)">
            <Input name="erectionRate" type="number" step="0.01" min={0} defaultValue={item?.erectionRate ?? 0} />
          </Field>
          <Field label="Reorder level">
            <Input name="reorderLevel" data-help="item-reorder" type="number" step="0.01" min={0} defaultValue={item?.reorderLevel ?? 0} />
          </Field>
          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" name="volatilePrice" data-help="item-volatile" defaultChecked={item?.volatilePrice ?? false} className="icon-sm accent-brand-600" />
              Volatile price (pipes): flag as stale after 7 days
            </label>
            {item && (
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" name="active" defaultChecked={item.active} className="icon-sm accent-brand-600" />
                Active
              </label>
            )}
          </div>
      </FormSection>
      <FormFooter cancelHref={cancelHref}>
        <SubmitButton data-help="item-save" pendingText="Saving…">{item ? "Save changes" : "Save item"}</SubmitButton>
      </FormFooter>
    </form>
  );
}
