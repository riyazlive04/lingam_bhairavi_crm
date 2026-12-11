/**
 * Settings section (admin): standard terms, default AMC fees and AMC package inclusions (Annexure B) per offer
 * type, stored as JSON in settings key "offerTemplates" (no schema change). Blank keeps the built-in template wording.
 * Self-loading server component. Maintainer: Sirah Digital.
 */
import { getDb } from "@/db";
import { Field, Input, Textarea } from "@/components/ui";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import {
  DEFAULT_AMC_FEES, DEFAULT_AMC_INCLUSIONS, DEFAULT_OFFER_TEMPLATES, OFFER_TYPES, OFFER_TYPE_LABEL, amcInclusionsFor, amcTierLabel,
  getOfferTemplateOverrides, type AmcInclusion,
} from "@/lib/offer-templates";
import { saveOfferTemplates } from "../document-actions";

const INCLUDES: { key: keyof Omit<AmcInclusion, "visitsPerYear">; name: string; label: string }[] = [
  { key: "reports", name: "reports", label: "Service reports" },
  { key: "qrRegister", name: "qr", label: "QR asset register" },
  { key: "staffDemo", name: "demo", label: "Staff demonstration" },
  { key: "prioritySupport", name: "priority", label: "Priority support" },
];

export async function OfferTemplatesSettings() {
  const db = await getDb();
  const o = await getOfferTemplateOverrides(db);
  return (
    <form action={saveOfferTemplates} id="offer-templates" data-help="settings-offer-templates" className="scroll-mt-24 space-y-4">
      {OFFER_TYPES.map((t) => {
        const inc = amcInclusionsFor(t, o);
        return (
          <FormSection key={t} title={`${OFFER_TYPE_LABEL[t]}: terms and AMC packages`}
            description="Leave blank to use the standard template. A quotation whose own terms were edited keeps them.">
            <Field label="Standard terms" className="sm:col-span-2" hint="One term per line. Payment, delivery, warranty, validity, GST and exclusions.">
              <Textarea name={`terms_${t}`} rows={6} maxLength={10000} defaultValue={o[t]?.terms?.join("\n") ?? ""}
                placeholder={DEFAULT_OFFER_TEMPLATES[t].terms.join("\n")} />
            </Field>
            {[1, 2, 3].map((y, i) => (
              <fieldset key={y} className="space-y-2 rounded-lg border border-line p-3 sm:col-span-2" data-help="settings-amc-package">
                <legend className="px-1 text-sm font-medium text-ink">{amcTierLabel(y)}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Annual fee (₹)">
                    <Input type="number" name={`fee_${t}_${y}`} min={0} step="1" inputMode="decimal" className="text-right"
                      defaultValue={o[t]?.amcAnnualFees?.[i] ?? ""} placeholder={String(DEFAULT_AMC_FEES[t][i])} />
                  </Field>
                  <Field label="Scheduled visits per year">
                    <Input type="number" name={`visits_${t}_${y}`} min={0} max={52} step="1" inputMode="numeric" className="text-right"
                      defaultValue={inc[i].visitsPerYear} placeholder={String(DEFAULT_AMC_INCLUSIONS[i].visitsPerYear)} />
                  </Field>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {INCLUDES.map((c) => (
                    <label key={c.key} className="flex items-center gap-2 text-sm text-ink">
                      <input type="checkbox" name={`${c.name}_${t}_${y}`} defaultChecked={inc[i][c.key]} className="icon-sm accent-brand-600" />
                      {c.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
          </FormSection>
        );
      })}
      <FormFooter note="Used for new prints and for “Add standard options” on a quotation. Unticked items print as Optional or Standard.">
        <SubmitButton pendingText="Saving…">Save offer templates</SubmitButton>
      </FormFooter>
    </form>
  );
}
