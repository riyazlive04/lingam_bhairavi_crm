import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { Field, Flash, Input } from "@/components/ui";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { getCustomerDefaults } from "@/lib/document-settings";
import { saveCustomerDefaults } from "../document-actions";
import { CreditImport } from "../_components/credit-import";

export const metadata = { title: "Customer and credit settings" };

/** Owner settings for customers: the default credit limit for new customers and a bulk credit limit update. Admin only. */
export default async function CustomerSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireUser("settings", "customers");
  const sp = await searchParams;
  const d = await getCustomerDefaults(await getDb());

  return (
    <div className="space-y-8">
      <Flash ok={sp.ok} err={sp.err} />

      <form action={saveCustomerDefaults} data-help="settings-default-credit" className="space-y-4">
        <FormSection title="Default credit limit" description="Given to every new customer when no credit limit is typed (also customers created from a lead, quotation or site survey).">
          <Field label="Credit limit for new customers (₹)" hint="0 means no limit">
            <Input type="number" name="creditLimit" min={0} step="1" required inputMode="numeric" className="text-right" defaultValue={d.creditLimit} />
          </Field>
        </FormSection>
        <FormFooter note="Existing customers keep their own limits.">
          <SubmitButton pendingText="Saving…">Save default</SubmitButton>
        </FormFooter>
      </form>

      <CreditImport />
    </div>
  );
}
