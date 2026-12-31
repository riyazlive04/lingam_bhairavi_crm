"use client";
/**
 * Customer or supplier dropdown with a "+ New customer" / "+ New supplier" button that opens a small panel right
 * under it. The panel saves through the same rules as the Customers and Vendors screens (party-actions, lib/parties),
 * then adds the new party to the list and picks it, so nothing else typed on the form is lost.
 *
 * The panel is not a nested form: its inputs have no name (they are never posted with the outer form) and Enter adds
 * the party instead of submitting the page. Picking a party (or adding one) fires a normal change event on the select,
 * so other parts of the form (payment terms, due date) can follow it.
 * A customer name like an existing one (lib/party-similar) is not added at once: the panel lists the similar
 * customers to pick instead, or "Create anyway". Maintainer: Sirah Digital.
 */
import { useEffect, useId, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";
import { Button, Input, Select, Textarea, cx } from "@/components/ui";
import { GstinFormField } from "@/components/gstin-field";
import { GST_STATE_CODES } from "@/lib/tally/xml";
import { taxpayerAddress, taxpayerName } from "@/lib/gst-lookup-core";
import { createCustomerInline, createVendorInline, type InlinePartyResult } from "@/app/(app)/party-actions";
import type { NewParty, SimilarParty } from "@/lib/parties";
import { PARTY_NAME_HINT } from "@/lib/party-similar";

export type PartyOption = { id: number; label: string; days?: number | null };
export type PartyKind = "customer" | "vendor";

const STATES = Object.entries(GST_STATE_CODES).sort((a, b) => a[1].localeCompare(b[1]));
const HOME_STATE = "Tamil Nadu";

type Draft = { name: string; gstin: string; contactPerson: string; phone: string; email: string; address: string; city: string; state: string; paymentTermsDays: string };
const emptyDraft = (): Draft => ({ name: "", gstin: "", contactPerson: "", phone: "", email: "", address: "", city: "", state: HOME_STATE, paymentTermsDays: "30" });

export const partyLabel = (p: { name: string; city?: string | null }) => `${p.name}${p.city ? ` (${p.city})` : ""}`;
const creditLabel = (p: { name: string; paymentTermsDays: number }) => `${p.name} (${p.paymentTermsDays} days credit)`;
const phoneLabel = (p: { name: string; phone: string | null }) => `${p.name}${p.phone ? ` (${p.phone})` : ""}`;

export function PartyPicker({
  kind, name, options, value, defaultValue, onChange, onCreated, required, disabled, canCreate, lookup, via, placeholder, dataHelp, id, className, optionLabel = "city", label, hint,
}: {
  kind: PartyKind;
  /** the select's form field name (customerId, vendorId) */
  name?: string;
  options: PartyOption[];
  /** controlled value; leave out to let the picker keep its own */
  value?: string;
  defaultValue?: string | number | null;
  onChange?: (id: string) => void;
  onCreated?: (p: NewParty) => void;
  required?: boolean;
  disabled?: boolean;
  /** the user may add customers (or vendors); others see a short hint instead of the button */
  canCreate: boolean;
  /** the GST lookup service is ready (server: gstLookupReady) */
  lookup: boolean;
  /** where it is used, kept in the audit entry: invoice, cash_bill, order, purchase_order, purchase_invoice */
  via: string;
  placeholder?: string;
  dataHelp?: string;
  id?: string;
  className?: string;
  /** how a party added here is listed, like the other options: "Name (City)", "Name (30 days credit)", "Name (phone)" or the name */
  optionLabel?: "city" | "credit" | "phone" | "name";
  /** field label shown above (use this, not a wrapping <Field>: the panel has its own labels) */
  label?: string;
  hint?: string;
}) {
  const isCustomer = kind === "customer";
  const noun = isCustomer ? "customer" : "supplier";
  const autoId = useId();
  const selectId = id ?? `${autoId}-party`;
  const selectRef = useRef<HTMLSelectElement>(null);
  const [list, setList] = useState<PartyOption[]>(options);
  const [own, setOwn] = useState(defaultValue == null ? "" : String(defaultValue));
  const current = value ?? own;
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Draft>(emptyDraft);
  const [error, setError] = useState<{ message: string; field?: string; similar?: SimilarParty[] } | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const announce = useRef<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  // the server list can change after a save elsewhere; keep the ones added here
  const optionsKey = options.map((o) => `${o.id}:${o.days ?? ""}:${o.label}`).join("|");
  useEffect(() => {
    setList((prev) => {
      const extra = prev.filter((p) => !options.some((o) => o.id === p.id));
      return [...options, ...extra];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the content, not the array passed each render
  }, [optionsKey]);

  // after a party is added and picked, tell the rest of the form, the same way a person picking it would
  useEffect(() => {
    if (!announce.current || !selectRef.current) return;
    if (selectRef.current.value === announce.current) {
      announce.current = null;
      selectRef.current.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });

  useEffect(() => { if (open) nameRef.current?.focus(); }, [open]);

  const pick = (v: string) => {
    if (value === undefined) setOwn(v);
    onChange?.(v);
  };

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setD((x) => ({ ...x, [k]: v })); if (error?.field === k) setError(null); };

  /** picks a similar customer that is already in the list, instead of adding a new one */
  const pickExisting = (id: number) => {
    announce.current = String(id);
    pick(String(id));
    setAdded(null);
    setD(emptyDraft());
    setError(null);
    setOpen(false);
  };

  const save = (confirmSimilar = false) => {
    if (pending) return;
    if (!d.name.trim()) { setError({ message: `Enter the ${noun}'s name`, field: "name" }); nameRef.current?.focus(); return; }
    setError(null);
    start(async () => {
      let r: InlinePartyResult;
      try {
        const input = { ...d, paymentTermsDays: d.paymentTermsDays, via, ...(confirmSimilar ? { confirmSimilar: true } : {}) };
        r = isCustomer ? await createCustomerInline(input) : await createVendorInline(input);
      } catch {
        r = { ok: false, error: `Could not add the ${noun}. Check your connection and try again.` };
      }
      if (!r.ok) { setError({ message: r.error, field: r.field, similar: r.similar }); return; }
      const p = r.party;
      setList((prev) => [...prev.filter((o) => o.id !== p.id), { id: p.id, label: optionLabel === "credit" ? creditLabel(p) : optionLabel === "phone" ? phoneLabel(p) : optionLabel === "name" ? p.name : partyLabel(p), days: p.paymentTermsDays }]);
      announce.current = String(p.id);
      pick(String(p.id));
      onCreated?.(p);
      setAdded(p.name);
      setD(emptyDraft());
      setOpen(false);
    });
  };

  // Enter adds the party (a textarea keeps its new line); it never submits the page's form
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); return; }
    if (e.key !== "Enter" || e.target instanceof HTMLTextAreaElement) return;
    if (e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    save();
  };

  const bad = (f: string) => (error?.field === f ? true : undefined);
  const panelId = `${autoId}-new`;
  return (
    <div className={cx("min-w-0 space-y-2", open && "sm:col-span-2", className)}>
      {label && (
        <label htmlFor={selectId} className="-mb-0.5 block text-sm font-medium text-ink">
          {label}{required && <span className="text-brand-600" aria-hidden> *</span>}
        </label>
      )}
      <div className="flex items-stretch gap-2">
        <Select
          ref={selectRef} id={selectId} name={name} value={current} required={required} disabled={disabled}
          onChange={(e) => { if (e.target.value !== current) setAdded(null); pick(e.target.value); }} className="min-w-0 flex-1" data-help={dataHelp}
        >
          <option value="">{placeholder ?? `Select a ${noun}`}</option>
          {list.map((o) => <option key={o.id} value={o.id} data-days={o.days ?? undefined}>{o.label}</option>)}
        </Select>
        {canCreate && !disabled && (
          <Button
            type="button" variant="secondary" onClick={() => { setOpen((o) => !o); setError(null); }}
            aria-expanded={open} aria-controls={panelId} className="shrink-0" data-help={isCustomer ? "party-new-customer" : "party-new-supplier"}
          >
            {open ? <X className="icon-sm" aria-hidden /> : <Plus className="icon-sm" aria-hidden />}
            <span className="hidden sm:inline">{open ? "Close" : isCustomer ? "New customer" : "New supplier"}</span>
            <span className="sm:hidden">{open ? "Close" : "New"}</span>
          </Button>
        )}
      </div>
      {hint && <p className="text-xs text-ink-soft">{hint}</p>}
      {!canCreate && !disabled && (
        <p className="text-xs text-ink-soft">
          {isCustomer ? "Not in the list? Ask someone who can add customers to add it." : "Not in the list? Ask the owner to add the supplier under Vendors."}
        </p>
      )}
      {added && !open && <p className="text-xs text-success" role="status">{added} added and picked.</p>}

      {open && (
        // not a <form>: this sits inside the page's form
        <div
          id={panelId} role="group" aria-label={`New ${noun}`} onKeyDown={onKey}
          className="rounded-xl border border-line bg-surface-2 p-3 sm:p-4" data-help={isCustomer ? "party-new-customer-panel" : "party-new-supplier-panel"}
        >
          <p className="mb-3 text-sm font-medium text-ink">New {noun}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block min-w-0 sm:col-span-2">
              <span className="mb-1 block text-sm font-medium text-ink">Name<span className="text-brand-600" aria-hidden> *</span></span>
              <Input ref={nameRef} value={d.name} onChange={(e) => set("name", e.target.value)} maxLength={200} autoComplete="organization" aria-invalid={bad("name")} />
              <span className="mt-1 block text-xs text-ink-soft">{PARTY_NAME_HINT}.</span>
            </label>
            <div className="min-w-0 sm:col-span-2">
              <GstinFormField
                value={d.gstin} onChange={(v) => set("gstin", v)} lookup={lookup} dataHelp="party-new-gstin"
                onValid={(g) => { if (isCustomer) set("state", g.state); }}
                onUseDetails={(t) => setD((x) => ({
                  ...x,
                  name: taxpayerName(t) || x.name,
                  address: taxpayerAddress({ ...t, city: "" }) || t.address || x.address,
                  city: t.city || t.district || x.city,
                  state: isCustomer && t.state && STATES.some(([, s]) => s === t.state) ? t.state : x.state,
                }))}
              />
            </div>
            <label className="block min-w-0">
              <span className="mb-1 block text-sm font-medium text-ink">Contact person</span>
              <Input value={d.contactPerson} onChange={(e) => set("contactPerson", e.target.value)} maxLength={120} />
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-sm font-medium text-ink">Phone</span>
              <Input value={d.phone} onChange={(e) => set("phone", e.target.value)} type="tel" inputMode="tel" maxLength={30} aria-invalid={bad("phone")} />
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-sm font-medium text-ink">Email</span>
              <Input value={d.email} onChange={(e) => set("email", e.target.value)} type="email" maxLength={160} aria-invalid={bad("email")} />
            </label>
            <label className="block min-w-0">
              <span className="mb-1 block text-sm font-medium text-ink">City</span>
              <Input value={d.city} onChange={(e) => set("city", e.target.value)} maxLength={80} />
            </label>
            <label className="block min-w-0 sm:col-span-2">
              <span className="mb-1 block text-sm font-medium text-ink">Address</span>
              <Textarea value={d.address} onChange={(e) => set("address", e.target.value)} className="min-h-16" />
            </label>
            {isCustomer && (
              <label className="block min-w-0">
                <span className="mb-1 block text-sm font-medium text-ink">State</span>
                <Select value={d.state} onChange={(e) => set("state", e.target.value)}>
                  {STATES.map(([code, s]) => <option key={code} value={s}>{s} ({code})</option>)}
                </Select>
                <span className="mt-1 block text-xs text-ink-soft">When a GSTIN is entered, its state is used.</span>
              </label>
            )}
            <label className="block min-w-0">
              <span className="mb-1 block text-sm font-medium text-ink">Payment terms (days)</span>
              <Input
                value={d.paymentTermsDays} onChange={(e) => set("paymentTermsDays", e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                inputMode="numeric" className="text-right" aria-invalid={bad("paymentTermsDays")}
              />
            </label>
          </div>
          {error && !error.similar?.length && <p className="mt-3 text-sm text-danger" role="alert">{error.message}</p>}
          {error?.similar?.length ? (
            <div className="mt-3 rounded-lg border border-warning-line bg-warning-soft p-3 text-sm" role="alert">
              <p className="font-medium text-ink">{error.similar.length === 1 ? "A customer with a similar name is already there:" : "Customers with similar names are already there:"}</p>
              <ul className="mt-2 space-y-1.5">
                {error.similar.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-2">
                    <span className="text-ink">{m.name}{m.city ? ` (${m.city})` : ""}</span>
                    {list.some((o) => o.id === m.id) && (
                      <Button type="button" size="sm" variant="secondary" onClick={() => pickExisting(m.id)} disabled={pending}>Use this one</Button>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-ink-soft">Is this a different company? Check the name and click Create anyway.</p>
              <Button type="button" size="sm" className="mt-2" onClick={() => save(true)} disabled={pending}>
                {pending ? "Adding…" : "Create anyway"}
              </Button>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="button" onClick={() => save()} disabled={pending} data-help={isCustomer ? "party-new-customer-save" : "party-new-supplier-save"}>
              {pending ? "Adding…" : isCustomer ? "Add customer" : "Add supplier"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => { setOpen(false); setError(null); }} disabled={pending}>Cancel</Button>
            <span className="text-xs text-ink-soft">The rest of this page stays as you typed it.</span>
          </div>
        </div>
      )}
    </div>
  );
}
