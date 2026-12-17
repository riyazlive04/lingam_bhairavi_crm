/**
 * State of the Access editor (v8), pure so the tick rules are unit-tested and the server page can build the first state.
 * Maintainer: Sirah Digital.
 */
import type { Role } from "./constants";
import { MODULES, areasOf, effectiveAccess, effectiveAreas, presetTicks, type AccessOverrides, type Module } from "./rbac";

export type AccessRow = { read: boolean; write: boolean; areas: Record<string, boolean> };
export type AccessState = Record<Module, AccessRow>;

/** The ticks a role (plus saved overrides) gives, as editor state. */
export function stateFor(role: Role, access: AccessOverrides | null | undefined): AccessState {
  const who = { role, access: access ?? null };
  return Object.fromEntries(MODULES.map((m) => [m, { ...effectiveAccess(who, m), areas: effectiveAreas(who, m) }])) as AccessState;
}

/** The ticks a preset gives (all areas of a module it includes). */
export function stateForPreset(key: string): AccessState | null {
  const t = presetTicks(key);
  if (!t) return null;
  return Object.fromEntries(MODULES.map((m) => {
    const x = t[m] ?? { read: false, write: false };
    return [m, { read: x.read, write: x.write, areas: Object.fromEntries(areasOf(m).map((a) => [a.key, x.read])) }];
  })) as AccessState;
}

const allAreas = (m: Module, on: boolean) => Object.fromEntries(areasOf(m).map((a) => [a.key, on]));

/** One click on a module, write or area box. Pure, so the rules are unit-tested. */
export function toggle(row: AccessRow, m: Module, what: "read" | "write" | { area: string }): AccessRow {
  const defs = areasOf(m);
  const full = row.read && defs.every((a) => row.areas[a.key]);
  if (what === "read") {
    // a fully ticked module goes off; an unticked or partly ticked one goes fully on
    return full ? { read: false, write: false, areas: allAreas(m, false) } : { read: true, write: row.write, areas: allAreas(m, true) };
  }
  if (what === "write") {
    if (row.write) return { ...row, write: false };
    return row.read ? { ...row, write: true } : { read: true, write: true, areas: allAreas(m, true) };
  }
  const areas = { ...row.areas, [what.area]: !row.areas[what.area] };
  if (defs.every((a) => !areas[a.key])) return { read: false, write: false, areas };
  return { ...row, read: true, areas };
}
