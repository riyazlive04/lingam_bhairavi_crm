"use client";
/**
 * Site survey questionnaire: five short steps that work on a phone at the building. All answers live in one form;
 * steps only hide sections. Lengths and areas can be typed in feet / square feet ("1.5 lakh") and are saved in
 * metres / square metres. The last step shows a live preview of the NBC check.
 * Maintainer: Sirah Digital.
 */
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, LocateFixed, Navigation, UserPlus } from "lucide-react";
import { Field, Input, Select, Textarea, cx, buttonClass } from "@/components/ui";
import { useKeepOnError } from "@/components/form-restore";
import { Callout, FormFooter, FormSection, StatusPill } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { INDIAN_STATES, NBC_GROUPS, groupByCode, parseQuantity, recommend, toMetric, type NbcRuleLike, type SurveyFacts } from "@/lib/nbc";
import { SystemChecklist } from "./rec-view";
import { mapsLinkFor } from "@/lib/site-visits";

export type SurveyFormValues = {
  id: number | null;
  customerId: number | null;
  leadId: number | null;
  projectName: string;
  siteAddress: string;
  state: string;
  groupCode: string;
  subdivision: string;
  heightM: number | null;
  floorsAbove: number | null;
  basements: number | null;
  plotAreaSqm: number | null;
  builtUpAreaSqm: number | null;
  rooms: number | null;
  setbacks: { front?: number; rear?: number; left?: number; right?: number };
  approachRoadM: number | null;
  supply: string;
  notes: string;
  areaAsTold: string;
  /** v6 (REQ-095): site location */
  geoLat: number | null;
  geoLng: number | null;
  mapLink: string;
  /** v6 (REQ-092): the site visit this survey was started from */
  visitId?: number | null;
};

/** An open lead the stand-alone survey can start from (REQ-094). */
export type LeadPick = { id: number; label: string; customerId: number | null; projectName: string; siteAddress: string };

const STEPS = ["Client and site", "Occupancy", "Building", "Access and power", "Notes and check"] as const;

const numOrNull = (s: string) => {
  const v = parseQuantity(s);
  return v == null ? null : v;
};
const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

/** Number field with a metric / imperial switch. The hidden input always carries the metric value. */
function MeasureField({ name, label, kind, value, onChange, hint, dataHelp, onRawChange }: {
  name: string; label: string; kind: "length" | "area"; value: number | null; onChange: (v: number | null) => void; hint?: ReactNode; dataHelp?: string;
  onRawChange?: (raw: string) => void;
}) {
  const metric = kind === "length" ? "m" : "sqm";
  const imperial = kind === "length" ? "ft" : "sqft";
  const [unit, setUnit] = useState<"m" | "ft" | "sqm" | "sqft">(metric);
  const [text, setText] = useState(value == null ? "" : String(value));
  const typed = numOrNull(text);
  const bad = text.trim() !== "" && typed == null;
  const update = (t: string, u: typeof unit) => {
    setText(t);
    const v = numOrNull(t);
    onChange(v == null ? null : toMetric(v, u));
    onRawChange?.(t.trim() ? `${t.trim()} ${u === "sqft" ? "sq ft" : u === "sqm" ? "m²" : u}` : "");
  };
  const unitLabel = (u: string) => (u === "sqm" ? "m²" : u === "sqft" ? "sq ft" : u);
  return (
    <Field label={label} hint={bad ? <span className="text-danger">Type a number, for example 45, 45,000 or 1.5 lakh</span>
      : unit === imperial && value != null ? `Saved as ${fmt(value)} ${unitLabel(metric)}` : hint}>
      <div className="flex gap-2" data-help={dataHelp}>
        <Input value={text} inputMode="decimal" autoComplete="off" className="text-right" aria-invalid={bad || undefined}
          placeholder={kind === "area" ? "e.g. 1.5 lakh" : "e.g. 22"} onChange={(e) => update(e.target.value, unit)} />
        {/* basis, not width: Select's base class is w-full, which beat w-28 and squeezed the number box to nothing */}
        <Select aria-label={`${label} unit`} className="shrink-0 basis-28" value={unit} onChange={(e) => { const u = e.target.value as typeof unit; setUnit(u); update(text, u); }}>
          <option value={metric}>{unitLabel(metric)}</option>
          <option value={imperial}>{unitLabel(imperial)}</option>
        </Select>
      </div>
      <input type="hidden" name={name} value={value == null ? "" : String(value)} />
    </Field>
  );
}

function CountField({ name, label, value, onChange, hint, dataHelp, max = 100000, placeholder }: {
  name: string; label: string; value: number | null; onChange: (v: number | null) => void; hint?: ReactNode; dataHelp?: string; max?: number; placeholder?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <Input name={name} type="number" inputMode="numeric" min={0} max={max} step={1} className="text-right" data-help={dataHelp} placeholder={placeholder}
        value={value == null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))))} />
    </Field>
  );
}

export function SurveyForm({ action, initial, customers, lead, leads = [], rules, setbackCheckM, cancelHref }: {
  action: (form: FormData) => void | Promise<void>;
  initial: SurveyFormValues;
  customers: { id: number; name: string; city: string | null }[];
  lead: { id: number; label: string } | null;
  /** open leads offered when the survey is not started from a lead (stand-alone New site survey) */
  leads?: LeadPick[];
  rules: NbcRuleLike[];
  setbackCheckM: number | null;
  cancelHref: string;
}) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [v, setV] = useState<SurveyFormValues>(initial);
  const [newCustomer, setNewCustomer] = useState(false);
  // A refused save (?err=) brings every step back as typed, on the step the user was on (form-restore.tsx).
  // `gen` remounts the fields so inputs that keep their own text (measurements) show the restored values.
  const [gen, setGen] = useState(0);
  useKeepOnError("site-survey", { v, newCustomer, step }, (s) => { setV(s.v); setNewCustomer(s.newCustomer); setStep(s.step); setGen((g) => g + 1); });
  const formRef = useRef<HTMLFormElement>(null);
  const set = <K extends keyof SurveyFormValues>(k: K, x: SurveyFormValues[K]) => setV((o) => ({ ...o, [k]: x }));
  const setSb = (k: "front" | "rear" | "left" | "right", x: number | null) =>
    setV((o) => { const sb = { ...o.setbacks }; if (x == null) delete sb[k]; else sb[k] = x; return { ...o, setbacks: sb }; });
  const group = groupByCode(v.groupCode);
  const last = step === STEPS.length - 1;
  // REQ-094: a stand-alone survey can start from an open lead (prefilled like ?leadId) or a customer
  const [from, setFrom] = useState<"customer" | "lead">(initial.leadId && !lead ? "lead" : "customer");
  const pickLead = (id: number | null) => {
    const l = leads.find((x) => x.id === id);
    setV((o) => ({
      ...o, leadId: l?.id ?? null,
      ...(l ? { customerId: l.customerId, projectName: o.projectName.trim() ? o.projectName : l.projectName, siteAddress: o.siteAddress.trim() ? o.siteAddress : l.siteAddress } : {}),
    }));
  };
  // REQ-095: "Use my location" (browser geolocation) stores lat,lng and builds a Google Maps link
  const [geoMsg, setGeoMsg] = useState<string | null>(null);
  const locate = () => {
    if (!("geolocation" in navigator)) { setGeoMsg("This browser cannot share its location. Paste a map link instead."); return; }
    setGeoMsg("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 1e6) / 1e6, lng = Math.round(pos.coords.longitude * 1e6) / 1e6;
        setV((o) => ({ ...o, geoLat: lat, geoLng: lng, mapLink: mapsLinkFor(lat, lng) }));
        setGeoMsg(`Location saved, accurate to about ${Math.round(pos.coords.accuracy)} m.`);
      },
      (err) => setGeoMsg(err.code === err.PERMISSION_DENIED ? "Location permission was refused. Allow it in the browser, or paste a map link." : "Could not get the location. Try again outdoors, or paste a map link."),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
    );
  };

  const facts: SurveyFacts = {
    groupCode: v.groupCode || null, subdivision: v.subdivision || null, heightM: v.heightM, floorsAbove: v.floorsAbove, basements: v.basements,
    plotAreaSqm: v.plotAreaSqm, builtUpAreaSqm: v.builtUpAreaSqm, rooms: v.rooms, setbacks: v.setbacks, supply: v.supply || null, state: v.state,
  };
  const preview = useMemo(() => (last ? recommend(facts, rules, { setbackCheckM }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [last, JSON.stringify(facts), rules, setbackCheckM]);

  const problem = (): { step: number; msg: string } | null => {
    if (!v.projectName.trim()) return { step: 0, msg: "Enter the project name" };
    if (!v.groupCode) return { step: 1, msg: "Pick the occupancy group" };
    return null;
  };
  const go = (n: number) => {
    setError(null);
    setStep(Math.max(0, Math.min(STEPS.length - 1, n)));
    formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const next = () => {
    const p = problem();
    if (p && p.step <= step) { setError(p.msg); return; }
    go(step + 1);
  };
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    const p = problem();
    if (p) { e.preventDefault(); setStep(p.step); setError(p.msg); }
  };
  const section = (i: number) => cx(step !== i && "hidden");

  return (
    <form key={gen} ref={formRef} action={action} onSubmit={onSubmit} className="scroll-mt-24 space-y-4" noValidate>
      {v.id && <input type="hidden" name="id" value={v.id} />}
      {v.leadId && <input type="hidden" name="leadId" value={v.leadId} />}
      {v.visitId && <input type="hidden" name="visitId" value={v.visitId} />}
      {from === "lead" && !lead && v.customerId && <input type="hidden" name="customerId" value={v.customerId} />}

      {/* step chips */}
      <nav aria-label="Survey steps" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" data-help="survey-steps">
        {STEPS.map((s, i) => (
          <button key={s} type="button" onClick={() => go(i)} aria-current={step === i ? "step" : undefined}
            className={cx("inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors",
              step === i ? "border-brand-500 bg-brand-600 text-white" : "border-line bg-surface text-ink-soft hover:bg-muted")}>
            <span className={cx("grid h-5 w-5 place-items-center rounded-full text-caption font-semibold", step === i ? "bg-white/20" : "bg-muted")}>
              {i < step ? <Check className="icon-xs" aria-hidden /> : i + 1}
            </span>
            {s}
          </button>
        ))}
      </nav>
      <p className="text-caption text-ink-soft" aria-live="polite">Step {step + 1} of {STEPS.length} · {STEPS[step]}</p>
      {error && <Callout tone="danger" title={error} />}

      {/* 1. client and site */}
      <div className={section(0)}>
        <FormSection title="Client and site" description="Who the building belongs to and where it is.">
          {lead && (
            <div className="rounded-xl border border-line bg-muted px-3 py-2 text-sm sm:col-span-2">
              From lead <span className="font-medium text-ink">{lead.label}</span>. The survey is linked to it.
            </div>
          )}
          {!lead && !v.id && leads.length > 0 && (
            <fieldset className="sm:col-span-2" data-help="survey-from">
              <legend className="mb-1.5 text-sm font-medium text-ink">Survey for</legend>
              <div className="grid grid-cols-2 gap-2">
                {([["customer", "A customer"], ["lead", "A lead (enquiry)"]] as const).map(([val, lbl]) => (
                  <label key={val} className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-surface px-2 text-sm hover:bg-muted has-[:checked]:border-brand-500 has-[:checked]:font-medium">
                    <input type="radio" checked={from === val} onChange={() => { setFrom(val); if (val === "customer") pickLead(null); }} className="accent-brand-600" />
                    {lbl}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {!lead && from === "lead" && (
            <Field label="Lead" className="sm:col-span-2" hint="The survey is linked to the lead, and its details fill the project name and address.">
              <Select value={v.leadId ?? ""} onChange={(e) => pickLead(e.target.value ? Number(e.target.value) : null)} data-help="survey-lead">
                <option value="">Select a lead</option>
                {leads.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </Select>
            </Field>
          )}
          {from === "lead" && !lead ? null : !newCustomer ? (
            <Field label="Customer" className="sm:col-span-2" hint={lead ? "Leave empty to use the lead's details when the quotation is made" : "Pick an existing customer, or add a new one"}>
              <Select name="customerId" value={v.customerId ?? ""} onChange={(e) => set("customerId", e.target.value ? Number(e.target.value) : null)} data-help="survey-customer">
                <option value="">Select a customer</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.city ? `, ${c.city}` : ""}</option>)}
              </Select>
            </Field>
          ) : (
            <>
              <Field label="New customer name" className="sm:col-span-2"><Input name="newCustomerName" maxLength={200} autoComplete="organization" /></Field>
              <Field label="Phone"><Input name="newCustomerPhone" type="tel" inputMode="tel" maxLength={30} /></Field>
              <Field label="City"><Input name="newCustomerCity" maxLength={80} /></Field>
            </>
          )}
          <div className={cx("sm:col-span-2", from === "lead" && !lead && "hidden")}>
            <button type="button" className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-brand-700 hover:underline dark:text-brand-300"
              onClick={() => { setNewCustomer((x) => !x); set("customerId", null); }}>
              <UserPlus className="icon-sm" aria-hidden /> {newCustomer ? "Pick an existing customer instead" : "Add a new customer instead"}
            </button>
          </div>
          <Field label="Project name" required className="sm:col-span-2">
            <Input name="projectName" maxLength={200} value={v.projectName} onChange={(e) => set("projectName", e.target.value)} data-help="survey-project"
              placeholder="For example: Skyline Residency, Tower B" />
          </Field>
          <Field label="Site address" className="sm:col-span-2">
            <Textarea name="siteAddress" rows={2} maxLength={2000} value={v.siteAddress} onChange={(e) => set("siteAddress", e.target.value)} className="min-h-16" />
          </Field>
          <Field label="Map link" className="sm:col-span-2"
            hint={geoMsg ?? (v.geoLat != null && v.geoLng != null ? `Pinned at ${v.geoLat}, ${v.geoLng}` : "Use your location at the site, or paste a Google Maps link.")}>
            <div className="flex flex-col gap-2 sm:flex-row" data-help="survey-location">
              <Input name="mapLink" type="url" maxLength={500} value={v.mapLink} placeholder="https://maps.google.com/..."
                onChange={(e) => setV((o) => ({ ...o, mapLink: e.target.value, geoLat: null, geoLng: null }))} />
              <button type="button" onClick={locate} className={buttonClass("secondary", "md", "shrink-0")}>
                <LocateFixed className="icon-sm" aria-hidden /> Use my location
              </button>
              {v.mapLink && /^https?:\/\//.test(v.mapLink) && (
                <a href={v.mapLink} target="_blank" rel="noopener noreferrer" className={buttonClass("ghost", "md", "shrink-0")}>
                  <Navigation className="icon-sm" aria-hidden /> Open
                </a>
              )}
            </div>
            <input type="hidden" name="geoLat" value={v.geoLat ?? ""} />
            <input type="hidden" name="geoLng" value={v.geoLng ?? ""} />
          </Field>
          <Field label="State" hint="The state's own fire rules (for example the TN Fire Act) are checked next to NBC">
            <Select name="state" value={v.state} onChange={(e) => set("state", e.target.value)} data-help="survey-state">
              {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
        </FormSection>
      </div>

      {/* 2. occupancy */}
      <div className={section(1)}>
        <FormSection title="What is the building used for?" description="Pick the closest match. If it has two uses, pick the main one and write the other in the notes." columns={1}>
          <fieldset className="grid gap-2 sm:grid-cols-2" data-help="survey-group">
            <legend className="sr-only">Occupancy group</legend>
            {NBC_GROUPS.map((g) => (
              <label key={g.code} className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-3 hover:bg-muted has-[:checked]:border-brand-500 has-[:checked]:ring-2 has-[:checked]:ring-brand-500/20">
                <input type="radio" name="groupCode" value={g.code} checked={v.groupCode === g.code} className="mt-1 accent-brand-600"
                  onChange={() => setV((o) => ({ ...o, groupCode: g.code, subdivision: g.subdivisions.length === 1 ? g.subdivisions[0].code : "" }))} />
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{g.name} <span className="text-ink-faint">· Group {g.code}</span></span>
                  <span className="block text-caption text-ink-soft">{g.examples}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {group && (
            <fieldset className="space-y-2" data-help="survey-subdivision">
              <legend className="mb-1 text-sm font-medium text-ink">Which kind of {group.name.toLowerCase()} building?</legend>
              {group.subdivisions.map((s) => (
                <label key={s.code} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 hover:bg-muted has-[:checked]:border-brand-500">
                  <input type="radio" name="subdivision" value={s.code} checked={v.subdivision === s.code} onChange={() => set("subdivision", s.code)} className="accent-brand-600" />
                  <span className="text-sm text-ink"><span className="font-medium">{s.code}</span> {s.name}</span>
                </label>
              ))}
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line px-3 py-2 hover:bg-muted has-[:checked]:border-brand-500">
                <input type="radio" name="subdivision" value="" checked={v.subdivision === ""} onChange={() => set("subdivision", "")} className="accent-brand-600" />
                <span className="text-sm text-ink-soft">Not sure. The owner will decide.</span>
              </label>
            </fieldset>
          )}
        </FormSection>
      </div>

      {/* 3. building */}
      <div className={section(2)}>
        <FormSection title="Building" description="Measure or ask. Switch the unit to feet or sq ft if that is how the client tells it.">
          <MeasureField name="heightM" label="Building height" kind="length" value={v.heightM} onChange={(x) => set("heightM", x)} dataHelp="survey-height"
            hint="From the ground level to the terrace floor (the top floor people use), not the parapet or water tank." />
          <CountField name="floorsAbove" label="Floors above ground" value={v.floorsAbove} onChange={(x) => set("floorsAbove", x)} max={300} hint="Ground floor counts as one. A ground plus 3 building has 4 floors." />
          <CountField name="basements" label="Basements" value={v.basements} onChange={(x) => set("basements", x)} max={20} placeholder="0" hint="Leave empty if there is none" />
          {v.groupCode === "A" && (
            <CountField name="rooms" label="Rooms for lodging" value={v.rooms} onChange={(x) => set("rooms", x)} dataHelp="survey-rooms"
              hint="Lodges, hostels and hotels: rooms let out to guests" />
          )}
          <MeasureField name="plotAreaSqm" label="Plot area" kind="area" value={v.plotAreaSqm} onChange={(x) => set("plotAreaSqm", x)} />
          <MeasureField name="builtUpAreaSqm" label="Built-up area (all floors)" kind="area" value={v.builtUpAreaSqm} onChange={(x) => set("builtUpAreaSqm", x)}
            onRawChange={(raw) => set("areaAsTold", raw)} dataHelp="survey-area" />
          <input type="hidden" name="areaAsTold" value={v.areaAsTold} />
        </FormSection>
      </div>

      {/* 4. access and power */}
      <div className={section(3)}>
        <FormSection title="Access and power" description="Open space around the building for a fire tender, and the power supply.">
          <MeasureField name="setbackFront" label="Setback, front" kind="length" value={v.setbacks.front ?? null} onChange={(x) => setSb("front", x)} dataHelp="survey-setbacks" />
          <MeasureField name="setbackRear" label="Setback, rear" kind="length" value={v.setbacks.rear ?? null} onChange={(x) => setSb("rear", x)} />
          <MeasureField name="setbackLeft" label="Setback, left side" kind="length" value={v.setbacks.left ?? null} onChange={(x) => setSb("left", x)} />
          <MeasureField name="setbackRight" label="Setback, right side" kind="length" value={v.setbacks.right ?? null} onChange={(x) => setSb("right", x)} />
          <MeasureField name="approachRoadM" label="Approach road width" kind="length" value={v.approachRoadM} onChange={(x) => set("approachRoadM", x)} />
          <fieldset data-help="survey-supply">
            <legend className="mb-1.5 text-sm font-medium text-ink">Power supply</legend>
            <div className="grid grid-cols-3 gap-2">
              {[["LT", "LT"], ["HT", "HT"], ["", "Not known"]].map(([val, lbl]) => (
                <label key={lbl} className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-surface px-2 text-sm hover:bg-muted has-[:checked]:border-brand-500 has-[:checked]:font-medium">
                  <input type="radio" name="supply" value={val} checked={v.supply === val} onChange={() => set("supply", val)} className="accent-brand-600" />
                  {lbl}
                </label>
              ))}
            </div>
            <span className="mt-1.5 block text-xs text-ink-soft">HT means the site has its own transformer or substation.</span>
          </fieldset>
        </FormSection>
      </div>

      {/* 5. notes and check */}
      <div className={section(4)}>
        <FormSection title="Notes" description="Anything the owner should know: mixed use, storage of goods, client's timeline." columns={1}>
          <Field label="Notes">
            <Textarea name="notes" rows={4} maxLength={4000} value={v.notes} onChange={(e) => set("notes", e.target.value)} data-help="survey-notes" />
          </Field>
        </FormSection>
        {preview && (
          <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-xs" data-help="survey-preview">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">NBC check preview</h2>
              <StatusPill semantic={preview.confidence === "clear" ? "success" : "warning"} label={preview.confidence === "clear" ? "Clear" : "Owner review"} />
            </div>
            <p className="mt-1 text-caption text-ink-soft">
              {preview.rule ? <>Row: {preview.rule.occupancy}, {preview.rule.condition.toLowerCase()}.</> : "No row of the NBC table applies yet."}
              {preview.state && <> {preview.state.label} is checked too{preview.state.differs.length ? " and differs from NBC; the owner picks" : ""}.</>} Save to see the full result.
            </p>
            <SystemChecklist systems={preview.systems} compact />
            {preview.checks.filter((c) => c.level === "review").length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-soft">
                {preview.checks.filter((c) => c.level === "review").map((c) => <li key={c.text}>{c.text}</li>)}
              </ul>
            )}
          </section>
        )}
      </div>

      <FormFooter cancelHref={cancelHref} stackOnMobile={last} note={!last ? "Your answers stay on this page until you save." : undefined}>
        {step > 0 && (
          <button type="button" className={buttonClass("secondary")} onClick={() => go(step - 1)}>
            <ChevronLeft className="icon-sm" aria-hidden /> Back
          </button>
        )}
        {!last ? (
          <button type="button" className={buttonClass("primary")} onClick={next} data-help="survey-next">
            Next <ChevronRight className="icon-sm" aria-hidden />
          </button>
        ) : (
          <SubmitButton pendingText="Saving…" data-help="survey-save">Save and see recommendation</SubmitButton>
        )}
      </FormFooter>
    </form>
  );
}
