"use client";
/**
 * v10: pick BOQ lines from the master item list, one category at a time (Pump house: every pump and motor size;
 * Hydrant: pipes, valves ...). Description, make and unit come from the item. No prices: the props carry none.
 * Each pump size (LPM) is its own master item, so a different pump is a different pick, never an edited description.
 */
import { useActionState, useEffect, useMemo, useState } from "react";
import { ListChecks, Search } from "lucide-react";
import { Input, Select } from "@/components/ui";
import { Callout, SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { MASTER_CATEGORIES, type MasterCategoryKey } from "@/lib/master-boq";
import { addMasterItemsToBoq, type MasterPickState } from "../master-pick-actions";

/** Price-free: only what the engineer may see. */
export type PickerItem = { id: number; name: string; make: string | null; uom: string; category: MasterCategoryKey; group: string };

export function MasterItemPicker({ quotationId, items }: { quotationId: number; items: PickerItem[] }) {
  const cats = MASTER_CATEGORIES.filter((c) => items.some((i) => i.category === c.key));
  const [cat, setCat] = useState<MasterCategoryKey | "">(cats[0]?.key ?? "");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [state, action] = useActionState<MasterPickState | null, FormData>(addMasterItemsToBoq, null);
  // a successful add clears the ticks (the page data refreshes in place)
  useEffect(() => { if (state?.ok) setPicked({}); }, [state]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((i) => i.category === cat && words.every((w) => `${i.name} ${i.make ?? ""} ${i.group}`.toLowerCase().includes(w)));
  }, [items, cat, q]);
  const ids = Object.keys(picked).map(Number);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  if (!cats.length) {
    return (
      <SectionCard title="Pick from the master item list" icon={ListChecks}
        description="The master item list has not been imported yet. The owner imports it from Items > Import master BOQ." />
    );
  }
  const toggle = (id: number, on: boolean) => setPicked((p) => {
    const n = { ...p };
    if (on) n[id] = n[id] ?? "1"; else delete n[id];
    return n;
  });

  return (
    <SectionCard title="Pick from the master item list" icon={ListChecks}
      description="Choose a category, tick the items and enter quantities. Make and unit come from the master; for another pump size pick that size, do not edit the description.">
      <form action={action} className="space-y-3">
        <input type="hidden" name="id" value={quotationId} />
        {ids.map((id) => (
          <span key={id} hidden>
            <input type="hidden" name="item" value={id} />
            <input type="hidden" name={`qty_${id}`} value={picked[id]} />
          </span>
        ))}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_1fr]">
          <Select value={cat} onChange={(e) => setCat(e.target.value as MasterCategoryKey)} aria-label="Category">
            {cats.map((c) => <option key={c.key} value={c.key}>{c.letter} - {c.label} ({items.filter((i) => i.category === c.key).length})</option>)}
          </Select>
          <div className="relative">
            <Search className="icon-sm pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. 2280 LPM, 100 mm, valve" className="pl-9" aria-label="Search the master items" />
          </div>
        </div>
        <div className="max-h-[28rem] overflow-y-auto rounded-lg border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface">
              <tr className="text-left text-caption text-ink-soft"><th className="w-10 px-2 py-1.5" /><th className="py-1.5 pr-2">Item</th><th className="py-1.5 pr-2">Make</th><th className="w-16 py-1.5 pr-2">Unit</th><th className="w-24 py-1.5 pr-2">Qty</th></tr>
            </thead>
            <tbody>
              {shown.map((i, n) => (
                <tr key={i.id} className="border-t border-line align-top">
                  <td className="px-2 py-1.5"><input type="checkbox" checked={i.id in picked} onChange={(e) => toggle(i.id, e.target.checked)} className="mt-1 h-4 w-4 accent-brand-600" aria-label={`Pick ${i.name}`} /></td>
                  <td className="py-1.5 pr-2">
                    {(n === 0 || shown[n - 1].group !== i.group) && <span className="block text-caption text-ink-soft">{i.group}</span>}
                    <span className="line-clamp-3" title={i.name}>{i.name}</span>
                  </td>
                  <td className="py-1.5 pr-2 text-ink-soft">{i.make ?? ""}</td>
                  <td className="py-1.5 pr-2 text-ink-soft">{i.uom}</td>
                  <td className="py-1.5 pr-2">
                    {i.id in picked && <Input type="number" inputMode="decimal" step="any" min={0} value={picked[i.id]} onChange={(e) => setPicked((p) => ({ ...p, [i.id]: e.target.value }))} aria-label={`Quantity of ${i.name}`} />}
                  </td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={5} className="px-3 py-4 text-center text-ink-soft">No item matches.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-caption text-ink-soft">
            {ids.length ? `${ids.length} ticked: ${ids.slice(0, 3).map((id) => byId.get(id)?.name.slice(0, 40)).join("; ")}${ids.length > 3 ? " …" : ""}` : "Nothing ticked yet"}
          </span>
          <SubmitButton className="ml-auto" disabled={!ids.length} pendingText="Adding…">Add {ids.length || ""} to the BOQ</SubmitButton>
        </div>
        {state?.ok && <Callout tone="success">{state.ok}</Callout>}
        {state?.err && <Callout tone="danger">{state.err}</Callout>}
        <p className="text-caption text-ink-soft">Added items appear in &quot;Build the BOQ&quot; above; enter the measured quantities there and save.</p>
      </form>
    </SectionCard>
  );
}
