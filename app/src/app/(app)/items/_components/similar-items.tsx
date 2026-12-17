"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { findSimilarItems } from "../actions";

type Hit = Awaited<ReturnType<typeof findSimilarItems>>[number];

/**
 * Duplicate warning on the item form: watches the name, size and make fields of the form it sits in and lists
 * items already in the master that look the same. It only warns; saving is never blocked.
 */
export function SimilarItems({ excludeId }: { excludeId?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hits, setHits] = useState<Hit[]>([]);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seq = 0;
    const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? "";
    const check = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const mine = ++seq;
        try {
          const r = await findSimilarItems({ name: val("name"), size: val("size"), make: val("make"), excludeId });
          if (mine === seq) setHits(r);
        } catch { /* a warning only: ignore failures */ }
      }, 500);
    };
    const onInput = (e: Event) => {
      const n = (e.target as HTMLInputElement | null)?.name;
      if (n === "name" || n === "size" || n === "make") check();
    };
    form.addEventListener("input", onInput);
    if (val("name") && !excludeId) check();
    return () => { form.removeEventListener("input", onInput); clearTimeout(timer); };
  }, [excludeId]);

  return (
    <div ref={ref} aria-live="polite" className="sm:col-span-2">
      {hits.length > 0 && (
        <div role="status" className="rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-sm text-ink">
          <p className="font-semibold">This looks like an item already in the master</p>
          <p className="text-ink-soft">Use the existing item if it is the same thing, so its cost, stock and price history stay in one place.</p>
          <ul className="mt-2 space-y-1">
            {hits.map((h) => (
              <li key={h.id}>
                <Link href={`/items/${h.id}`} target="_blank" className="font-mono text-brand-700 underline">{h.code}</Link>{" "}
                {h.name}{h.size && !h.name.includes(h.size) ? `, ${h.size}` : ""}{h.make && !h.name.includes(h.make) ? `, ${h.make}` : ""}
                <span className="text-caption text-ink-faint"> ({h.reason})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
