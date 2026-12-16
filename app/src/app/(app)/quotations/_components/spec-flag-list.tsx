"use client";
/**
 * Spec-to-confirm checkboxes with a live "N flagged" count on the save button. Maintainer: Sirah Digital.
 */
import { useState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { qty } from "@/lib/format";
import type { TechBoqLine } from "./offer-tech-boq-panel";

export function SpecFlagList({ lines }: { lines: TechBoqLine[] }) {
  const [flagged, setFlagged] = useState(() => new Set(lines.filter((l) => l.specToConfirm).map((l) => l.id)));
  const toggle = (id: number, on: boolean) => setFlagged((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  return (
    <>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {lines.map((l) => (
          <li key={l.id}>
            <label className="flex items-start gap-3 px-3 py-2 text-sm">
              <input type="checkbox" name="spec" value={l.id} checked={flagged.has(l.id)} onChange={(e) => toggle(l.id, e.target.checked)} className="mt-1" />
              <span className="min-w-0 flex-1">
                <span className="text-ink">{l.boqRef ? <span className="mr-1.5 text-caption text-ink-faint">{l.boqRef}</span> : null}{l.description}</span>
                <span className="block text-caption text-ink-soft">{qty(l.qty)} {l.uom}{l.remarks ? ` · ${l.remarks}` : ""}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="text-caption text-ink-soft">Write what to confirm (diameter, grade, make, rating) in the line remarks; it prints in the technical BOQ.</p>
      <div className="flex justify-end">
        <SubmitButton variant="secondary" pendingText="Saving…">Save spec flags ({flagged.size} flagged)</SubmitButton>
      </div>
    </>
  );
}
