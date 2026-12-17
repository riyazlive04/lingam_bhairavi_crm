"use client";
/** Assign a site visit (v6, REQ-092). Ticking the systems re-orders the engineers so the right person comes first. */
import { useMemo, useState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { rankEngineers, systemLabel, TIME_SLOTS, VISIT_SYSTEM_KEYS, VISIT_SYSTEMS, type EngineerOption } from "@/lib/site-visits";
import { assignSiteVisit } from "../actions";

export type AssignDefaults = {
  leadId?: number; customerId?: number; projectId?: number;
  siteName?: string | null; address?: string | null; contactName?: string | null; phone?: string | null; systems?: string[];
};

export function AssignVisitForm({ engineers, load, defaults, back, today, askSite }: {
  engineers: EngineerOption[];
  /** scheduled visits per engineer per date: { [engineerId]: { [date]: n } } */
  load: Record<number, Record<string, number>>;
  defaults: AssignDefaults;
  back: string;
  today: string;
  /** show the site name, address and contact fields (stand-alone visit, or to override what the record has) */
  askSite?: boolean;
}) {
  const [systems, setSystems] = useState<string[]>(defaults.systems ?? []);
  const [date, setDate] = useState(today);
  const ranked = useMemo(
    () => rankEngineers(engineers.map((e) => ({ ...e, openVisitsOnDay: load[e.id]?.[date] ?? 0 })), systems),
    [engineers, load, systems, date],
  );
  const suggested = systems.length && ranked[0]?.match ? ranked[0] : null;
  const [engineerId, setEngineerId] = useState<string>("");
  const toggle = (k: string) => setSystems((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  if (!engineers.length) return <p className="text-sm text-ink-soft">No active site engineers. Add one under Settings, Users.</p>;

  return (
    <form action={assignSiteVisit} className="space-y-4">
      <input type="hidden" name="back" value={back} />
      {defaults.leadId && <input type="hidden" name="leadId" value={defaults.leadId} />}
      {defaults.customerId && <input type="hidden" name="customerId" value={defaults.customerId} />}
      {defaults.projectId && <input type="hidden" name="projectId" value={defaults.projectId} />}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Systems to look at</legend>
        <div className="flex flex-wrap gap-2">
          {VISIT_SYSTEM_KEYS.map((k) => (
            <label key={k} className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line px-2.5 text-sm has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50 dark:has-[:checked]:bg-brand-950/40">
              <input type="checkbox" name="systems" value={k} checked={systems.includes(k)} onChange={() => toggle(k)} className="h-4 w-4 accent-brand-600" />
              {VISIT_SYSTEMS[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Date" required>
          <Input name="visitDate" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} required className="h-11 sm:h-9.5" />
        </Field>
        <Field label="Time">
          <Select name="timeSlot" defaultValue="morning" className="h-11 sm:h-9.5">
            {Object.entries(TIME_SLOTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Site engineer" required hint={suggested ? `Suggested: ${suggested.name}, handles ${suggested.systems.filter((s) => systems.includes(s)).map(systemLabel).join(", ")}` : "Tick the systems to see who handles them."}>
          <Select name="engineerId" required value={engineerId || (suggested ? String(suggested.id) : "")} onChange={(e) => setEngineerId(e.target.value)} className="h-11 sm:h-9.5">
            <option value="" disabled>Choose an engineer</option>
            {ranked.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}{e.covers ? " (handles all)" : e.match ? ` (handles ${e.match} of ${systems.length})` : ""}{e.openVisitsOnDay ? `, ${e.openVisitsOnDay} visit${e.openVisitsOnDay === 1 ? "" : "s"} that day` : ""}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {askSite ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Site or customer name" required={!defaults.leadId && !defaults.customerId && !defaults.projectId}>
            <Input name="siteName" defaultValue={defaults.siteName ?? ""} maxLength={200} className="h-11 sm:h-9.5" />
          </Field>
          <Field label="Contact person"><Input name="contactName" defaultValue={defaults.contactName ?? ""} maxLength={120} className="h-11 sm:h-9.5" /></Field>
          <Field label="Phone"><Input name="phone" type="tel" defaultValue={defaults.phone ?? ""} maxLength={30} className="h-11 sm:h-9.5" /></Field>
          <Field label="Map link" hint="Paste a Google Maps link if you have one."><Input name="mapLink" type="url" maxLength={500} placeholder="https://maps.google.com/..." className="h-11 sm:h-9.5" /></Field>
          <Field label="Site address" className="sm:col-span-2"><Textarea name="address" rows={2} defaultValue={defaults.address ?? ""} maxLength={1000} /></Field>
        </div>
      ) : (
        <>
          {defaults.siteName && <input type="hidden" name="siteName" value={defaults.siteName} />}
          <p className="text-caption text-ink-soft">
            Address and phone come from the record{defaults.address ? `: ${defaults.address}` : ""}{defaults.phone ? `, ${defaults.phone}` : ""}.
          </p>
          <Field label="Map link" hint="Optional. Paste a Google Maps link for the site."><Input name="mapLink" type="url" maxLength={500} placeholder="https://maps.google.com/..." className="h-11 sm:h-9.5" /></Field>
        </>
      )}
      <Field label="Notes for the engineer">
        <Textarea name="notes" rows={2} maxLength={2000} placeholder="e.g. Ask for Mr Kumar at the gate. Check the pump room and terrace tank." />
      </Field>
      <div className="flex justify-end">
        <SubmitButton pendingText="Assigning…" className="w-full sm:w-auto">Assign visit</SubmitButton>
      </div>
    </form>
  );
}
