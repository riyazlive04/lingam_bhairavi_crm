import type { OutstandingFilter } from "@/lib/billing";

export type OutstandingSearch = { q?: string; from?: string; to?: string; sp?: string };

const isDate = (v?: string): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Reads ?q=&from=&to= for the receivables and payables reports. From after To is swapped. */
export function parseOutstandingFilter(sp: OutstandingSearch): OutstandingFilter & { active: number } {
  let from = isDate(sp.from) ? sp.from : undefined;
  let to = isDate(sp.to) ? sp.to : undefined;
  if (from && to && from > to) [from, to] = [to, from];
  const q = sp.q?.trim() || undefined;
  // v9 receivables: by the invoices' salesperson (a user id, or "none" for not set)
  const salesperson = sp.sp === "none" ? ("none" as const) : /^\d+$/.test(sp.sp ?? "") && Number(sp.sp) > 0 ? Number(sp.sp) : undefined;
  return { q, from, to, salesperson, active: [q, from || to, salesperson != null].filter(Boolean).length };
}

/** The same filters as a query string (with a leading ?), for links such as the Excel download. */
export function outstandingQuery(f: OutstandingFilter, extra: Record<string, string | number | undefined> = {}): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  if (f.salesperson != null) p.set("sp", String(f.salesperson));
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}
