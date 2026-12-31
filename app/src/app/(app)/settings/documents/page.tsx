import { getDb } from "@/db";
import { COMPANIES, COMPANY_KEYS, parseCompany } from "@/lib/companies";
import { requireUser } from "@/lib/auth";
import { Field, Flash, Input, Table, Td, Textarea, Th } from "@/components/ui";
import { FilterPills, FormFooter, FormSection, type FilterPillItem } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { BRAND_IMAGE_ACCEPT, getDocBranding, getForm3Settings } from "@/lib/document-settings";
import { DEFAULT_DIVISION } from "@/lib/form3";
import { STANDARD_REFILL_ROWS, getRefillRateCard } from "@/lib/offer-templates";
import { saveCashBillSettings, saveDocBranding, saveForm3Settings, saveLayoutSheetSettings, saveRefillRateCard, saveTrainingDefaults } from "../document-actions";
import { LEGEND_LABEL_MAX, LAYOUT_NOTES_MAX, getLayoutSheetSettings, legendDefaultLabel } from "@/lib/layout-sheet";
import { LegendSymbol } from "../../site-surveys/_components/legend-symbols";
import { CASH_BILL_DEFAULT_PAYMENT_NOTE, getCashBillSettings } from "@/lib/cash-bill";
import { getTrainingDefaults } from "@/lib/training-report";
import { TrainingSectionFields } from "../../training-reports/_components/section-fields";

export const metadata = { title: "Document settings" };

const IMAGES = [
  { key: "logo", label: "Logo", hint: "Printed at the top of quotations, invoices and the public verification page. Wide PNG with a transparent or white background works best." },
  { key: "signature", label: "Signature", hint: "Printed above “Authorised signatory” when printing is switched on below." },
  { key: "stamp", label: "Company stamp", hint: "Printed next to the signature when printing is switched on below." },
  { key: "wordmark", label: "Purchase order and challan logo", hint: "Printed at the top left of purchase orders and delivery challans. Blank uses the Chakraa Fire wordmark." },
  { key: "partners", label: "Partner brand logos (optional)", hint: "One wide image with the partner brand logos, printed at the top right of quotations. Leave blank to use Linga Bhairavi's own strip (Chakraa Fire, 3M, Kirloskar, Honeywell, Kanex, Glyptic)." },
] as const;

/**
 * Owner settings for customer documents: logo, authorised signatory, signature and stamp, the refill rate card
 * (Annexure C) and the Form 3 divisions. Stored as JSON in the settings table. Owner (admin) only.
 */
export default async function DocumentSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; company?: string }> }) {
  await requireUser("settings", "documents");
  const sp = await searchParams;
  const db = await getDb();
  // v7 two companies: logo and signatory are kept per company
  const co = parseCompany(sp.company);
  const [b, card, f3, cash, training, layout] = await Promise.all([
    getDocBranding(db, co), getRefillRateCard(db), getForm3Settings(db), getCashBillSettings(db, co), getTrainingDefaults(db, co), getLayoutSheetSettings(db, co),
  ]);
  const companyPills: FilterPillItem[] = COMPANY_KEYS.map((k) => ({ label: COMPANIES[k].name, href: k === "lbe" ? "/settings/documents" : `/settings/documents?company=${k}`, active: k === co }));
  const rows = [...(card ?? STANDARD_REFILL_ROWS), ...Array.from({ length: 3 }, () => null)];
  const num = "text-right";

  return (
    <div className="space-y-8">
      <Flash ok={sp.ok} err={sp.err} />

      <div data-help="settings-doc-company"><FilterPills label="Company" items={companyPills} /></div>
      <form action={saveDocBranding} id="branding" data-help="settings-doc-branding" className="scroll-mt-24 space-y-4">
        <input type="hidden" name="company" value={co} />
        <p className="text-sm text-ink-soft">Logo and signatory for <b className="text-ink">{COMPANIES[co].name}</b> documents.{co !== "lbe" && !b.logo ? " Until a logo is uploaded, its documents print the Chakraa Fire wordmark." : ""}</p>
        <FormSection title="Authorised signatory" description="Printed under “Authorised signatory” on quotations, invoices, credit notes, purchase orders, challans and receipts.">
          <Field label="Signatory name"><Input name="signatoryName" maxLength={120} defaultValue={b.signatoryName} placeholder="For example: R. Sundaram" /></Field>
          <Field label="Designation"><Input name="signatoryDesignation" maxLength={120} defaultValue={b.signatoryDesignation} placeholder="For example: Managing Director" /></Field>
          <label className="flex items-start gap-2 text-sm text-ink sm:col-span-2" data-help="settings-print-signature">
            <input type="checkbox" name="printSignature" defaultChecked={b.printSignature} className="mt-1 icon-sm accent-brand-600" />
            <span>
              <span className="font-medium">Print signature and stamp on documents</span>
              <span className="block text-caption text-ink-soft">Off by default. When off, documents print a blank line for a wet signature.</span>
            </span>
          </label>
        </FormSection>
        <FormSection title="Logos, signature and stamp" description="PNG, JPEG or WebP, up to 300 KB each. SVG is not accepted.">
          {IMAGES.map((im) => {
            const current = b[im.key];
            return (
              <div key={im.key} className="space-y-2 sm:col-span-2">
                <Field label={im.label} hint={im.hint}>
                  <Input type="file" name={im.key} accept={BRAND_IMAGE_ACCEPT} data-help={`settings-${im.key}-upload`} />
                </Field>
                {current ? (
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="rounded-lg border border-line bg-muted p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings */}
                      <img src={current} alt={`Current ${im.label.toLowerCase()}`} className="h-14 w-auto max-w-[14rem] object-contain" />
                    </span>
                    <label className="flex items-center gap-2 text-sm text-ink">
                      <input type="checkbox" name={`remove_${im.key}`} className="icon-sm accent-brand-600" /> Remove
                    </label>
                  </div>
                ) : <p className="text-caption text-ink-faint">None uploaded.</p>}
              </div>
            );
          })}
        </FormSection>
        <FormFooter note="A new file replaces the current one. Applies to every document printed from now on.">
          <SubmitButton pendingText="Saving…">Save logo and signatory</SubmitButton>
        </FormFooter>
      </form>

      <form action={saveCashBillSettings} id="cash-bill" data-help="settings-cash-bill" className="scroll-mt-24 space-y-4">
        <input type="hidden" name="company" value={co} />
        <FormSection title="Cash bill" description={`Printed under the total in words on every ${COMPANIES[co].name} cash bill.`} columns={1}>
          <Field label="Payment note" hint={`Leave blank for the standard note: ${CASH_BILL_DEFAULT_PAYMENT_NOTE}`}>
            <Input name="paymentNote" maxLength={300} defaultValue={cash.paymentNote} />
          </Field>
        </FormSection>
        <FormFooter>
          <SubmitButton pendingText="Saving…">Save payment note</SubmitButton>
        </FormFooter>
      </form>

      <form action={saveTrainingDefaults} id="training" data-help="settings-training-text" className="scroll-mt-24 space-y-4">
        <input type="hidden" name="company" value={co} />
        <FormSection title="Fire fighting training report" description="Standard text for new training reports. Each report can still be changed on its own.">
          <TrainingSectionFields value={training} />
        </FormSection>
        <FormFooter note="Applies to training reports created from now on.">
          <SubmitButton name="reset" value="1" variant="ghost" pendingText="Resetting…">Reset to standard text</SubmitButton>
          <SubmitButton pendingText="Saving…">Save training text</SubmitButton>
        </FormFooter>
      </form>

      <form action={saveLayoutSheetSettings} id="layout-sheet" data-help="settings-layout-sheet" className="scroll-mt-24 space-y-3">
        <input type="hidden" name="company" value={co} />
        <input type="hidden" name="count" value={layout.legend.length} />
        <div>
          <h2 className="font-display text-heading font-semibold text-ink">Layout drawing sheet</h2>
          <p className="text-sm text-ink-soft">
            Legend and standard notes printed on every {COMPANIES[co].name} survey layout sheet. Change a name, untick Show to leave a symbol out,
            or change the numbers in Order to move rows.
          </p>
        </div>
        <Table>
          <thead>
            <tr><Th className="w-20">Order</Th><Th>Symbol</Th><Th>Name on the sheet</Th><Th>Show</Th></tr>
          </thead>
          <tbody>
            {layout.legend.map((r, i) => (
              <tr key={r.key}>
                <Td>
                  <input type="hidden" name={`key_${i}`} value={r.key} />
                  <Input name={`pos_${i}`} type="number" min={1} max={99} step="1" inputMode="numeric" defaultValue={i + 1} aria-label={`Order of ${r.label}`} className="w-16 text-right" />
                </Td>
                <Td><span className="inline-flex rounded-md bg-muted px-1.5 py-1 text-ink"><LegendSymbol k={r.key} className="h-5 w-10" /></span></Td>
                <Td><Input name={`label_${i}`} maxLength={LEGEND_LABEL_MAX} defaultValue={r.label} placeholder={legendDefaultLabel(r.key)} aria-label={`Name for ${legendDefaultLabel(r.key)}`} className="min-w-48" /></Td>
                <Td><input type="checkbox" name={`show_${i}`} defaultChecked={r.visible} aria-label={`Show ${r.label}`} className="icon-sm accent-brand-600" /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <Field label="Standard notes" hint={`One per line, up to ${LAYOUT_NOTES_MAX}. Printed under Notes on every layout sheet; notes typed on the print screen follow them.`}>
          <Textarea name="notes" rows={4} defaultValue={layout.notes.join("\n")} data-help="settings-layout-notes" />
        </Field>
        <FormFooter note="A blank name prints the standard name.">
          <SubmitButton name="reset" value="1" variant="ghost" pendingText="Resetting…">Reset to the standard legend</SubmitButton>
          <SubmitButton pendingText="Saving…">Save legend and notes</SubmitButton>
        </FormFooter>
      </form>

      <form action={saveRefillRateCard} id="refill-card" data-help="settings-refill-card" className="scroll-mt-24 space-y-3">
        <div>
          <h2 className="font-display text-heading font-semibold text-ink">Refill rate card (Annexure C)</h2>
          <p className="text-sm text-ink-soft">
            Rows added by “Add standard refill rows” on an extinguisher offer. Edit a row, tick Remove to delete it, or fill a blank row to add one.
            {card ? "" : " Showing the standard rows until you save your own card."}
          </p>
        </div>
        <input type="hidden" name="count" value={rows.length} />
        <Table>
          <thead>
            <tr>
              <Th>Extinguisher type</Th><Th>Capacity</Th><Th className="text-right">Refill rate (₹)</Th><Th className="text-right">HPT rate (₹)</Th>
              <Th className="text-right">Every (months)</Th><Th>Remove</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <Td><Input name={`type_${i}`} maxLength={80} defaultValue={r?.extinguisherType ?? ""} aria-label={`Row ${i + 1} extinguisher type`} placeholder={r ? undefined : "New row"} className="min-w-32" /></Td>
                <Td><Input name={`capacity_${i}`} maxLength={40} defaultValue={r?.capacity ?? ""} aria-label={`Row ${i + 1} capacity`} className="min-w-20" /></Td>
                <Td><Input name={`refill_${i}`} type="number" min={0} step="0.01" inputMode="decimal" defaultValue={r?.refillRate ?? ""} aria-label={`Row ${i + 1} refill rate`} className={`${num} min-w-24`} /></Td>
                <Td><Input name={`hpt_${i}`} type="number" min={0} step="0.01" inputMode="decimal" defaultValue={r ? r.hptRate : ""} aria-label={`Row ${i + 1} HPT rate`} className={`${num} min-w-24`} /></Td>
                <Td><Input name={`freq_${i}`} type="number" min={1} max={120} step="1" inputMode="numeric" defaultValue={r?.frequencyMonths ?? 12} aria-label={`Row ${i + 1} frequency in months`} className={`${num} min-w-20`} /></Td>
                <Td>{r ? <input type="checkbox" name={`remove_${i}`} aria-label={`Remove row ${i + 1}`} className="icon-sm accent-brand-600" /> : null}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <FormFooter note="Need more rows? Save, and three new blank rows appear.">
          {card && <SubmitButton name="reset" value="1" variant="ghost" pendingText="Resetting…">Reset to standard rows</SubmitButton>}
          <SubmitButton pendingText="Saving…">Save rate card</SubmitButton>
        </FormFooter>
      </form>

      <form action={saveForm3Settings} id="form3" data-help="settings-form3" className="scroll-mt-24 space-y-4">
        <FormSection title="Form 3 divisions" description="The Fire and Rescue Services division a fire licence application (Form 3) is addressed to." columns={1}>
          <Field label="Default division" required hint={`Prefilled on every Form 3 that has no division typed. The original default was ${DEFAULT_DIVISION}.`}>
            <Input name="defaultDivision" required maxLength={200} defaultValue={f3.defaultDivision} />
          </Field>
          <Field label="Other divisions" hint="One per line. Offered as choices on the Form 3 edit page; any other division can still be typed.">
            <Textarea name="divisions" rows={5} defaultValue={f3.divisions.filter((d) => d !== f3.defaultDivision).join("\n")} placeholder={"Dharmapuri Division, Dharmapuri\nVellore Division, Vellore"} />
          </Field>
        </FormSection>
        <FormFooter>
          <SubmitButton pendingText="Saving…">Save divisions</SubmitButton>
        </FormFooter>
      </form>
    </div>
  );
}
