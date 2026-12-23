/**
 * HSN/SAC on document lines (owner, 23 Dec 2026: "HSN code to be pulled automatically"). Pure module, safe in the
 * browser; the database side is lib/hsn-server.ts. Maintainer: Sirah Digital.
 *
 * Where a line's HSN comes from, in order:
 *   1. the item master, when the line is picked from it (and again whenever the item changes);
 *   2. for a free-text line: the most recent line with the same, or a very similar, description that had an HSN
 *      (invoices, quotations, proformas), or an item with that exact name;
 *   3. the keyword list below (HSN_KEYWORDS), for this business;
 * and the user can always type it. The line keeps what was saved; prints, GST reports and Tally use the line's HSN
 * first, then the item's (lineHsn).
 */

/** Spaces, dots and dashes removed ("8424 90 00" becomes "84249000"). */
export const normalizeHsn = (raw: string | null | undefined) => String(raw ?? "").replace(/[\s.\-/]/g, "").toUpperCase().slice(0, 12);

/** Why a typed HSN/SAC cannot be saved, or null when it is fine (blank is fine). */
export function hsnProblem(raw: string | null | undefined): string | null {
  const h = normalizeHsn(raw);
  if (!h) return null;
  if (!/^\d+$/.test(h)) return "HSN/SAC has digits only, for example 8424 or 998719";
  if (h.length < 4 || h.length > 8) return "HSN/SAC is 4 to 8 digits, for example 8424 or 998719";
  return null;
}

/** The HSN to print or report for a line: the line's own, else the item's. */
export const lineHsn = (line: string | null | undefined, item: string | null | undefined): string => normalizeHsn(line) || normalizeHsn(item);

/** Services (SAC) start with 99. */
export const isSac = (hsn: string | null | undefined) => normalizeHsn(hsn).startsWith("99");

/**
 * Keyword list for free-text lines (fire safety work at LBE). The first rule that matches wins, so the more
 * specific words come first. Services use SAC codes: refilling and AMC maintenance 998719, installation 995463.
 */
export const HSN_KEYWORDS: { hsn: string; label: string; re: RegExp }[] = [
  { hsn: "998719", label: "Refilling service", re: /\b(re-?fill(ing|ed)?|recharg(e|ing)|hpt|hydro ?test(ing)?|re-?test(ing)?)\b/i },
  { hsn: "998719", label: "AMC and maintenance service", re: /\b(amc|annual maintenance|maintenance|servic(e|ing) charges?|repair(s|ing)?)\b/i },
  { hsn: "995463", label: "Installation service", re: /\b(install(ation|ing)?|erection|commission(ing)?|fixing charges?|labou?r charges?|testing and commissioning)\b/i },
  { hsn: "8424", label: "Fire extinguisher", re: /\b(fire )?extinguishers?\b|\b(abc|co2|dcp|foam|water) (type )?\d+(\.\d+)? ?(kg|ltr|l|litre)s?\b/i },
  { hsn: "8424", label: "Sprinkler", re: /\bsprinklers?\b/i },
  { hsn: "5909", label: "Fire hose", re: /\b(canvas|rrl|fire) hoses?\b/i },
  { hsn: "4009", label: "Rubber hose", re: /\bhoses?\b/i },
  { hsn: "8481", label: "Valve", re: /\b(valves?|hydrant valve|landing valve|gate valve|butterfly|check valve|nrv)\b/i },
  { hsn: "7307", label: "Pipe fittings", re: /\b(elbows?|tees?|reducers?|flanges?|couplings?|fittings?)\b/i },
  { hsn: "7306", label: "Pipe", re: /\b(gi|ms|erw)? ?pipes?\b/i },
  { hsn: "8413", label: "Pump", re: /\b(pumps?|pump ?set|jockey)\b/i },
  { hsn: "8531", label: "Fire alarm device", re: /\b(smoke detectors?|heat detectors?|detectors?|hooters?|sounders?|manual call points?|mcp|strobes?)\b/i },
  { hsn: "8537", label: "Panel", re: /\bpanels?\b/i },
  { hsn: "8544", label: "Cable", re: /\b(cables?|wires?|wiring)\b/i },
  { hsn: "3926", label: "Signage", re: /\b(sign ?boards?|signages?|signs?|glow ?signs?|photo ?luminescent)\b/i },
];

/** HSN from the keyword list, or null. */
export function hsnFromKeywords(text: string | null | undefined): { hsn: string; label: string } | null {
  const t = String(text ?? "");
  if (!t.trim()) return null;
  const k = HSN_KEYWORDS.find((x) => x.re.test(t));
  return k ? { hsn: k.hsn, label: k.label } : null;
}

/** Lower case words, punctuation dropped, spaces collapsed: the key two descriptions are compared on. */
export const descriptionKey = (text: string | null | undefined) =>
  String(text ?? "").toLowerCase().replace(/[^a-z0-9.]+/g, " ").replace(/\s+/g, " ").trim();

const words = (text: string) => new Set(descriptionKey(text).split(" ").filter((w) => w.length >= 2));

/** Share of words two descriptions have in common (Dice coefficient), 0 to 1. */
export function descriptionSimilarity(a: string, b: string): number {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return (2 * both) / (A.size + B.size);
}

/** How alike two descriptions must be for a past line's HSN to be suggested. */
export const SIMILAR_ENOUGH = 0.8;

export type HsnSource = "item" | "history" | "keyword" | "typed";
export type HsnSuggestion = { hsn: string; source: Exclude<HsnSource, "typed">; note: string };
export type HsnCandidate = { description: string; hsn: string; ref?: string | null };

/**
 * The best past line for a description: an exact match (same words) first, else the most alike one at or above
 * SIMILAR_ENOUGH. Candidates are newest first, so on a tie the newest wins.
 */
export function bestHistoryMatch(text: string, candidates: HsnCandidate[]): (HsnCandidate & { exact: boolean }) | null {
  const key = descriptionKey(text);
  if (key.length < 3) return null;
  let best: { c: HsnCandidate; score: number } | null = null;
  for (const c of candidates) {
    if (hsnProblem(c.hsn) || !normalizeHsn(c.hsn)) continue;
    if (descriptionKey(c.description) === key) return { ...c, hsn: normalizeHsn(c.hsn), exact: true };
    const s = descriptionSimilarity(text, c.description);
    if (s >= SIMILAR_ENOUGH && (!best || s > best.score)) best = { c, score: s };
  }
  return best ? { ...best.c, hsn: normalizeHsn(best.c.hsn), exact: false } : null;
}

/** History first, then keywords. */
export function suggestFrom(text: string, candidates: HsnCandidate[]): HsnSuggestion | null {
  const h = bestHistoryMatch(text, candidates);
  if (h) return { hsn: h.hsn, source: "history", note: h.ref ? `Same as ${h.ref}` : "Used before for this description" };
  const k = hsnFromKeywords(text);
  return k ? { hsn: k.hsn, source: "keyword", note: `Usual code for ${k.label.toLowerCase()}` } : null;
}

/**
 * Default of the "Also save to the item master" tick on an item line whose HSN was typed or changed:
 * ticked when the item has no HSN, unticked when it already has a different one; no tick when they are the same.
 */
export function saveToItemDefault(lineHsnValue: string | null | undefined, itemHsn: string | null | undefined): boolean | null {
  const l = normalizeHsn(lineHsnValue), i = normalizeHsn(itemHsn);
  if (!l || l === i || hsnProblem(l)) return null;
  return !i;
}
