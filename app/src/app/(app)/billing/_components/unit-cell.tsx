"use client";
import { useState } from "react";
import { li } from "@/components/patterns";
import { COMMON_UOMS } from "@/lib/units";

/** Units offered on bill lines: the shared list plus a few billing ones. Anything else is typed with "Other". */
export const BILL_UOMS: readonly string[] = [...COMMON_UOMS.map((u) => u.value), "Box", "Roll"];
const OTHER = "__other__";

/**
 * Unit of a bill line (v9, accounts: "the unit is stuck at Nos"). A drop-down of the usual units, so every unit is
 * offered whatever the line holds now (a datalist only shows the options matching what is already typed), and
 * "Other" for a unit that is not in the list. Defaults from the picked item; always editable.
 */
export function UnitCell({ value, onChange, line }: { value: string; onChange: (unit: string) => void; line: number }) {
  const known = BILL_UOMS.some((u) => u.toLowerCase() === value.trim().toLowerCase());
  const [typing, setTyping] = useState(false);
  if (typing || (value.trim() !== "" && !known)) {
    return (
      <span className="flex items-center gap-1">
        <input className={li.input} maxLength={20} value={value} aria-label={`Unit, line ${line}`} placeholder="Unit" autoFocus={typing}
          onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="shrink-0 px-1 text-caption text-brand-700 underline dark:text-brand-300" aria-label={`Pick the unit from the list, line ${line}`}
          onClick={() => { setTyping(false); onChange("Nos"); }}>List</button>
      </span>
    );
  }
  const current = BILL_UOMS.find((u) => u.toLowerCase() === value.trim().toLowerCase()) ?? "Nos";
  return (
    <select className={li.input} value={current} aria-label={`Unit, line ${line}`}
      onChange={(e) => { if (e.target.value === OTHER) { setTyping(true); onChange(""); } else onChange(e.target.value); }}>
      {BILL_UOMS.map((u) => <option key={u} value={u}>{u === "LS" ? "LS (Lump sum)" : u}</option>)}
      <option value={OTHER}>Other…</option>
    </select>
  );
}
