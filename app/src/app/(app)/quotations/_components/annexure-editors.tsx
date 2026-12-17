/**
 * Quotation "Offer and annexures" tab: offer type and brand, Annexure B (AMC options, one selected),
 * Annexure C (refill rate schedule, never in the BOQ totals) and the technical BOQ panel.
 * Self-loading server component; every form posts to document-actions. Maintainer: Sirah Digital.
 */
import { parseCompany } from "@/lib/companies";
import { asc, eq } from "drizzle-orm";
import { CheckCircle2, FileText, FireExtinguisher, Plus, Printer, ShieldCheck, Trash2, Wand2 } from "lucide-react";
import { getDb } from "@/db";
import { quotationAmcOptions, quotationRefillSchedule, users } from "@/db/schema";
import { canApproveTechBoq, canWrite, type Who } from "@/lib/rbac";
import type { Role } from "@/lib/constants";
import { money, money0, qty } from "@/lib/format";
import { getCompanySettings } from "@/lib/quotations";
import { isQuoteLocked } from "@/lib/price-controls";
import {
  OFFER_TYPES, OFFER_TYPE_LABEL, amcTierLabel, parseOfferType, parseTechBoqStatus, refillLabel, refillRowAmount, refillTotals,
} from "@/lib/offer-templates";
import { Field, Input, LinkButton, Select, cx } from "@/components/ui";
import { Callout, ConfirmButton, SectionCard, StatusPill, SummaryRows } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import {
  addStandardRefillRows, deleteAmcOption, deleteRefillRow, loadDefaultAmcOptions, saveAmcOption, saveOfferSettings, saveRefillRow, selectAmcOption,
} from "../document-actions";
import { OfferTechBoqPanel, type TechBoqLine } from "./offer-tech-boq-panel";

type QuoteLike = {
  id: number; status: string; issuedAt: Date | null; offerType: string; brand: string | null; company?: string | null;
  techBoqStatus: string; techBoqNote: string | null; techBoqApprovedBy: number | null; techBoqApprovedAt: Date | null;
};

const small = "h-9 text-right tabular-nums";
const check = "flex items-center gap-2 text-sm text-ink";

export async function OfferDocumentsTab({ q, lines, role, who }: { q: QuoteLike; lines: TechBoqLine[]; role: Role; who?: Who }) {
  const db = await getDb();
  const [amc, refill, company, [decider]] = await Promise.all([
    db.select().from(quotationAmcOptions).where(eq(quotationAmcOptions.quotationId, q.id)).orderBy(asc(quotationAmcOptions.sortOrder), asc(quotationAmcOptions.termYears), asc(quotationAmcOptions.id)),
    db.select().from(quotationRefillSchedule).where(eq(quotationRefillSchedule.quotationId, q.id)).orderBy(asc(quotationRefillSchedule.sortOrder), asc(quotationRefillSchedule.id)),
    getCompanySettings(db, parseCompany(q.company)),
    q.techBoqApprovedBy != null ? db.select({ name: users.name }).from(users).where(eq(users.id, q.techBoqApprovedBy)) : Promise.resolve([]),
  ]);
  const editable = !isQuoteLocked(q); // v5: sent/issued quotes are locked, changes go through Revise
  const can = canWrite(who ?? role, "quotations") && editable;
  const offerType = parseOfferType(q.offerType);
  const rt = refillTotals(refill);

  return (
    <div className="space-y-4">
      {!editable && canWrite(who ?? role, "quotations") && (
        <Callout tone="info" title="Issued to the customer">
          The offer, annexures and technical BOQ are locked as sent. To change them, use Revise to make a new revision.
        </Callout>
      )}
      {/* ---------------- offer type and brand */}
      <SectionCard id="offer" title="Offer document" icon={FileText} dataHelp="quote-offer-type"
        description="Choose the template the customer copy prints with. Fire alarm and extinguisher offers follow the techno-commercial layout with annexures."
        actions={<LinkButton href={`/quotations/${q.id}/print`} variant="secondary" size="sm"><Printer className="icon-sm" aria-hidden /> Print</LinkButton>}>
        {can ? (
          <form action={saveOfferSettings} className="space-y-4">
            <input type="hidden" name="id" value={q.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Offer type">
                <Select name="offerType" defaultValue={offerType}>
                  {OFFER_TYPES.map((t) => <option key={t} value={t}>{OFFER_TYPE_LABEL[t]}</option>)}
                </Select>
              </Field>
              <Field label="Brand on the letterhead" hint={`Leave blank for the company brand (${company.brand}).`}>
                <Input name="brand" maxLength={60} defaultValue={q.brand ?? ""} placeholder={company.brand} />
              </Field>
            </div>
            <div className="flex justify-end"><SubmitButton variant="secondary" pendingText="Saving…">Save offer type</SubmitButton></div>
          </form>
        ) : (
          <SummaryRows rows={[["Offer type", OFFER_TYPE_LABEL[offerType]], ["Brand", q.brand || company.brand]]} />
        )}
        {!company.centralContact && (
          <Callout tone="warning" className="mt-3" title="No central contact set">
            Customer copies print the central office contact, not the salesperson. An admin can set it under Settings, Company profile.
          </Callout>
        )}
      </SectionCard>

      {/* ---------------- Annexure B: AMC options */}
      <SectionCard id="amc" title="Annexure B: service contract options" icon={ShieldCheck} count={amc.length} dataHelp="quote-amc-options"
        description="1, 2 and 3 year AMC packages printed as a comparison table. Mark the one the customer chose."
        actions={can && amc.length < 3 && (
          <form action={loadDefaultAmcOptions}>
            <input type="hidden" name="id" value={q.id} />
            <SubmitButton variant="secondary" size="sm" pendingText="Adding…"><Wand2 className="icon-sm" aria-hidden /> Add standard options</SubmitButton>
          </form>
        )}
        empty={amc.length === 0 && !can && "No AMC options on this quotation."}>
        <div className="space-y-3">
          {amc.map((o) => (
            <div key={o.id} data-opt-row="" className={cx("rounded-xl border p-3", o.selected ? "border-brand-500 bg-brand-50/40 dark:bg-brand-800/20" : "border-line")}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-ink">{amcTierLabel(o.termYears)} <span className="font-normal text-ink-soft">· total {money0(o.total)}</span></p>
                {o.selected && <StatusPill semantic="success" label="Selected by customer" noDot />}
              </div>
              {can ? (
                <form action={saveAmcOption} className="space-y-3">
                  <input type="hidden" name="id" value={q.id} />
                  <input type="hidden" name="optionId" value={o.id} />
                  <AmcFields o={o} />
                  <div className="flex flex-wrap justify-end gap-2">
                    <SubmitButton variant="secondary" size="sm" pendingText="Saving…">Save</SubmitButton>
                  </div>
                </form>
              ) : (
                <p className="text-sm text-ink-soft">
                  {money0(o.annualFee)} a year · {o.visitsPerYear} visits a year
                  {[o.reports && "reports", o.qrRegister && "QR register", o.staffDemo && "staff demo", o.prioritySupport && "priority support"].filter(Boolean).map((x) => ` · ${x}`).join("")}
                </p>
              )}
              {can && (
                <div className="mt-2 flex flex-wrap justify-end gap-2 border-t border-line pt-2">
                  <form action={selectAmcOption}>
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="optionId" value={o.id} />
                    <SubmitButton variant="ghost" size="sm" pendingText="Saving…"><CheckCircle2 className="icon-sm" aria-hidden /> {o.selected ? "Clear selection" : "Mark selected"}</SubmitButton>
                  </form>
                  <form action={deleteAmcOption}>
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="optionId" value={o.id} />
                    <ConfirmButton variant="ghost" size="sm" className="text-danger" confirmVariant="danger" confirm={`Remove the ${amcTierLabel(o.termYears)} option?`} confirmLabel="Yes, remove" pendingText="Removing…" data-opt-remove="">
                      <Trash2 className="icon-sm" aria-hidden /> Remove
                    </ConfirmButton>
                  </form>
                </div>
              )}
            </div>
          ))}
          {can && (
            <details className="rounded-xl border border-dashed border-line-strong p-3" open={amc.length === 0}>
              <summary className="cursor-pointer text-sm font-medium text-brand-700 dark:text-brand-300">Add an option by hand</summary>
              <form action={saveAmcOption} className="mt-3 space-y-3">
                <input type="hidden" name="id" value={q.id} />
                <AmcFields o={{ termYears: amc.length ? Math.min(3, Math.max(...amc.map((x) => x.termYears)) + 1) : 1, annualFee: 0, visitsPerYear: 4, reports: true, qrRegister: false, staffDemo: false, prioritySupport: false }} />
                <div className="flex justify-end"><SubmitButton variant="secondary" size="sm" pendingText="Adding…"><Plus className="icon-sm" aria-hidden /> Add option</SubmitButton></div>
              </form>
            </details>
          )}
        </div>
      </SectionCard>

      {/* ---------------- Annexure C: refill rate schedule */}
      <SectionCard id="refill" title="Annexure C: refilling rate schedule" icon={FireExtinguisher} count={refill.length} dataHelp="quote-refill-schedule"
        description="Refill and pressure-test rates for the customer's existing extinguishers. Printed as its own annexure and never added to the quotation total."
        actions={can && (
          <form action={addStandardRefillRows}>
            <input type="hidden" name="id" value={q.id} />
            <SubmitButton variant="secondary" size="sm" pendingText="Adding…"><Wand2 className="icon-sm" aria-hidden /> Add standard rows</SubmitButton>
          </form>
        )}
        empty={refill.length === 0 && !can && "No refill schedule on this quotation."}>
        <div className="space-y-3">
          {refill.map((r) => (
            <div key={r.id} data-opt-row="" className="rounded-xl border border-line p-3">
              {can ? (
                <>
                  <form action={saveRefillRow} className="space-y-3">
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="rowId" value={r.id} />
                    <RefillFields r={r} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm text-ink-soft tabular-nums">Amount {money(refillRowAmount(r))}</span>
                      <SubmitButton variant="secondary" size="sm" pendingText="Saving…">Save</SubmitButton>
                    </div>
                  </form>
                  <form action={deleteRefillRow} className="mt-2 flex justify-end border-t border-line pt-2">
                    <input type="hidden" name="id" value={q.id} />
                    <input type="hidden" name="rowId" value={r.id} />
                    <ConfirmButton variant="ghost" size="sm" className="text-danger" confirmVariant="danger" confirm={`Remove ${refillLabel(r)}?`} confirmLabel="Yes, remove" pendingText="Removing…" data-opt-remove="">
                      <Trash2 className="icon-sm" aria-hidden /> Remove
                    </ConfirmButton>
                  </form>
                </>
              ) : (
                <p className="flex justify-between gap-3 text-sm">
                  <span className="text-ink">{refillLabel(r)} <span className="text-ink-soft">· {qty(r.qty)} × {money(r.refillRate)}{r.hptRate ? ` + HPT ${money(r.hptRate)}` : ""}</span></span>
                  <span className="tabular-nums">{money(refillRowAmount(r))}</span>
                </p>
              )}
            </div>
          ))}
          {refill.length > 0 && (
            <p className="text-right text-sm text-ink-soft tabular-nums">{qty(rt.qty)} extinguishers · schedule total <strong className="text-ink">{money(rt.total)}</strong> (not in the quotation total)</p>
          )}
          {can && (
            <details className="rounded-xl border border-dashed border-line-strong p-3" open={refill.length === 0}>
              <summary className="cursor-pointer text-sm font-medium text-brand-700 dark:text-brand-300">Add a row by hand</summary>
              <form action={saveRefillRow} className="mt-3 space-y-3">
                <input type="hidden" name="id" value={q.id} />
                <RefillFields r={{ extinguisherType: "", capacity: "", qty: 1, refillRate: 0, hptRate: 0, frequencyMonths: 12, nextDue: null, remarks: "" }} />
                <div className="flex justify-end"><SubmitButton variant="secondary" size="sm" pendingText="Adding…"><Plus className="icon-sm" aria-hidden /> Add row</SubmitButton></div>
              </form>
            </details>
          )}
        </div>
      </SectionCard>

      {/* ---------------- technical BOQ */}
      <OfferTechBoqPanel quotationId={q.id} lines={lines} status={parseTechBoqStatus(q.techBoqStatus)} note={q.techBoqNote}
        decidedByName={decider?.name ?? null} decidedAt={q.techBoqApprovedAt}
        canFlag={canWrite(who ?? role, "quotations") || canApproveTechBoq(role)} canDecide={canApproveTechBoq(role)} editable={editable} from="quote" />
      <p className="text-right">
        <LinkButton href={`/tech-boq/${q.id}`} variant="ghost" size="sm"><Printer className="icon-sm" aria-hidden /> Technical BOQ (no prices)</LinkButton>
      </p>
    </div>
  );
}

function AmcFields({ o }: { o: { termYears: number; annualFee: number; visitsPerYear: number; reports: boolean; qrRegister: boolean; staffDemo: boolean; prioritySupport: boolean } }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Term (years)">
          <Select name="termYears" defaultValue={String(o.termYears)}>
            {[1, 2, 3, 4, 5].map((y) => <option key={y} value={y}>{amcTierLabel(y)}</option>)}
          </Select>
        </Field>
        <Field label="Annual fee (₹)">
          <Input type="number" name="annualFee" min={0} step="1" inputMode="decimal" required className={small} defaultValue={o.annualFee} />
        </Field>
        <Field label="Visits a year">
          <Input type="number" name="visitsPerYear" min={0} max={52} step="1" inputMode="numeric" required className={small} defaultValue={o.visitsPerYear} />
        </Field>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className={check}><input type="checkbox" name="reports" defaultChecked={o.reports} /> Service reports</label>
        <label className={check}><input type="checkbox" name="qrRegister" defaultChecked={o.qrRegister} /> QR asset register</label>
        <label className={check}><input type="checkbox" name="staffDemo" defaultChecked={o.staffDemo} /> Staff demonstration</label>
        <label className={check}><input type="checkbox" name="prioritySupport" defaultChecked={o.prioritySupport} /> Priority support</label>
      </div>
    </>
  );
}

function RefillFields({ r }: { r: { extinguisherType: string; capacity: string | null; qty: number; refillRate: number; hptRate: number; frequencyMonths: number; nextDue: string | null; remarks: string | null } }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Field label="Type" required><Input name="extinguisherType" maxLength={80} required defaultValue={r.extinguisherType} placeholder="ABC, CO2, Foam" /></Field>
      <Field label="Capacity"><Input name="capacity" maxLength={40} defaultValue={r.capacity ?? ""} placeholder="6 kg" /></Field>
      <Field label="Qty"><Input type="number" name="qty" min={0} step="any" inputMode="decimal" className={small} defaultValue={r.qty} /></Field>
      <Field label="Refill rate (₹)"><Input type="number" name="refillRate" min={0} step="0.01" inputMode="decimal" className={small} defaultValue={r.refillRate} /></Field>
      <Field label="HPT rate (₹)"><Input type="number" name="hptRate" min={0} step="0.01" inputMode="decimal" className={small} defaultValue={r.hptRate} /></Field>
      <Field label="Every (months)"><Input type="number" name="frequencyMonths" min={1} max={120} step="1" inputMode="numeric" className={small} defaultValue={r.frequencyMonths} /></Field>
      <Field label="Next due"><Input type="date" name="nextDue" defaultValue={r.nextDue ?? ""} /></Field>
      <Field label="Remarks"><Input name="remarks" maxLength={500} defaultValue={r.remarks ?? ""} /></Field>
    </div>
  );
}
