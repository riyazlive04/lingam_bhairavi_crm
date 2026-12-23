"use client";
/**
 * HSN/SAC cell for document line editors (tax invoice, cash bill, quotation, proforma, purchase order).
 * - An item line starts with the item's HSN (the editor sets it when the item is picked or changed).
 * - A free-text line gets a suggestion while the description is typed: the newest line with the same or a very
 *   similar description, else the usual code from the keyword list (lib/hsn). The suggestion can be edited.
 * - On an item line whose HSN was typed or changed, "Also save to the item master" appears: ticked when the item
 *   has no HSN, unticked when it has a different one. Only shown to people who may edit HSN on items.
 * Maintainer: Sirah Digital.
 */
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";
import { descriptionKey, hsnProblem, normalizeHsn, saveToItemDefault, type HsnSource, type HsnSuggestion } from "@/lib/hsn";
import { suggestHsnForLines } from "@/app/(app)/hsn-actions";

/** The HSN part of an editor line. */
export type HsnFields = { hsn?: string | null; hsnSource?: HsnSource | null; hsnNote?: string | null; hsnToItem?: boolean | null };

const isSuggestion = (s: HsnSource | null | undefined) => s === "history" || s === "keyword";

// Cells asking at about the same time (a quotation opened with many free-text lines) share one server call.
let queue: { text: string; done: (r: HsnSuggestion | null) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
async function flush() {
  const batch = queue.slice(0, 100);
  queue = queue.slice(100);
  timer = queue.length ? setTimeout(flush, 40) : null;
  try {
    const r = await suggestHsnForLines(batch.map((b) => b.text));
    batch.forEach((b, i) => b.done(r[i] ?? null));
  } catch {
    batch.forEach((b) => b.done(null)); // a suggestion is only a help; typing still works
  }
}
function askSuggestion(text: string): Promise<HsnSuggestion | null> {
  return new Promise((done) => {
    queue.push({ text, done });
    timer ??= setTimeout(flush, 40);
  });
}

/** HSN fields for a line when an item is picked (or the item changes). */
export const hsnFromItem = (itemHsn: string | null | undefined): HsnFields =>
  ({ hsn: normalizeHsn(itemHsn), hsnSource: normalizeHsn(itemHsn) ? "item" : null, hsnNote: null, hsnToItem: null });

/** HSN fields for a saved line being edited again: the saved value counts as confirmed. */
export const hsnFromSaved = (saved: string | null | undefined): HsnFields =>
  ({ hsn: normalizeHsn(saved), hsnSource: normalizeHsn(saved) ? "typed" : null, hsnNote: null, hsnToItem: null });

/** Whether "Also save to the item master" is ticked for this line (false when it is not shown). */
export function hsnTick(line: HsnFields, hasItem: boolean, itemHsn: string | null | undefined, canSaveToItem: boolean): boolean {
  if (!hasItem || !canSaveToItem) return false;
  const def = saveToItemDefault(line.hsn, itemHsn);
  if (def === null) return false;
  return line.hsnToItem ?? def;
}

/** What the editor posts for the line: { hsn, hsnToItem }. */
export function hsnPayload(line: HsnFields, hasItem: boolean, itemHsn: string | null | undefined, canSaveToItem: boolean) {
  const h = normalizeHsn(line.hsn);
  return { hsn: h || null, hsnToItem: hsnTick(line, hasItem, itemHsn, canSaveToItem) };
}

/** First HSN problem among lines, for a message before saving (the server checks again). */
export function firstHsnProblem(lines: HsnFields[]): string | null {
  for (const l of lines) { const p = hsnProblem(l.hsn); if (p) return p; }
  return null;
}

export function HsnCell({
  line, onChange, description, hasItem, itemHsn, canSaveToItem, suggest = true, className, inputClassName, id,
}: {
  line: HsnFields;
  onChange: (patch: HsnFields) => void;
  /** the line's description, for the suggestion on free-text lines */
  description: string;
  hasItem: boolean;
  /** the picked item's HSN in the item master */
  itemHsn?: string | null;
  /** the user may edit HSN on items (rbac canEditItemHsn) */
  canSaveToItem: boolean;
  /** set false on a second copy of the same line (mobile card) so only one asks for suggestions */
  suggest?: boolean;
  className?: string;
  inputClassName?: string;
  id?: string;
}) {
  const change = useRef(onChange);
  change.current = onChange;
  const src = useRef(line.hsnSource);
  src.current = line.hsnSource;
  const key = descriptionKey(description);
  const latest = useRef(key);
  latest.current = key;
  const asked = useRef<string | null>(null);
  const hasValue = !!normalizeHsn(line.hsn);
  const wants = suggest && !hasItem && line.hsnSource !== "typed" && (!hasValue || isSuggestion(line.hsnSource));

  useEffect(() => {
    if (!wants) return;
    if (key.length < 3) {
      if (isSuggestion(src.current)) change.current({ hsn: "", hsnSource: null, hsnNote: null });
      asked.current = null;
      return;
    }
    if (asked.current === key) return;
    const t = setTimeout(() => {
      asked.current = key;
      void askSuggestion(description).then((r) => {
        if (latest.current !== key || src.current === "typed") return;
        if (r) change.current({ hsn: r.hsn, hsnSource: r.source, hsnNote: r.note });
        else if (isSuggestion(src.current)) change.current({ hsn: "", hsnSource: null, hsnNote: null });
      });
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the description; the text itself is read when asking
  }, [wants, key]);

  const problem = hsnProblem(line.hsn);
  const showTick = hasItem && canSaveToItem && saveToItemDefault(line.hsn, itemHsn) !== null;
  const ticked = hsnTick(line, hasItem, itemHsn, canSaveToItem);
  return (
    <div className={cx("min-w-0 space-y-1", className)}>
      <input
        id={id} value={line.hsn ?? ""} inputMode="numeric" maxLength={8} autoComplete="off" placeholder="HSN" aria-label="HSN/SAC"
        aria-invalid={problem ? true : undefined} title={problem ?? line.hsnNote ?? undefined} data-help="line-hsn"
        onChange={(e) => change.current({ hsn: e.target.value.replace(/[^\d]/g, "").slice(0, 8), hsnSource: "typed", hsnNote: null })}
        className={cx(
          "h-8 w-full min-w-[5.5rem] rounded-md border bg-surface px-2 font-mono text-xs text-ink outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20",
          problem ? "border-danger" : "border-line", inputClassName,
        )}
      />
      {problem && <p className="text-[11px] leading-tight text-danger">{problem}</p>}
      {!problem && isSuggestion(line.hsnSource) && line.hsnNote && <p className="text-[11px] leading-tight text-ink-faint">{line.hsnNote}</p>}
      {showTick && (
        <label className="flex items-start gap-1 text-[11px] leading-tight text-ink-soft" data-help="line-hsn-to-item">
          <input type="checkbox" checked={ticked} onChange={(e) => change.current({ hsnToItem: e.target.checked })} className="mt-px accent-brand-600" />
          Also save to the item master
        </label>
      )}
    </div>
  );
}

/**
 * The HSN cell for a server-rendered form (proforma invoice): posts the HSN as `name` and the item master tick as
 * `tickName` ("1" when ticked). Starts from the HSN worked out on the server (item, else a suggestion).
 */
export function HsnFormField({ name, tickName, defaultValue, source, note, hasItem, itemHsn, canSaveToItem }: {
  name: string;
  tickName: string;
  defaultValue?: string | null;
  source?: HsnSource | null;
  note?: string | null;
  hasItem: boolean;
  itemHsn?: string | null;
  canSaveToItem: boolean;
}) {
  const [line, setLine] = useState<HsnFields>({ hsn: normalizeHsn(defaultValue), hsnSource: source ?? null, hsnNote: note ?? null, hsnToItem: null });
  const p = hsnPayload(line, hasItem, itemHsn, canSaveToItem);
  return (
    <>
      <HsnCell line={line} onChange={(x) => setLine((l) => ({ ...l, ...x }))} description="" hasItem={hasItem} itemHsn={itemHsn} canSaveToItem={canSaveToItem} suggest={false} />
      <input type="hidden" name={name} value={p.hsn ?? ""} />
      <input type="hidden" name={tickName} value={p.hsnToItem ? "1" : ""} />
    </>
  );
}
