"use client";
/**
 * Access editor (v8): Read and Write per module, with the module's areas as nested checkboxes.
 * Ticking a module ticks all its areas, unticking it clears them, and a module with only some areas ticked shows as
 * partly ticked. Used on Settings > Users > Access and on the Add user form. Field names: r:<module>, w:<module>,
 * a:<module>:<area> (read on the server by ticksFromForm). Maintainer: Sirah Digital.
 */
import { useState } from "react";
import { ROLES, type Role } from "@/lib/constants";
import { ACCESS_PRESETS, MODULE_LABELS, MODULES, areasOf, type Module } from "@/lib/rbac";
import { stateFor, stateForPreset, toggle, type AccessState } from "@/lib/access-state";
import { Badge, Button, Field, Select } from "@/components/ui";

const lockCls = "pointer-events-none opacity-60";

/** The table of ticks. Controlled when value/onChange are given, otherwise it keeps its own state from initial. */
export function AccessEditor({ role, initial, value, onChange, locked = [] }: {
  role: Role; initial?: AccessState; value?: AccessState; onChange?: (s: AccessState) => void; locked?: Module[];
}) {
  const [own, setOwn] = useState<AccessState>(() => initial ?? stateFor(role, null));
  const state = value ?? own;
  const set = onChange ?? setOwn;
  const defaults = stateFor(role, null);
  const changed = MODULES.filter((m) => {
    const a = state[m], d = defaults[m];
    return a.read !== d.read || a.write !== d.write || areasOf(m).some((x) => a.areas[x.key] !== d.areas[x.key]);
  });
  const click = (m: Module, what: "read" | "write" | { area: string }) => {
    if (locked.includes(m)) return;
    set({ ...state, [m]: toggle(state[m], m, what) });
  };

  return (
    <div>
      <p className="border-b border-line px-4 py-2 text-caption text-ink-soft">
        {changed.length ? `${changed.length} module${changed.length === 1 ? "" : "s"} differ from the ${ROLES[role]} defaults` : `Same as the ${ROLES[role]} defaults`}.
        {" "}Areas under a module follow its Read and Write ticks.
      </p>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line text-left text-ink-soft">
          <th className="px-4 py-2 font-medium">Module and areas</th><th className="px-4 py-2 text-center font-medium">Read</th><th className="px-4 py-2 text-center font-medium">Write</th>
        </tr></thead>
        <tbody>
          {MODULES.map((m) => {
            const row = state[m];
            const defs = areasOf(m);
            const on = defs.filter((a) => row.areas[a.key]).length;
            const partial = row.read && defs.length > 0 && on < defs.length;
            const isLocked = locked.includes(m);
            const lk = isLocked ? { className: lockCls, tabIndex: -1 } : {};
            return [
              <tr key={m} className="border-t border-line first:border-0">
                <td className="px-4 py-2 font-medium text-ink">
                  {MODULE_LABELS[m]} {changed.includes(m) && <Badge tone="amber">changed</Badge>} {isLocked && <Badge tone="gray">your own, locked</Badge>}
                  {partial && <span className="ml-1 text-caption font-normal text-ink-soft">{on} of {defs.length} areas</span>}
                </td>
                <td className="px-4 py-2 text-center">
                  <input type="checkbox" name={`r:${m}`} checked={row.read} onChange={() => click(m, "read")} aria-label={`Read ${MODULE_LABELS[m]}`}
                    aria-checked={partial ? "mixed" : row.read} ref={(el) => { if (el) el.indeterminate = partial; }} {...lk} />
                </td>
                <td className="px-4 py-2 text-center">
                  <input type="checkbox" name={`w:${m}`} checked={row.write} onChange={() => click(m, "write")} aria-label={`Write ${MODULE_LABELS[m]}`} {...lk} />
                </td>
              </tr>,
              ...defs.map((a) => (
                <tr key={`${m}:${a.key}`}>
                  <td className="py-1.5 pl-10 pr-4 text-ink-soft">{a.label}</td>
                  <td className="px-4 py-1.5 text-center">
                    <input type="checkbox" name={`a:${m}:${a.key}`} checked={!!row.areas[a.key]} onChange={() => click(m, { area: a.key })} aria-label={`${MODULE_LABELS[m]}: ${a.label}`} {...lk} />
                  </td>
                  <td className="px-4 py-1.5 text-center text-caption text-ink-faint">{row.areas[a.key] ? (row.write ? "write" : "read") : "off"}</td>
                </tr>
              )),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Add user form: the role select, presets and the access editor together. Changing the role or pressing
 * "Reset to role defaults" puts the ticks back on the role defaults; a preset sets its role and ticks.
 */
export function NewUserAccess({ defaultRole = "engineer" }: { defaultRole?: Role }) {
  const [role, setRole] = useState<Role>(defaultRole);
  const [state, setState] = useState<AccessState>(() => stateFor(defaultRole, null));
  const pickRole = (r: Role) => { setRole(r); setState(stateFor(r, null)); };
  return (
    <>
      <Field label="Role" required>
        <Select data-help="users-add-role" name="role" value={role} onChange={(e) => pickRole(e.target.value as Role)} required>
          {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-ink">Access</span>
          {ACCESS_PRESETS.map((p) => (
            <Button key={p.key} type="button" variant="secondary" size="sm" title={p.description}
              onClick={() => { const s = stateForPreset(p.key); if (s) { setRole(p.role); setState(s); } }}>Apply {p.label}</Button>
          ))}
          <Button type="button" variant="ghost" size="sm" onClick={() => setState(stateFor(role, null))}>Reset to role defaults</Button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-line">
          <AccessEditor role={role} value={state} onChange={setState} />
        </div>
      </div>
    </>
  );
}
