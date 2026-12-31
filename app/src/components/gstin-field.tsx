"use client";
/**
 * GSTIN input that checks as you type (format, state code and check character, lib/gstin), shows the state and PAN,
 * and, when an admin has set up the GST lookup service (Settings, System), fetches the public taxpayer details and
 * offers "Use these details" to fill the name and address. Without a key it still fills the state.
 * The details show the business name first (trade name, else legal name), the same name "Use these details" fills;
 * a different legal name (for a proprietorship, the owner's own name) is shown below it.
 * A failed lookup never blocks saving. Maintainer: Sirah Digital.
 *
 * Two ways to use it:
 * - in a server-rendered form: <GstinField name="gstin" defaultValue={c.gstin} lookup={ready} fill={{ name: "name", address: "address", city: "city", state: "state" }} />
 *   fills those named inputs of the same form;
 * - in a client form: <GstinField value={v} onChange={setV} lookup={ready} onValid={...} onUseDetails={...} />.
 */
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { BadgeCheck, Search } from "lucide-react";
import { Button, Input, cx } from "@/components/ui";
import { checkGstin, normalizeGstin } from "@/lib/gstin";
import { taxpayerAddress, taxpayerName, type GstTaxpayer } from "@/lib/gst-lookup-core";
import { lookupGstinDetails } from "@/app/(app)/party-actions";

type Fill = { name?: string; address?: string; city?: string; state?: string };
type Valid = { gstin: string; state: string; stateCode: string; pan: string };

export const NO_LOOKUP_HINT = "Add a GST lookup key in Settings to fill the name and address automatically";

/** Sets a named field of the form (input, textarea or select) and tells listeners it changed. */
function setFormField(form: HTMLFormElement | null | undefined, name: string | undefined, value: string) {
  if (!form || !name || !value) return;
  const el = form.elements.namedItem(name);
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return;
  if (el instanceof HTMLSelectElement && ![...el.options].some((o) => o.value === value)) return;
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function GstinField({
  name, value, defaultValue, onChange, lookup, onValid, onUseDetails, fill, id, dataHelp, autoFocus,
}: {
  name?: string;
  value?: string;
  defaultValue?: string | null;
  onChange?: (v: string) => void;
  /** the GST lookup service is switched on with a key (server: gstLookupReady) */
  lookup: boolean;
  onValid?: (v: Valid) => void;
  onUseDetails?: (t: GstTaxpayer) => void;
  /** names of inputs in the same form to fill (server-rendered forms) */
  fill?: Fill;
  id?: string;
  dataHelp?: string;
  autoFocus?: boolean;
}) {
  const autoId = useId();
  const inputId = id ?? `${autoId}-gstin`;
  const ref = useRef<HTMLInputElement>(null);
  const [own, setOwn] = useState(normalizeGstin(defaultValue));
  const v = value !== undefined ? normalizeGstin(value) : own;
  const initial = useRef(normalizeGstin(value ?? defaultValue));
  const [touched, setTouched] = useState(false);
  const [details, setDetails] = useState<{ gstin: string; data: GstTaxpayer; cached: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [used, setUsed] = useState(false);
  const [pending, start] = useTransition();
  const asked = useRef("");
  const check = checkGstin(v);
  const ok = check.ok;

  const set = (raw: string) => {
    const n = normalizeGstin(raw).slice(0, 15);
    if (value === undefined) setOwn(n);
    onChange?.(n);
    setUsed(false);
  };

  // a valid GSTIN fills the state at once (the GSTIN's state is the place of supply)
  const validKey = ok ? check.gstin : "";
  useEffect(() => {
    if (!validKey) return;
    const c = checkGstin(validKey);
    if (!c.ok) return;
    onValid?.({ gstin: c.gstin, state: c.state, stateCode: c.stateCode, pan: c.pan });
    if (fill?.state) setFormField(ref.current?.form, fill.state, c.state);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the GSTIN itself changes
  }, [validKey]);

  const runLookup = (gstin: string) => {
    asked.current = gstin;
    setProblem(null);
    start(async () => {
      try {
        const r = await lookupGstinDetails(gstin);
        if (asked.current !== gstin) return;
        if (r.ok) setDetails({ gstin, data: r.data, cached: r.cached });
        else { setDetails(null); setProblem(r.message); }
      } catch {
        if (asked.current === gstin) setProblem("The details could not be fetched. You can still type them and save.");
      }
    });
  };

  // a newly typed valid GSTIN is looked up once; one already saved on the record waits for the button
  useEffect(() => {
    if (!lookup || !validKey || validKey === asked.current) return;
    if (validKey === initial.current && !touched) return;
    runLookup(validKey);
  }, [validKey, lookup, touched]);

  const use = (t: GstTaxpayer) => {
    if (onUseDetails) onUseDetails(t);
    const form = ref.current?.form;
    setFormField(form, fill?.name, taxpayerName(t));
    setFormField(form, fill?.address, taxpayerAddress({ ...t, city: "" }) || t.address);
    setFormField(form, fill?.city, t.city || t.district);
    setUsed(true);
  };

  const showProblem = !ok && !!check.problem && (touched || v.length >= 15);
  const shown = details && details.gstin === validKey ? details.data : null;
  return (
    <div className="space-y-1.5">
      <Input
        ref={ref} id={inputId} name={name} value={v} onChange={(e) => set(e.target.value)} onBlur={() => setTouched(true)}
        maxLength={20} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="33ABCDE1234F1Z7" data-help={dataHelp}
        className="font-mono uppercase" aria-invalid={showProblem || undefined} aria-describedby={`${inputId}-status`} autoFocus={autoFocus}
      />
      <div id={`${inputId}-status`} aria-live="polite" className="space-y-1.5 text-caption">
        {showProblem && <p className="text-danger">{check.problem}</p>}
        {ok && (
          <p className="inline-flex flex-wrap items-center gap-x-1.5 text-success">
            <BadgeCheck className="icon-xs" aria-hidden /> Valid GSTIN. State {check.state} ({check.stateCode}), PAN {check.pan}
          </p>
        )}
        {ok && !lookup && <p className="text-ink-soft">{NO_LOOKUP_HINT}.</p>}
        {ok && lookup && pending && <p className="text-ink-soft">Looking up the GSTIN…</p>}
        {ok && lookup && !pending && problem && <p className="text-warning">{problem}</p>}
        {ok && lookup && !pending && !shown && !problem && (
          <Button type="button" variant="secondary" size="sm" onClick={() => runLookup(validKey)} data-help="gstin-lookup">
            <Search className="icon-xs" aria-hidden /> Look up name and address
          </Button>
        )}
        {shown && !pending && (
          <div className="rounded-lg border border-line bg-surface-2 p-2.5 text-sm" data-help="gstin-details">
            <div className="flex flex-wrap items-center gap-2">
              {/* the business (trade) name first: it is what "Use these details" fills; for a proprietorship the legal name is the owner's own name */}
              <span className="font-medium text-ink">{taxpayerName(shown) || "Name not given"}</span>
              {shown.status && (
                <span className={cx("rounded-full px-2 py-0.5 text-caption font-medium", shown.active ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
                  {shown.status}
                </span>
              )}
            </div>
            {shown.legalName && taxpayerName(shown) !== shown.legalName && <p className="text-caption text-ink-soft">Legal name (owner): {shown.legalName}</p>}
            {(shown.address || shown.city || shown.pincode) && <p className="whitespace-pre-line text-caption text-ink-soft">{taxpayerAddress(shown)}{shown.state ? `, ${shown.state}` : ""}</p>}
            <p className="text-caption text-ink-faint">
              {[shown.registrationType, shown.constitution].filter(Boolean).join(", ")}{details?.cached ? " · saved lookup, no charge" : ""}
            </p>
            {!shown.active && shown.status && <p className="mt-1 text-caption text-danger">This GSTIN is not active. Check with the party before billing with GST.</p>}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={() => use(shown)} data-help="gstin-use-details">Use these details</Button>
              {used && <span className="text-caption text-success" role="status">Name and address filled. Check them before saving.</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * GstinField with its label and hint, laid out like <Field>. Use this rather than wrapping GstinField in <Field>:
 * the lookup buttons cannot sit inside a <label>.
 */
export function GstinFormField({ label = "GSTIN", hint, className, ...p }: Parameters<typeof GstinField>[0] & { label?: string; hint?: string; className?: string }) {
  const autoId = useId();
  const id = p.id ?? `${autoId}-gstin-input`;
  return (
    <div className={cx("block min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">{label}</label>
      <GstinField {...p} id={id} />
      {hint && <span className="mt-1.5 block text-xs text-ink-soft">{hint}</span>}
    </div>
  );
}
