/**
 * Site visits and fitting progress (v6, REQ-092): labels, engineer suggestion, map links and fitting maths.
 * Pure module, safe in the browser and on the server. Maintainer: Sirah Digital.
 */
import { SYSTEMS } from "./constants";

/** Systems a visit can be about (and an engineer can be tagged with). */
export const VISIT_SYSTEMS = {
  hydrant_sprinkler: SYSTEMS.hydrant_sprinkler,
  fire_alarm: SYSTEMS.fire_alarm,
  pa_system: SYSTEMS.pa_system,
  extinguisher_new: SYSTEMS.extinguisher_new,
  extinguisher_refill: SYSTEMS.extinguisher_refill,
  general: SYSTEMS.general,
} as const;
export type VisitSystem = keyof typeof VISIT_SYSTEMS;
export const VISIT_SYSTEM_KEYS = Object.keys(VISIT_SYSTEMS) as VisitSystem[];
export const systemLabel = (k: string) => (VISIT_SYSTEMS as Record<string, string>)[k] ?? (SYSTEMS as Record<string, string>)[k] ?? k.replace(/_/g, " ");
/** Keeps only known system keys, without repeats. */
export const cleanSystems = (keys: unknown[]): VisitSystem[] =>
  [...new Set(keys.map(String))].filter((k): k is VisitSystem => k in VISIT_SYSTEMS);

export const TIME_SLOTS = {
  morning: "Morning (9 to 12)",
  afternoon: "Afternoon (12 to 4)",
  evening: "Evening (4 to 7)",
  any: "Any time",
} as const;
export type TimeSlot = keyof typeof TIME_SLOTS;
export const TIME_SLOT_KEYS = Object.keys(TIME_SLOTS) as [TimeSlot, ...TimeSlot[]];
export const slotLabel = (k: string) => (TIME_SLOTS as Record<string, string>)[k] ?? k;

export const VISIT_STATUSES = { scheduled: "Scheduled", visited: "Visited", cancelled: "Cancelled" } as const;
export type VisitStatus = keyof typeof VISIT_STATUSES;
export const visitStatusLabel = (s: string) => (VISIT_STATUSES as Record<string, string>)[s] ?? s;

export type EngineerOption = { id: number; name: string; systems: string[]; openVisitsOnDay?: number };

/**
 * Engineers who handle every system asked for come first, then those who handle some of them (most matched first),
 * then the rest. Ties go to the one with fewer visits that day, then by name. `match` is how many of the systems they cover.
 */
export function rankEngineers(engineers: EngineerOption[], systems: string[]): (EngineerOption & { match: number; covers: boolean })[] {
  const want = new Set(systems);
  return engineers
    .map((e) => {
      const match = e.systems.filter((s) => want.has(s)).length;
      return { ...e, match, covers: want.size > 0 && match === want.size };
    })
    .sort((a, b) => b.match - a.match || (a.openVisitsOnDay ?? 0) - (b.openVisitsOnDay ?? 0) || a.name.localeCompare(b.name));
}

/** Google Maps link for a point. */
export const mapsLinkFor = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
/** Google Maps search link for an address (used when no pin was saved). */
export const mapsSearchFor = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/** A valid latitude / longitude pair, or null. */
export function parseLatLng(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  if (lat == null || lng == null || String(lat).trim() === "" || String(lng).trim() === "") return null;
  const a = Number(lat), b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return { lat: Math.round(a * 1e6) / 1e6, lng: Math.round(b * 1e6) / 1e6 };
}

/** Only http(s) links are kept (a pasted map link must never become a javascript: URL). */
export function cleanMapLink(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- fitting
export type FittingLine = { qty: number; fittedQty: number };

/** Progress of one line, 0 to 100 (over-fitting caps at 100). Lines with no quantity count as done once anything is fitted. */
export function linePct(l: FittingLine): number {
  if (l.qty <= 0) return l.fittedQty > 0 ? 100 : 0;
  return Math.min(100, Math.round((l.fittedQty / l.qty) * 1000) / 10);
}

/** Overall progress: the average of the line percentages, so a line of 500 m pipe does not swamp 4 pumps. */
export function overallPct(lines: FittingLine[]): number {
  if (!lines.length) return 0;
  return Math.round((lines.reduce((s, l) => s + linePct(l), 0) / lines.length) * 10) / 10;
}

/** Warning text when the fitted quantity goes over the ordered quantity, else null. */
export function overFitWarning(l: FittingLine & { uom?: string }): string | null {
  if (l.fittedQty <= l.qty + 1e-9) return null;
  const extra = Math.round((l.fittedQty - l.qty) * 1000) / 1000;
  return `Fitted ${extra} ${l.uom ?? ""} more than ordered`.replace(/\s+/g, " ").trim() + ". Check the quantity or raise an additional quote.";
}

/** "Customer (System)" project name suggestion from a won quote or survey (REQ-096). */
export function suggestProjectName(customer: string, systems: string[]): string {
  const names = [...new Set(systems.map(systemLabel))].filter(Boolean);
  const base = customer.trim() || "Project";
  return (names.length ? `${base} (${names.join(", ")})` : base).slice(0, 200);
}
