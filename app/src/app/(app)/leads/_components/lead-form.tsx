"use client";
/** Fast lead capture form (walk-in counter, phone). Shows customer matches and duplicate open leads as you type. Maintainer: Sirah Digital. */
import Link from "@/components/link";
import { useMemo, useState } from "react";
import { AlertTriangle, Link2, UserCheck } from "lucide-react";
import { Button, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { ROLES } from "@/lib/constants";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import {
  DEFAULT_BRANCHES, LEAD_INTERESTS, LEAD_INTEREST_HINT, LEAD_INTEREST_LABEL, LEAD_SOURCES, LEAD_SOURCE_LABEL, LEAD_TYPES, LEAD_TYPE_HINT, LEAD_TYPE_LABEL,
  matchCustomers, phoneKey, type LeadInterest, type LeadSource, type LeadType,
} from "@/lib/leads-rules";

export type CustomerOpt = { id: number; name: string; phone: string | null; email: string | null; city: string | null };
export type OpenLeadOpt = { id: number; number: string; name: string; phone: string | null };
export type LeadFormValues = {
  id?: number; leadType: LeadType | ""; leadOfId: number | ""; name: string; company: string; phone: string; email: string; city: string; source: LeadSource; branch: string;
  interest: LeadInterest; requirement: string; estValue: number | ""; ownerId: number | ""; nextFollowUpDate: string; customerId: number | "";
};

export function LeadForm(p: {
  action: (form: FormData) => Promise<void>;
  initial: LeadFormValues;
  customers: CustomerOpt[];
  openLeads: OpenLeadOpt[];
  owners: { id: number; name: string }[];
  /** Lead of: every active staff member */
  staff: { id: number; name: string; role: string }[];
  selfId: number;
  cancelHref: string;
  submitLabel: string;
}) {
  const [phone, setPhone] = useState(p.initial.phone);
  const [email, setEmail] = useState(p.initial.email);
  const [source, setSource] = useState<LeadSource>(p.initial.source);
  const [interest, setInterest] = useState<LeadInterest>(p.initial.interest);
  const [leadType, setLeadType] = useState<LeadType | "">(p.initial.leadType);
  const [customerId, setCustomerId] = useState<number | "">(p.initial.customerId);
  const [dismissed, setDismissed] = useState<number[]>([]);

  const matches = useMemo(() => matchCustomers(p.customers, phone, email).filter((c) => !dismissed.includes(c.id)).slice(0, 3), [p.customers, phone, email, dismissed]);
  const dupes = useMemo(() => {
    const k = phoneKey(phone);
    return k ? p.openLeads.filter((l) => l.id !== p.initial.id && phoneKey(l.phone) === k).slice(0, 3) : [];
  }, [p.openLeads, phone, p.initial.id]);
  const linked = customerId ? p.customers.find((c) => c.id === customerId) : undefined;

  return (
    <form action={p.action} className="space-y-4">
      {p.initial.id && <input type="hidden" name="id" value={p.initial.id} />}
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="interest" value={interest} />

      <FormSection title="Introduction or enquiry, and whose lead" columns={1} description="Pick one. Introduction: we approached them first, a new lead. Enquiry: they contacted us first.">
        <fieldset data-help="lead-form-type">
          <legend className="sr-only">Introduction or enquiry</legend>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-required="true">
            {LEAD_TYPES.map((k) => (
              <label key={k} className={cx("flex min-h-11 cursor-pointer flex-col justify-center rounded-lg border px-3 py-2 text-sm transition-colors",
                leadType === k ? "border-brand-600 bg-brand-50 text-ink dark:bg-brand-950/40" : "border-line text-ink-soft hover:border-line-strong")}>
                <span className="flex items-center gap-2 font-medium text-ink">
                  <input type="radio" name="leadType" value={k} required checked={leadType === k} onChange={() => setLeadType(k)} className="icon-sm accent-brand-600" />
                  {LEAD_TYPE_LABEL[k]}
                </span>
                <span className="pl-6 text-caption text-ink-soft">{LEAD_TYPE_HINT[k]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Lead of" required hint="Whose lead this is. Pick the person it belongs to, for example Jagan, Rajagopalan or Mahalakshmi.">
          <Select data-help="lead-form-lead-of" name="leadOfId" required defaultValue={p.initial.leadOfId} className="h-11 sm:h-9.5">
            <option value="" disabled>Pick whose lead this is</option>
            {p.staff.map((u) => (
              <option key={u.id} value={u.id}>{u.id === p.selfId ? `Me (${u.name})` : u.name} · {ROLES[u.role as keyof typeof ROLES] ?? u.role}</option>
            ))}
          </Select>
        </Field>
      </FormSection>

      <FormSection title="Who enquired" description="Name and a phone number are enough to start. Add the rest later.">
        <Field label="Name" required>
          <Input data-help="lead-form-name" name="name" required maxLength={200} defaultValue={p.initial.name} autoComplete="name" className="h-11 sm:h-9.5" placeholder="e.g. Mr. Ravi Shankar" />
        </Field>
        <Field label="Phone" hint="Or an email below.">
          <Input data-help="lead-form-phone" name="phone" type="tel" inputMode="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" className="h-11 sm:h-9.5" placeholder="98400 12345" />
        </Field>
        <Field label="Company or building">
          <Input data-help="lead-form-company" name="company" maxLength={200} defaultValue={p.initial.company} autoComplete="organization" className="h-11 sm:h-9.5" placeholder="e.g. Sri Murugan Wedding Hall" />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" maxLength={160} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className="h-11 sm:h-9.5" />
        </Field>
        <Field label="City">
          <Input name="city" maxLength={80} defaultValue={p.initial.city} className="h-11 sm:h-9.5" placeholder="e.g. Hosur" />
        </Field>

        {(dupes.length > 0 || matches.length > 0 || linked) && (
          <div className="space-y-2 sm:col-span-2" aria-live="polite">
            {dupes.length > 0 && (
              <div role="alert" data-help="lead-form-duplicate" className="flex gap-2 rounded-xl border border-warning-line bg-warning-soft p-3 text-sm text-warning">
                <AlertTriangle className="icon-sm mt-0.5 shrink-0" aria-hidden />
                <div>
                  <p className="font-medium">An open lead already has this phone number.</p>
                  <ul className="mt-1 space-y-0.5">
                    {dupes.map((d) => <li key={d.id}><Link href={`/leads/${d.id}`} className="underline" target="_blank">{d.number} · {d.name}</Link></li>)}
                  </ul>
                  <p className="mt-1 text-caption">Log a call on that lead instead, unless this is a new enquiry.</p>
                </div>
              </div>
            )}
            {linked ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-success-line bg-success-soft p-3 text-sm text-success">
                <UserCheck className="icon-sm shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">Linked to existing customer <strong>{linked.name}</strong>{linked.city ? `, ${linked.city}` : ""}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => { setDismissed((d) => [...d, linked.id]); setCustomerId(""); }}>Unlink</Button>
              </div>
            ) : matches.length > 0 && (
              <div data-help="lead-form-customer-match" className="rounded-xl border border-info-line bg-info-soft p-3 text-sm text-info">
                <p className="font-medium">This phone or email belongs to an existing customer.</p>
                <p className="text-caption text-ink-soft">Link the lead so the survey, quote and order go to the same customer.</p>
                <ul className="mt-2 space-y-2">
                  {matches.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 text-ink">{c.name}{c.city ? `, ${c.city}` : ""}<span className="text-ink-soft">{c.phone ? ` · ${c.phone}` : ""}</span></span>
                      <Button type="button" variant="secondary" size="sm" onClick={() => setCustomerId(c.id)}><Link2 className="icon-sm" aria-hidden /> Link to this customer</Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </FormSection>

      <FormSection title="What they need" description="Where the enquiry came from and what it is for.">
        <Field label="Source" required>
          <Select data-help="lead-form-source" name="source" required value={source} onChange={(e) => setSource(e.target.value as LeadSource)} className="h-11 sm:h-9.5">
            {LEAD_SOURCES.map((s) => <option key={s} value={s}>{LEAD_SOURCE_LABEL[s]}</option>)}
          </Select>
        </Field>
        {source === "branch" ? (
          <Field label="Branch" hint="Pick from the list or type another branch.">
            <Input name="branch" list="lead-branches" maxLength={60} defaultValue={p.initial.branch || DEFAULT_BRANCHES[0]} className="h-11 sm:h-9.5" />
            <datalist id="lead-branches">{DEFAULT_BRANCHES.map((b) => <option key={b} value={b} />)}</datalist>
          </Field>
        ) : source === "existing_client" ? (
          <Field label="Customer">
            <Select value={customerId} onChange={(e) => setCustomerId(e.target.value ? Number(e.target.value) : "")} className="h-11 sm:h-9.5" aria-label="Existing customer">
              <option value="">Pick the customer</option>
              {p.customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.city ? `, ${c.city}` : ""}</option>)}
            </Select>
          </Field>
        ) : <div className="max-sm:hidden" aria-hidden />}

        <fieldset className="sm:col-span-2" data-help="lead-form-interest">
          <legend className="mb-1.5 text-sm font-medium text-ink">Interested in</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {LEAD_INTERESTS.map((k) => (
              <label key={k} className={cx("flex min-h-11 cursor-pointer flex-col justify-center rounded-lg border px-3 py-2 text-sm transition-colors",
                interest === k ? "border-brand-600 bg-brand-50 text-ink dark:bg-brand-950/40" : "border-line text-ink-soft hover:border-line-strong")}>
                <span className="flex items-center gap-2 font-medium text-ink">
                  <input type="radio" name="interestChoice" value={k} checked={interest === k} onChange={() => setInterest(k)} className="icon-sm accent-brand-600" />
                  {LEAD_INTEREST_LABEL[k]}
                </span>
                <span className="pl-6 text-caption text-ink-soft">{LEAD_INTEREST_HINT[k]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Requirement" className="sm:col-span-2" hint="The first line becomes the project name on the quotation.">
          <Textarea data-help="lead-form-requirement" name="requirement" rows={3} maxLength={4000} defaultValue={p.initial.requirement} placeholder="e.g. 5 ABC 6 kg extinguishers for the new godown" />
        </Field>
        <Field label="Estimated value (₹)">
          <Input data-help="lead-form-value" name="estValue" type="number" min={0} step="1" inputMode="decimal" defaultValue={p.initial.estValue} className="h-11 text-right sm:h-9.5" />
        </Field>
      </FormSection>

      <FormSection title="Follow-up" description="Who calls back, and when.">
        <Field label="Owner">
          <Select data-help="lead-form-owner" name="ownerId" defaultValue={p.initial.ownerId} className="h-11 sm:h-9.5">
            <option value="">Nobody yet</option>
            {p.owners.map((o) => <option key={o.id} value={o.id}>{o.id === p.selfId ? `Me (${o.name})` : o.name}</option>)}
          </Select>
        </Field>
        <Field label="Next follow-up">
          <Input data-help="lead-form-next-date" name="nextFollowUpDate" type="date" defaultValue={p.initial.nextFollowUpDate} className="h-11 sm:h-9.5" />
        </Field>
      </FormSection>

      <FormFooter cancelHref={p.cancelHref} stackOnMobile>
        <SubmitButton data-help="lead-form-save" size="lg" pendingText="Saving…">{p.submitLabel}</SubmitButton>
      </FormFooter>
    </form>
  );
}
