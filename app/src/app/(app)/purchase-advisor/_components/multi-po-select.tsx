"use client";
/**
 * v10 (client meeting 31 Dec 2026): tick Short now items (or a whole customer order), pick the vendor per item,
 * then raise one PO per vendor with all its ticked items. Small client islands inside the server-rendered table,
 * sharing one selection through context. Grouping is in ./multi-po.ts. Maintainer: Sirah Digital.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { ShoppingCart } from "lucide-react";
import { money0, qty } from "@/lib/format";
import { LinkButton, cx } from "@/components/ui";
import { groupForPos, ordersOf, type MultiPoRow, type VendorChoice } from "./multi-po";

type Ctx = {
  rows: MultiPoRow[];
  byId: Map<number, MultiPoRow>;
  showCost: boolean;
  selected: Set<number>;
  choice: VendorChoice;
  toggle: (ids: number[], on: boolean) => void;
  choose: (itemId: number, vendorId: number | null) => void;
};
const MultiPoContext = createContext<Ctx | null>(null);
const useMultiPo = () => useContext(MultiPoContext);

const short = (s: string, n = 28) => (s.length > n ? `${s.slice(0, n - 2)}…` : s);

/** Holds the ticked items and the chosen vendors for everything inside it. */
export function MultiPoProvider({ rows, showCost, children }: { rows: MultiPoRow[]; showCost: boolean; children: ReactNode }) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [choice, setChoice] = useState<Record<number, number | null>>({});
  const byId = useMemo(() => new Map(rows.map((r) => [r.itemId, r])), [rows]);
  const toggle = useCallback((ids: number[], on: boolean) => setSelected((prev) => {
    const next = new Set(prev);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    return next;
  }), []);
  const choose = useCallback((itemId: number, vendorId: number | null) => setChoice((prev) => ({ ...prev, [itemId]: vendorId })), []);
  const value = useMemo(() => ({ rows, byId, showCost, selected, choice, toggle, choose }), [rows, byId, showCost, selected, choice, toggle, choose]);
  return <MultiPoContext.Provider value={value}>{children}</MultiPoContext.Provider>;
}

const boxCls = "size-4 rounded border-line accent-brand-600";

/** Tick box for one row. */
export function RowCheck({ itemId, dataHelp }: { itemId: number; dataHelp?: string }) {
  const c = useMultiPo();
  const row = c?.byId.get(itemId);
  if (!c || !row) return null;
  return (
    <label data-help={dataHelp} className="relative z-[1] inline-flex cursor-pointer items-center p-1">
      <input type="checkbox" className={boxCls} checked={c.selected.has(itemId)} onChange={(e) => c.toggle([itemId], e.target.checked)}
        aria-label={`Select ${row.name}`} />
    </label>
  );
}

/** Header tick box: all rows. */
export function SelectAllCheck() {
  const c = useMultiPo();
  if (!c || c.rows.length === 0) return null;
  const all = c.rows.every((r) => c.selected.has(r.itemId));
  return (
    <input type="checkbox" className={boxCls} checked={all} aria-label="Select all items"
      onChange={(e) => c.toggle(c.rows.map((r) => r.itemId), e.target.checked)} />
  );
}

/** "Buy from" vendor choice for one row: every vendor with its rate (rates only when costs are shown). */
export function RowVendorChoice({ itemId, dataHelp }: { itemId: number; dataHelp?: string }) {
  const c = useMultiPo();
  const row = c?.byId.get(itemId);
  if (!c || !row) return null;
  const cur = c.choice[itemId];
  const value = cur === null ? "" : String(row.options.find((o) => o.vendorId === cur)?.vendorId ?? row.options[0]?.vendorId ?? "");
  return (
    <label data-help={dataHelp} className="relative z-[1] mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption">
      <span className="text-ink-soft">Buy from</span>
      <select value={value} onChange={(e) => c.choose(itemId, e.target.value ? Number(e.target.value) : null)}
        className="h-8 max-w-full min-w-0 rounded-lg border border-line bg-surface px-2 text-caption text-ink"
        aria-label={`Vendor for ${row.name}`}>
        {row.options.map((o, i) => (
          <option key={o.vendorId} value={o.vendorId}>
            {o.vendorName}{c.showCost ? ` · ${o.rate != null ? money0(o.rate) : "no rate yet"}` : ""}{i === 0 ? " (suggested)" : ""}
          </option>
        ))}
        <option value="">{row.options.length ? "Another vendor (choose on the PO)" : "No vendor yet (choose on the PO)"}</option>
      </select>
    </label>
  );
}

/** Above the table: select all, clear, and tick a customer order to tick all its short items. */
export function MultiPoToolbar({ dataHelp }: { dataHelp?: string }) {
  const c = useMultiPo();
  const orders = useMemo(() => (c ? ordersOf(c.rows) : []), [c]);
  if (!c || c.rows.length === 0) return null;
  const all = c.rows.every((r) => c.selected.has(r.itemId));
  return (
    <div data-help={dataHelp} className="mb-3 rounded-xl border border-line bg-surface p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
          <input type="checkbox" className={boxCls} checked={all} onChange={(e) => c.toggle(c.rows.map((r) => r.itemId), e.target.checked)} />
          Select all ({c.rows.length})
        </label>
        {c.selected.size > 0 && (
          <button type="button" className="text-caption font-medium text-brand-700 hover:underline dark:text-brand-300" onClick={() => c.toggle([...c.selected], false)}>
            Clear ({c.selected.size})
          </button>
        )}
        <span className="text-caption text-ink-soft">Tick items, pick a vendor for each, then raise one PO per vendor.</span>
      </div>
      {orders.length > 0 && (
        <fieldset className="mt-2">
          <legend className="text-caption text-ink-soft">Or tick a customer order to select all its short items:</legend>
          <div className="mt-1 flex max-h-36 flex-wrap gap-2 overflow-y-auto">
            {orders.map((o) => {
              const on = o.itemIds.every((id) => c.selected.has(id));
              const some = !on && o.itemIds.some((id) => c.selected.has(id));
              return (
                <label key={o.id} className={cx("inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption",
                  on ? "border-brand-500 bg-brand-50 text-ink dark:bg-brand-800/30" : "border-line text-ink-soft")}>
                  <input type="checkbox" className={boxCls} checked={on} ref={(el) => { if (el) el.indeterminate = some; }}
                    onChange={(e) => c.toggle(o.itemIds, e.target.checked)} aria-label={`Select all short items of ${o.number}`} />
                  <span className="font-medium text-ink">{o.number}</span>
                  {o.customerName && <span>· {short(o.customerName, 24)}</span>}
                  <span>· {o.itemIds.length} item{o.itemIds.length === 1 ? "" : "s"}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}

/** Sticky bar under the table: "Raise POs for N items" with one button per vendor. */
export function MultiPoBar({ dataHelp }: { dataHelp?: string }) {
  const c = useMultiPo();
  const groups = useMemo(() => (c ? groupForPos(c.rows, c.selected, c.choice) : []), [c]);
  if (!c || c.rows.length === 0) return null;
  const n = groups.reduce((s, g) => s + g.lines.length, 0);
  return (
    <div data-help={dataHelp} role="region" aria-label="Raise POs"
      className="sticky bottom-nav-offset z-20 -mx-4 mt-3 border-t border-line bg-surface/95 p-3 backdrop-blur-md sm:mx-0 sm:rounded-2xl sm:border sm:shadow-md lg:bottom-4">
      {n === 0 ? (
        <p className="text-caption text-ink-soft">Tick the items to buy together. You get one PO per vendor.</p>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">
            Raise POs for {n} item{n === 1 ? "" : "s"}
            <span className="font-normal text-ink-soft"> · {groups.length} PO{groups.length === 1 ? "" : "s"}</span>
          </p>
          <ul className="flex flex-wrap gap-2">
            {groups.map((g) => (
              <li key={g.key}>
                <LinkButton size="sm" variant={g.vendorId ? "primary" : "secondary"} href={g.href}
                  title={g.lines.map((l) => `${l.name}: ${qty(l.qty)}`).join("\n")}>
                  <ShoppingCart className="icon-sm" aria-hidden />
                  {g.vendorName ? `Raise PO with ${short(g.vendorName)}` : "No vendor yet: open PO"}
                  {` (${g.lines.length} item${g.lines.length === 1 ? "" : "s"}${g.part ? `, part ${g.part.n} of ${g.part.of}` : ""})`}
                  {c.showCost && g.total != null && <span className="font-normal opacity-80">· about {money0(g.total)}</span>}
                </LinkButton>
              </li>
            ))}
          </ul>
          <p className="text-caption text-ink-soft">Each button opens one PO form with all its items filled in. Check the rates and save it.</p>
        </div>
      )}
    </div>
  );
}
