import { getDb } from "@/db";
import { COMPANIES, COMPANY_KEYS, companySettingKey, parseCompany } from "@/lib/companies";
import { requireUser } from "@/lib/auth";
import { Field, Flash, Input, Select, Textarea } from "@/components/ui";
import { Callout, FilterPills, FormFooter, FormSection, type FilterPillItem } from "@/components/patterns";
import { APPROVAL_MODES, APPROVAL_MODE_LABEL } from "@/lib/pricing";
import { SubmitButton } from "@/components/submit-button";
import { savePricing, saveCompany, saveEveningReport, sendEveningReportNow } from "./actions";
import { smtpConfigured } from "@/lib/email";
import { EVENING_EARLIEST, EVENING_LATEST, eveningRecipients } from "@/lib/evening-report";
import { activeAdmins, lastEveningSentDate, loadEveningSettings } from "@/lib/evening-report-server";
import { fmtDate } from "@/lib/format";
import { SettingsForm } from "./_components/settings-form";
import { readSetting, toCompanyForm, toPricingForm } from "./_lib/settings";
import { OfferTemplatesSettings } from "../quotations/_components/offer-templates-settings"; // v5 customer documents

export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; company?: string }> }) {
  await requireUser("settings", "company");
  const sp = await searchParams;
  const db = await getDb();
  // v7 two companies: each has its own profile (name, address, GSTIN, bank, terms); pricing is shared
  const co = parseCompany(sp.company);
  const [companyRaw, pricingRaw, evening, admins, eveningLast] = await Promise.all([
    readSetting(db, companySettingKey("company", co)), readSetting(db, "pricing"), loadEveningSettings(db), activeAdmins(db), lastEveningSentDate(db),
  ]);
  const smtp = smtpConfigured();
  const eveningTo = eveningRecipients({ recipients: "" }, admins);
  const c = toCompanyForm(companyRaw, co);
  const companyPills: FilterPillItem[] = COMPANY_KEYS.map((k) => ({ label: COMPANIES[k].name, href: k === "lbe" ? "/settings" : `/settings?company=${k}`, active: k === co }));
  const p = toPricingForm(pricingRaw);

  return (
    <>
      <div className="space-y-8">
        <Flash ok={sp.ok} err={sp.err} />

        <div data-help="settings-company-pick"><FilterPills label="Company" items={companyPills} /></div>
        <SettingsForm action={saveCompany} data-help="settings-company" className="space-y-4" key={co}>
          <input type="hidden" name="company" value={co} />
          <FormSection title={`Company profile: ${COMPANIES[co].name}`} description="Printed on this company's quotations, invoices and emails.">
            <Field label="Company name" required><Input data-help="settings-company-name" name="name" required maxLength={200} defaultValue={c.name} /></Field>
            <Field label="Tagline"><Input name="tagline" maxLength={200} defaultValue={c.tagline} /></Field>
            <Field label="Address" className="sm:col-span-2"><Textarea data-help="settings-company-address" name="address" rows={2} maxLength={1000} defaultValue={c.address} /></Field>
            <Field label="GSTIN"><Input data-help="settings-gstin" name="gstin" maxLength={15} defaultValue={c.gstin} className="uppercase" autoCapitalize="characters" /></Field>
            <Field label="Phone"><Input name="phone" type="tel" maxLength={60} defaultValue={c.phone} /></Field>
            <Field label="Second phone"><Input name="phone2" type="tel" maxLength={60} defaultValue={c.phone2} /></Field>
            <Field label="Email"><Input name="email" type="email" maxLength={160} defaultValue={c.email} /></Field>
            <Field label="Second email" hint="Printed next to the first email on every document"><Input name="email2" type="email" maxLength={160} defaultValue={c.email2} /></Field>
            <Field label="Website"><Input name="website" maxLength={200} defaultValue={c.website} placeholder="https://" /></Field>
            <Field label="Brand on offers" hint="Printed as the letterhead on quotations and offers. Blank uses Chakraa Fire."><Input data-help="settings-brand" name="brand" maxLength={60} defaultValue={c.brand} placeholder="Chakraa Fire" /></Field>
            <Field label="Central contact" hint="Printed on every customer copy for verification and negotiation, instead of the salesperson's phone or email."><Input data-help="settings-central-contact" name="centralContact" maxLength={300} defaultValue={c.centralContact} placeholder="Central office, phone and email" /></Field>
          </FormSection>
          <FormSection title="Bank details" description="Shown on invoices so customers know where to pay.">
            <Field label="Account name"><Input data-help="settings-bank" name="bankAccountName" maxLength={120} defaultValue={c.bank.accountName} /></Field>
            <Field label="Bank name"><Input name="bankName" maxLength={120} defaultValue={c.bank.bankName} /></Field>
            <Field label="Account number"><Input name="bankAccountNo" maxLength={40} defaultValue={c.bank.accountNo} inputMode="numeric" /></Field>
            <Field label="IFSC"><Input name="bankIfsc" maxLength={11} defaultValue={c.bank.ifsc} className="uppercase" autoCapitalize="characters" /></Field>
            <Field label="Branch"><Input name="bankBranch" maxLength={120} defaultValue={c.bank.branch} /></Field>
            <Field label="UPI ID" hint="Optional. When set, invoices and quotations print a “Scan to pay” UPI QR for the amount."><Input data-help="settings-upi" name="upiId" maxLength={120} defaultValue={c.upiId} placeholder="name@bank" autoCapitalize="none" /></Field>
          </FormSection>
          <FormSection title="Document terms" columns={1}>
            <Field label="Default quotation terms" hint="One term per line. Copied into each new quotation, where it can still be edited.">
              <Textarea data-help="settings-quote-terms" name="quoteTerms" rows={8} maxLength={10000} defaultValue={c.quoteTerms} />
            </Field>
            <Field label="Purchase order terms" hint="One term per line. Copied into each new purchase order. Blank uses the standard purchase order terms.">
              <Textarea data-help="settings-po-terms" name="poTerms" rows={4} maxLength={5000} defaultValue={c.poTerms} />
            </Field>
            <Field label="Delivery challan terms" hint="Printed under Terms and Conditions on every delivery challan. Blank prints “This DC Raised as per Quotation”.">
              <Textarea data-help="settings-dc-terms" name="dcTerms" rows={2} maxLength={5000} defaultValue={c.dcTerms} />
            </Field>
            <Field label="Invoice declaration" hint="Printed under Declaration on tax invoices. Blank prints the standard declaration.">
              <Textarea data-help="settings-declaration" name="declaration" rows={2} maxLength={1000} defaultValue={c.declaration} />
            </Field>
          </FormSection>
          <FormFooter note="Changes apply to documents created from now on.">
            <SubmitButton data-help="settings-company-save" pendingText="Saving…">Save company profile</SubmitButton>
          </FormFooter>
        </SettingsForm>

        <OfferTemplatesSettings />

        <SettingsForm action={savePricing} id="pricing" data-help="settings-pricing" className="scroll-mt-24 space-y-4">
          <FormSection title="Pricing defaults" description="How new quotation lines are priced and when they need approval.">
            <Field label="Default markup over latest cost (%)" hint="Suggested supply rate = cost × (1 + markup)">
              <Input data-help="settings-markup" type="number" name="defaultMarkupPct" min={0} max={500} step="0.1" required inputMode="decimal" className="text-right" defaultValue={p.defaultMarkupPct} />
            </Field>
            <Field label="Minimum margin (%)" hint="Quotations below this margin are flagged">
              <Input data-help="settings-min-margin" type="number" name="minMarginPct" min={0} max={100} step="0.1" required inputMode="decimal" className="text-right" defaultValue={p.minMarginPct} />
            </Field>
            <Field label="GST (%)">
              <Input data-help="settings-gst" type="number" name="gstPct" min={0} max={100} step="0.01" required inputMode="decimal" className="text-right" defaultValue={p.gstPct} />
            </Field>
            <Field label="Quotation validity (days)">
              <Input data-help="settings-validity" type="number" name="quoteValidityDays" min={1} max={365} step={1} required inputMode="numeric" className="text-right" defaultValue={p.quoteValidityDays} />
            </Field>
            <Field label="Approval before sending" className="sm:col-span-2"
              hint="When a quotation needs approval, it cannot be marked sent, emailed or marked won until an admin approves it. “Only below minimum margin” covers lines below cost or under the minimum margin.">
              <Select data-help="settings-approval-mode" name="approvalMode" defaultValue={p.approvalMode}>
                {APPROVAL_MODES.map((m) => <option key={m} value={m}>{APPROVAL_MODE_LABEL[m]}{m === "below_margin" ? " (recommended)" : ""}</option>)}
              </Select>
            </Field>
            <Field label="No approval needed below (₹, grand total)" hint="Small quotations under this amount go straight to the client without the owner's approval. 0 means every quotation follows the rule above.">
              <Input data-help="settings-no-approval-below" type="number" name="noApprovalBelow" min={0} step={1} inputMode="numeric" className="text-right" defaultValue={p.noApprovalBelow} />
            </Field>
            <Field label="Our labour cost (% of erection charged)" hint="Used in the quotation estimate. 60 means our labour costs us 60% of the erection we charge the client.">
              <Input data-help="settings-labour-cost" type="number" name="labourCostPctOfErection" min={0} max={200} step="0.1" required inputMode="decimal" className="text-right" defaultValue={p.labourCostPctOfErection} />
            </Field>
            <Field label="Transport and overheads (% of quoted value)" hint="Used in the quotation estimate for transport, site overheads and finance cost.">
              <Input data-help="settings-overheads" type="number" name="overheadPct" min={0} max={50} step="0.1" required inputMode="decimal" className="text-right" defaultValue={p.overheadPct} />
            </Field>
          </FormSection>
          <FormFooter>
            <SubmitButton data-help="settings-pricing-save" pendingText="Saving…">Save pricing</SubmitButton>
          </FormFooter>
        </SettingsForm>

        <SettingsForm action={saveEveningReport} id="evening-report" data-help="settings-evening" className="scroll-mt-24 space-y-4">
          <FormSection title="Evening report email" description="The Owner's report for the day, sent by email at the end of the day.">
            {!smtp && (
              <Callout tone="warning" title="Email settings are needed" className="sm:col-span-2">
                Email is not set up on the server yet, so the evening report can&apos;t be sent. Ask Sirah Digital to add the SMTP settings
                (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM). Until then you can still read the same report under Reports, Owner&apos;s report.
              </Callout>
            )}
            <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2" data-help="settings-evening-enabled">
              <input type="checkbox" name="enabled" defaultChecked={evening.enabled} className="icon-sm accent-brand-600" /> Email the day&apos;s report every evening
            </label>
            <Field label="Send to" className="sm:col-span-2"
              hint={eveningTo.emails.length
                ? `Leave blank to send to every active admin: ${eveningTo.emails.join(", ")}. Separate several emails with commas.`
                : "Leave blank to send to every active admin with a real email address (none yet). Separate several emails with commas."}>
              <Textarea data-help="settings-evening-recipients" name="recipients" rows={2} maxLength={2000} defaultValue={evening.recipients} placeholder="owner@example.com, accounts@example.com" />
            </Field>
            <Field label="Time (IST)" hint={`Between ${EVENING_EARLIEST} and ${EVENING_LATEST}. The email goes out within 15 minutes after this time.`}>
              <Input data-help="settings-evening-time" type="time" name="time" required min={EVENING_EARLIEST} max={EVENING_LATEST} step={900} defaultValue={evening.time} />
            </Field>
            <p className="self-end text-caption text-ink-soft">{eveningLast ? `Last sent on ${fmtDate(eveningLast)}.` : "Not sent yet."}</p>
          </FormSection>
          <FormFooter note="Addresses ending in .local are skipped.">
            <SubmitButton variant="secondary" formAction={sendEveningReportNow} formNoValidate disabled={!smtp} pendingText="Sending…" data-help="settings-evening-send-now"
              title={smtp ? "Sends today's report now to the people above, as saved" : "Email settings are needed first"}>Send today&apos;s report now</SubmitButton>
            <SubmitButton data-help="settings-evening-save" pendingText="Saving…">Save evening report</SubmitButton>
          </FormFooter>
        </SettingsForm>
      </div>
    </>
  );
}
