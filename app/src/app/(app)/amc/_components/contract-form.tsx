"use client";
import { useMemo, useState } from "react";
import { Field, Input, Select, Textarea, cx } from "@/components/ui";
import { FormRestore, useKeepOnError } from "@/components/form-restore";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { money } from "@/lib/format";
import { createContract, updateContract } from "../actions";
import { SalespersonSelect } from "@/components/salesperson-select";

type Opt = { id: number; name: string };
export type ProjectOpt = { id: number; name: string; code: string; customerId: number; siteAddress: string | null; systems: string[] };
export type ScopePartsProp = { systems: Record<string, string>; coverage: Record<string, string>; footer: string };
/** Saved values when the form edits a contract. */
export type ContractInitial = {
  id: number; customerId: number; projectId: number | null; siteAddress: string | null; systems: string[]; scope: string | null;
  startDate: string; endDate: string; value: number; billingFrequency: string; visitsPerYear: number; coverage: string;
  responseHours: number; engineerId: number | null; notes: string | null;
  /** v9: salesperson (optional) */
  salespersonId?: number | null;
  /** scheduled visits from today on, which "plan again" would replace */
  futureVisits: number;
};

/** Same composition as composeScope in @/lib/amc (kept here so the client bundle does not pull in the DB layer). */
function compose(parts: ScopePartsProp, systems: string[], coverage: string) {
  if (!systems.length) return "";
  const cov = parts.coverage[coverage] ?? parts.coverage.non_comprehensive;
  return [...systems.map((s) => parts.systems[s]).filter(Boolean), cov, parts.footer].map((l) => `- ${l}`).join("\n");
}

export function ContractForm(p: {
  customers: (Opt & { address: string | null })[];
  projects: ProjectOpt[];
  engineers: Opt[];
  systems: Record<string, string>;
  frequencies: Record<string, string>;
  coverage: Record<string, string>;
  scopeParts: ScopePartsProp;
  today: string;
  defaultEnd: string;
  initialCustomerId?: number;
  initialProjectId?: number;
  /** edit an existing contract instead of creating one */
  initial?: ContractInitial;
  /** v9: people for the optional Salesperson select, and the one picked for a new contract */
  salespeople?: Opt[];
  initialSalespersonId?: number | null;
}) {
  const ed = p.initial;
  const initialProject = p.projects.find((x) => x.id === (ed ? ed.projectId : p.initialProjectId));
  const [customerId, setCustomerId] = useState<number>(ed?.customerId ?? initialProject?.customerId ?? p.initialCustomerId ?? 0);
  const [projectId, setProjectId] = useState<number>(ed ? ed.projectId ?? 0 : initialProject?.id ?? 0);
  const [systems, setSystems] = useState<string[]>(ed?.systems ?? initialProject?.systems ?? []);
  const [coverage, setCoverage] = useState(ed?.coverage ?? "non_comprehensive");
  const [scope, setScope] = useState(() => (ed ? ed.scope ?? "" : compose(p.scopeParts, initialProject?.systems ?? [], "non_comprehensive")));
  // an edited contract keeps its saved scope unless the user changes it
  const [scopeEdited, setScopeEdited] = useState(!!ed);
  const [site, setSite] = useState(ed ? ed.siteAddress ?? "" : initialProject?.siteAddress ?? p.customers.find((c) => c.id === p.initialCustomerId)?.address ?? "");
  const [start, setStart] = useState(ed?.startDate ?? p.today);
  const [end, setEnd] = useState(ed?.endDate ?? p.defaultEnd);
  const [endEdited, setEndEdited] = useState(!!ed);
  const [value, setValue] = useState(ed ? (ed.value ? String(ed.value) : "") : "");
  const [freq, setFreq] = useState(ed?.billingFrequency ?? "quarterly");
  const [visits, setVisits] = useState(ed ? String(ed.visitsPerYear) : "4");
  const planChanged = !!ed && (start !== ed.startDate || end !== ed.endDate || Number(visits) !== ed.visitsPerYear);
  // A refused save (?err=) brings the whole form back instead of a blank one (form-restore.tsx).
  useKeepOnError(ed ? `amc-contract-${ed.id}` : "amc-contract", { customerId, projectId, systems, coverage, scope, scopeEdited, site, start, end, endEdited, value, freq, visits }, (s) => {
    setCustomerId(s.customerId); setProjectId(s.projectId); setSystems(s.systems); setCoverage(s.coverage); setScope(s.scope); setScopeEdited(s.scopeEdited);
    setSite(s.site); setStart(s.start); setEnd(s.end); setEndEdited(s.endEdited); setValue(s.value); setFreq(s.freq); setVisits(s.visits);
  });

  const customerProjects = useMemo(() => p.projects.filter((x) => x.customerId === customerId), [p.projects, customerId]);
  const refreshScope = (sys: string[], cov: string) => { if (!scopeEdited) setScope(compose(p.scopeParts, sys, cov)); };

  const onCustomer = (id: number) => {
    setCustomerId(id);
    setProjectId(0);
    setSite(p.customers.find((c) => c.id === id)?.address ?? "");
  };
  const onProject = (id: number) => {
    setProjectId(id);
    const pr = p.projects.find((x) => x.id === id);
    if (!pr) return;
    if (pr.siteAddress) setSite(pr.siteAddress);
    if (pr.systems.length) {
      const next = [...new Set([...systems, ...pr.systems])];
      setSystems(next);
      refreshScope(next, coverage);
    }
  };
  const toggle = (k: string) => {
    const next = systems.includes(k) ? systems.filter((s) => s !== k) : [...systems, k];
    const ordered = Object.keys(p.systems).filter((s) => next.includes(s));
    setSystems(ordered);
    refreshScope(ordered, coverage);
  };
  const onStart = (v: string) => {
    setStart(v);
    if (!endEdited && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const d = new Date(v + "T00:00:00Z");
      d.setUTCFullYear(d.getUTCFullYear() + 1);
      d.setUTCDate(d.getUTCDate() - 1);
      setEnd(d.toISOString().slice(0, 10));
    }
  };
  const periods: Record<string, number> = { monthly: 12, quarterly: 4, half_yearly: 2, yearly: 1, one_time: 1 };
  const perPeriod = Number(value) > 0 ? Number(value) / (periods[freq] ?? 1) : 0;

  return (
    <form action={ed ? updateContract : createContract} className="space-y-4">
      <FormRestore id={ed ? `amc-contract-${ed.id}` : "amc-contract"} />
      {ed && <input type="hidden" name="id" value={ed.id} />}
      {ed && <input type="hidden" name="customerId" value={ed.customerId} />}
      <FormSection title="Customer and site" description="Who the contract is with and where the systems are.">
          <Field label="Customer" required hint={ed ? "The customer of a saved contract stays the same. Cancel it and add a new one for another customer." : undefined}>
            <Select data-help="amc-form-customer" name={ed ? undefined : "customerId"} required disabled={!!ed} value={customerId || ""} onChange={(e) => onCustomer(Number(e.target.value))}>
              <option value="" disabled>Select customer</option>
              {p.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label="Project" hint={customerId && !customerProjects.length ? "This customer has no projects. That is fine for AMCs on systems installed by others." : "Optional. Fills in the site and systems."}>
            <Select data-help="amc-form-project" name="projectId" value={projectId || ""} onChange={(e) => onProject(Number(e.target.value))} disabled={!customerProjects.length}>
              <option value="">No project</option>
              {customerProjects.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}
            </Select>
          </Field>
          <Field label="Site address" className="sm:col-span-2">
            <Textarea data-help="amc-form-site" name="siteAddress" rows={2} maxLength={1000} value={site} onChange={(e) => setSite(e.target.value)} />
          </Field>
      </FormSection>

      <FormSection title="Systems covered" description="Tick every system we maintain. The scope fills in from your choice." columns={1}>
        <fieldset data-help="amc-form-systems">
          <legend className="sr-only">Systems covered</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(p.systems).map(([k, label]) => {
              const on = systems.includes(k);
              return (
                <label key={k} className={cx("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm text-ink transition",
                  on ? "border-brand-500 bg-brand-50 dark:bg-brand-950/40" : "border-line hover:border-line-strong")}>
                  <input type="checkbox" name="systems" value={k} checked={on} onChange={() => toggle(k)} className="icon-sm accent-brand-600" />
                  {label}
                </label>
              );
            })}
          </div>
        </fieldset>
        <Field label="Scope of work" hint={scopeEdited ? "Edited by you. Changing systems will not overwrite it." : "Filled in from the systems and coverage. Edit freely."}>
          <Textarea data-help="amc-form-scope" name="scope" rows={7} maxLength={5000} value={scope} onChange={(e) => { setScope(e.target.value); setScopeEdited(true); }} />
        </Field>
      </FormSection>

      <FormSection title="Term and commercials" description="Dates, value, billing and how fast we respond to breakdowns.">
          <Field label="Start date" required><Input data-help="amc-form-start" type="date" name="startDate" required value={start} onChange={(e) => onStart(e.target.value)} /></Field>
          <Field label="End date" required hint="Defaults to one year.">
            <Input data-help="amc-form-end" type="date" name="endDate" required value={end} min={start} onChange={(e) => { setEnd(e.target.value); setEndEdited(true); }} />
          </Field>
          <Field label="Contract value (₹, excl. GST)" hint={perPeriod ? `${money(perPeriod)} per billing period` : undefined}>
            <Input data-help="amc-form-value" type="number" name="value" min={0} step="0.01" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
          <Field label="Billing frequency" required>
            <Select data-help="amc-form-billing" name="billingFrequency" value={freq} onChange={(e) => setFreq(e.target.value)}>
              {Object.entries(p.frequencies).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Preventive visits per year" required hint="Quarterly (4) is usual. Visits are spread evenly over the term.">
            <Input data-help="amc-form-visits" type="number" name="visitsPerYear" required min={0} max={52} step={1} inputMode="numeric" value={visits} onChange={(e) => setVisits(e.target.value)} />
          </Field>
          <Field label="Coverage" required>
            <Select data-help="amc-form-coverage" name="coverage" value={coverage} onChange={(e) => { setCoverage(e.target.value); refreshScope(systems, e.target.value); }}>
              {Object.entries(p.coverage).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Breakdown response time (hours)" required hint="Service calls on this contract are due within this time.">
            <Input data-help="amc-form-response" type="number" name="responseHours" required min={1} max={720} step={1} inputMode="numeric" defaultValue={ed?.responseHours ?? 24} />
          </Field>
          <Field label="Site engineer" hint={ed ? "Upcoming visits move to the new engineer." : "Optional. You can add or change the engineer later."}>
            <Select data-help="amc-form-engineer" id="engineer" name="engineerId" defaultValue={ed?.engineerId ?? ""}>
              <option value="">Unassigned</option>
              {p.engineers.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </Select>
          </Field>
          {p.salespeople && <SalespersonSelect options={p.salespeople} value={ed ? ed.salespersonId : p.initialSalespersonId} />}
          <Field label="Notes" className="sm:col-span-2"><Textarea name="notes" rows={2} maxLength={5000} defaultValue={ed?.notes ?? ""} /></Field>
          {ed && planChanged && (
            <label data-help="amc-form-replan" className="flex items-start gap-3 rounded-lg border border-line bg-muted px-3 py-2.5 text-sm text-ink sm:col-span-2">
              <input type="checkbox" name="replan" value="1" defaultChecked className="icon-sm mt-0.5 accent-brand-600" />
              <span>
                Plan the upcoming visits again from the new dates and visits per year.
                <span className="block text-caption text-ink-soft">Replaces the {ed.futureVisits} scheduled visit{ed.futureVisits === 1 ? "" : "s"} from today on. Done and missed visits, and visits with checks already saved, are never changed.</span>
              </span>
            </label>
          )}
      </FormSection>

      <FormFooter cancelHref={ed ? `/amc/${ed.id}` : "/amc"} note={ed ? "Every change is recorded in the contract history." : "Visits are planned for you as soon as the contract is saved."}>
        <SubmitButton data-help="amc-form-save" pendingText={ed ? "Saving…" : "Creating…"}>{ed ? "Save contract" : "Create contract"}</SubmitButton>
      </FormFooter>
    </form>
  );
}
