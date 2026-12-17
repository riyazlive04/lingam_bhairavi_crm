/** "Why was it lost?" category picker shared by quotations and leads (REQ-077). */
import { Field, Select } from "@/components/ui";
import { LOST_CATEGORIES, LOST_CATEGORY_LABEL } from "@/lib/lost-reasons";

export function LostCategoryField({ id, help }: { id: string; help?: string }) {
  return (
    <Field label="Reason category" required>
      <Select id={id} name="category" required defaultValue="" data-help={help}>
        <option value="" disabled>Choose a reason</option>
        {LOST_CATEGORIES.map((c) => <option key={c} value={c}>{LOST_CATEGORY_LABEL[c]}</option>)}
      </Select>
    </Field>
  );
}
