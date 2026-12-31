import { Field, Input, Select, Textarea } from "@/components/ui";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import type { customers } from "@/db/schema";
import { GST_STATE_CODES } from "@/lib/tally/xml";
import { gstState } from "@/lib/print-company";
import { GstinFormField } from "@/components/gstin-field";
import { PARTY_NAME_HINT } from "@/lib/party-similar";

type Customer = typeof customers.$inferSelect;
export const CUSTOMER_TYPES = { customer: "Customer", consultant: "Consultant", builder: "Builder" } as const;

export function CustomerForm({ action, customer, cancelHref, defaultCreditLimit = 0, canSetCreditLimit = false, lookup = false, offerCreateAnyway = false }: {
  action: (fd: FormData) => Promise<void>; customer?: Customer; cancelHref: string;
  /** new customers: the owner's default (Settings › Customers), used when the field is left blank */
  defaultCreditLimit?: number;
  /** only the owner sets credit limits; others see the limit read-only (the server ignores it from them too) */
  canSetCreditLimit?: boolean;
  /** v9: the GST lookup service is ready (fills the name and address from the GSTIN) */
  lookup?: boolean;
  /** new customers: the name is like an existing customer's, so offer "Create anyway" */
  offerCreateAnyway?: boolean;
}) {
  const limitText = (n: number) => (n > 0 ? `₹${n.toLocaleString("en-IN")}` : "No limit");
  return (
    <form action={action} className="space-y-4">
      <FormSection title="Who they are" description="Name, contact and address as printed on quotations and invoices.">
        <Field label="Name" required className="sm:col-span-2" hint={`${PARTY_NAME_HINT}.`}><Input name="name" required maxLength={200} defaultValue={customer?.name} data-help="customer-name" /></Field>
        <Field label="Type" required>
          <Select name="type" defaultValue={customer?.type ?? "customer"} data-help="customer-type">
            {Object.entries(CUSTOMER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Contact person"><Input name="contactPerson" maxLength={120} defaultValue={customer?.contactPerson ?? ""} /></Field>
        <Field label="Phone"><Input name="phone" type="tel" maxLength={30} defaultValue={customer?.phone ?? ""} data-help="customer-phone" /></Field>
        <Field label="Email" hint="Used for quotations and payment reminders"><Input name="email" type="email" maxLength={160} defaultValue={customer?.email ?? ""} data-help="customer-email" /></Field>
        <GstinFormField name="gstin" defaultValue={customer?.gstin} lookup={lookup} dataHelp="customer-gstin" fill={{ name: "name", address: "address", city: "city", state: "state" }} />
        <Field label="City"><Input name="city" maxLength={80} defaultValue={customer?.city ?? ""} /></Field>
        <Field label="State" hint="Decides CGST + SGST (Tamil Nadu) or IGST (other states) on invoices. When a GSTIN is entered, its state is used.">
          <Select name="state" defaultValue={gstState(customer?.gstin, customer?.state ?? "Tamil Nadu").name || "Tamil Nadu"} data-help="customer-state">
            {Object.entries(GST_STATE_CODES).sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => <option key={code} value={name}>{name} ({code})</option>)}
          </Select>
        </Field>
        <Field label="Address" className="sm:col-span-2"><Textarea name="address" defaultValue={customer?.address ?? ""} data-help="customer-address" /></Field>
      </FormSection>
      <FormSection title="Credit and reminders" description="Used for due dates, credit checks and automatic payment reminders.">
        <Field label="Payment terms (days)" required><Input name="paymentTermsDays" data-help="customer-payment-terms" type="number" min={0} max={365} required inputMode="numeric" className="text-right" defaultValue={customer?.paymentTermsDays ?? 30} /></Field>
        {canSetCreditLimit ? <Field label="Credit limit (₹)" hint={customer ? "0 means no limit" : `Leave blank for the default (${defaultCreditLimit > 0 ? `₹${defaultCreditLimit.toLocaleString("en-IN")}` : "no limit"}). 0 means no limit`}>
          <Input name="creditLimit" data-help="customer-credit-limit" type="number" min={0} step="1" inputMode="numeric" className="text-right"
            defaultValue={customer ? customer.creditLimit : ""} placeholder={customer ? undefined : String(defaultCreditLimit)} />
        </Field> : (
          <Field label="Credit limit" hint="Only the owner can change the credit limit">
            <Input value={limitText(customer ? Number(customer.creditLimit) : defaultCreditLimit)} readOnly disabled data-help="customer-credit-limit" />
          </Field>
        )}
        <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2" data-help="customer-reminders">
          <input type="checkbox" name="autoReminders" defaultChecked={customer?.autoReminders ?? true} className="icon-sm accent-brand-600" />
          Send automatic payment reminders
        </label>
        {customer && (
          <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2" data-help="customer-active">
            <input type="checkbox" name="active" defaultChecked={customer.active} className="icon-sm accent-brand-600" /> Active
          </label>
        )}
        <Field label="Notes" className="sm:col-span-2"><Textarea name="notes" defaultValue={customer?.notes ?? ""} /></Field>
      </FormSection>
      <FormFooter cancelHref={cancelHref}>
        {!customer && offerCreateAnyway && (
          // after the similar-name warning: the same form, saved with confirmSimilar=1
          <SubmitButton variant="secondary" name="confirmSimilar" value="1" pendingText="Saving…">Create anyway</SubmitButton>
        )}
        <SubmitButton pendingText="Saving…" data-help="customer-save">{customer ? "Save changes" : "Create customer"}</SubmitButton>
      </FormFooter>
    </form>
  );
}
