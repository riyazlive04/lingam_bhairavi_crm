/**
 * Item matching. Maintainer: Sirah Digital. Pure functions only (pages, actions and tests use this file).
 *
 * - suggestItemsForText: best item master matches for a BOQ line description (Master BOQ linking).
 * - similarItems: items that look like the one being created (duplicate warning on New item).
 *
 * Sizes are normalised so "150 mm", "150mm dia", "150 NB" and "150NB" all read as 150nb.
 * Nothing here decides a link on its own: suggestions are shown for a person to accept.
 */

export type MatchItem = { id: number; code: string; name: string; groupName: string; size: string | null; make: string | null; uom: string };
export type ItemSuggestion = { item: MatchItem; score: number };

const STOP = new Set((
  "a an and the of for to in on at by with from as per or is are be all any each etc incl including include includes " +
  "supply supplying installation install installing installed testing test commissioning commission providing provide " +
  "fixing fix fixed erection laying lay necessary required requirement requirements suitable complete completely " +
  "type types like such along other others shall should will must capable approved make makes standard standards " +
  "nos no number qty quantity mtr mtrs meter meters metre metres rmt set sets lot item items job work works " +
  "dia diameter dia. local authority site approved"
).split(/\s+/));

/** Normalise sizes into single tokens: 150 mm / 150mm dia / 150 NB -> "150nb"; 6 kg -> "6kg"; 4.5 kg -> "4.5kg". */
const INCH_NB: Record<string, number> = { "1/2": 15, "3/4": 20, "1": 25, "1 1/4": 32, "1.25": 32, "1 1/2": 40, "1.5": 40, "2": 50, "2 1/2": 65, "2.5": 65, "3": 80, "4": 100, "5": 125, "6": 150, "8": 200, "10": 250, "12": 300 };

export function normaliseText(s: string): string {
  return s.toLowerCase()
    .replace(/[“”″]/g, '"')
    .replace(/(\d+(?:\s+\d\/\d|\.\d+|\/\d)?)\s*(?:"|inch(?:es)?\b|in\.)/g, (m, n: string) => {
      const nb = INCH_NB[n.replace(/\s+/g, " ").trim()];
      return nb ? ` ${nb}nb ` : m;
    })
    .replace(/[Ø⌀]/g, " dia ")
    .replace(/\bmild\s+steel\b/g, " ms ")
    .replace(/\bgalvani[sz]ed(?:\s+iron)?\b|\bg\.\s*i\.?(?=\s)/g, " gi ")
    .replace(/\bcarbon[\s-]*di[\s-]*oxide\b/g, " co2 ")
    .replace(/(\d+(?:\.\d+)?)\s*(?:mm|nb|n\.b\.?)\s*(?:dia(?:meter)?\.?|nb)?\b/g, " $1nb ")
    .replace(/(\d+(?:\.\d+)?)\s*kgs?\b/g, " $1kg ")
    .replace(/(\d+(?:\.\d+)?)\s*(?:ltrs?|litres?|liters?)\b/g, " $1ltr ")
    .replace(/(\d+(?:\.\d+)?)\s*(?:sq\.?\s*mm|sqmm)\b/g, " $1sqmm ")
    .replace(/[^a-z0-9.]+/g, " ")
    .replace(/\s\.+|\.+\s/g, " ")
    .trim();
}

const STEM: Record<string, string> = { piping: "pipe", pipes: "pipe", pipeline: "pipe", valves: "valve", hoses: "hose", sprinklers: "sprinkler", detectors: "detector", extinguishers: "extinguisher", cables: "cable", pumps: "pump", panels: "panel", fittings: "fitting", elbows: "elbow", tees: "tee", flanges: "flange", gaskets: "gasket", batteries: "battery", carbon: "co2" };
/** Plural and spelling variants to one word: pipes, piping -> pipe; valves -> valve. */
export function stem(t: string): string {
  if (STEM[t]) return STEM[t];
  if (t.length > 4 && t.endsWith("s") && !t.endsWith("ss") && !/\d/.test(t)) return t.slice(0, -1);
  return t;
}

export function tokens(s: string | null | undefined): string[] {
  if (!s) return [];
  return normaliseText(s).split(/\s+/).map(stem).filter((t) => t && !STOP.has(t) && (t.length > 1 || /\d/.test(t)));
}

const isSize = (t: string) => /^\d+(?:\.\d+)?(nb|kg|ltr|sqmm)$/.test(t);

/** The heading of a Master BOQ description: the words before the first colon, when there is a short one. */
/** Position of the heading colon: the first colon that is not part of a standard number ("IS:3589"). */
function headingColon(s: string): number {
  const m = /(?<!\b(?:IS|BS|EN|IEC|ISO|UL|NFPA)\s?):/i.exec(s);
  return m ? m.index : -1;
}

export function lineHeading(description: string): string {
  const i = headingColon(description);
  if (i > 0 && i <= 80) return description.slice(0, i).trim();
  return description.split(/[.,;\n]/)[0].trim().slice(0, 80);
}

function itemTokens(it: MatchItem): { words: string[]; sizes: string[]; make: Set<string> } {
  const make = new Set(tokens(it.make));
  const all = [...new Set([...tokens(it.name), ...tokens(it.groupName), ...tokens(it.size)])];
  return { words: all.filter((t) => !isSize(t) && !make.has(t)), sizes: all.filter(isSize), make };
}

/**
 * Score 0..1 of how well an item fits a line: how many of the item's words the line has, words in the
 * line's heading counting most; a size in both that disagrees cuts the score hard. The make is a bonus only.
 */
export function scoreItemForText(text: string, it: MatchItem, pre?: Prepared): number {
  const p = pre ?? prepareText(text);
  const { words, sizes, make } = itemTokens(it);
  if (!words.length) return 0;
  let hit = 0, weight = 0, strongInHead = false;
  for (const w of words) {
    const wt = w.length <= 2 ? 0.5 : 1;
    weight += wt;
    if (p.head.has(w)) { hit += wt; if (wt === 1) strongInHead = true; }
    else if (p.all.has(w)) hit += wt * 0.6;
  }
  let score = hit / weight;
  // the item's main words must show in the line's heading to be a strong match
  if (!strongInHead) score = Math.min(score, 0.55);
  // the line names a different thing first ("Painting of MS pipes", "4Way inlet with butterfly valve")
  if (p.lead && !words.includes(p.lead)) score *= 0.7;
  if (sizes.length && p.sizes.size) score *= sizes.some((s) => p.sizes.has(s)) ? 1.1 : 0.3;
  else if (sizes.length) score *= 0.85;
  else if (p.sizes.size) score *= 0.9;
  if (make.size && [...make].some((m) => p.all.has(m))) score *= 1.05;
  return Math.min(1, Math.round(score * 100) / 100);
}

type Prepared = { all: Set<string>; head: Set<string>; sizes: Set<string>; lead: string | null };

export function prepareText(text: string): Prepared {
  const list = tokens(text);
  const all = new Set(list);
  const headToks = tokens(lineHeading(text));
  // Master BOQ sub-rows read "Parent heading: what this row is, ..." (e.g. "Instrumentation Arrangement: 25 mm dia air release valve")
  const i = headingColon(text);
  const afterToks = i > 0 && i <= 80 ? tokens(text.slice(i + 1).split(/[.,;\n(]/)[0]) : [];
  let head = new Set([...headToks, ...afterToks]);
  const isWord = (t: string) => /^[a-z][a-z0-9]{2,}$/.test(t);
  let lead: string | null = afterToks.find(isWord) ?? headToks.find(isWord) ?? null;
  // "Supplying, installing, testing ..." has no useful heading: use the first words that say what it is
  if (head.size === 0) { head = new Set(list.slice(0, 12)); lead = null; }
  const sizes = new Set([...all].filter(isSize));
  return { all, head, sizes, lead };
}

/** Best matches for a line, highest first, at or above minScore. */
export function suggestItemsForText(text: string, list: readonly MatchItem[], n = 5, minScore = 0.35): ItemSuggestion[] {
  const pre = prepareText(text);
  const out: ItemSuggestion[] = [];
  for (const it of list) {
    const score = scoreItemForText(text, it, pre);
    if (score >= minScore) out.push({ item: it, score });
  }
  return out.sort((a, b) => b.score - a.score || a.item.code.localeCompare(b.item.code)).slice(0, n);
}

/** A suggestion strong enough to pre-select on the linking page. */
export const AUTO_PICK_SCORE = 0.8;

/** The suggestion to pre-select: strong enough and not tied with a different item (two makes of one thing). */
export function autoPick(s: ItemSuggestion[]): ItemSuggestion | null {
  const [a, b] = s;
  if (!a || a.score < AUTO_PICK_SCORE) return null;
  if (b && b.score >= a.score) return null;
  return a;
}

/** Item codes / part numbers this short are too likely to appear in a description by chance ("A1", "GI"). */
const MIN_CODE_IN_TEXT = 4;
/** A stock hint's best match must name the item in this many of the line's first words (sizes not counted). */
const EARLY_WORDS = 12;

/**
 * Stricter than autoPick, for a stock hint shown without a person choosing: the item's first name word is one of the
 * line's first three words and all its name words come early in the line. Keeps an accessory listed later in a long
 * description ("... complete with flanges, nuts, gaskets") or a part of the item ("Air vessel tank ... with air
 * release valve") from being taken for the line itself.
 */
function namesItemEarly(text: string, it: MatchItem): boolean {
  const plain = (t: string) => !isSize(t) && !/^\d+$/.test(t);
  const make = new Set(tokens(it.make));
  const line = tokens(text).filter(plain);
  const words = tokens(it.name).filter((t) => plain(t) && !make.has(t));
  if (!words.length || !line.slice(0, 3).includes(words[0])) return false;
  const early = new Set(line.slice(0, EARLY_WORDS));
  return words.every((w) => early.has(w));
}

/**
 * v10 (client meeting 31 Dec 2026, "see the stock while quoting"): the item a typed (not picked) line most likely
 * means, for the stock hint under it. In order: one item whose code / part number is written in the line as a word of
 * its own, an item whose name is the line's first line exactly (case and spacing ignored), or a clear best match
 * (autoPick: strong and not tied) that names the item early in the line (namesItemEarly). null when none is clear. Never links anything by itself; a person confirms.
 */
export function likelyItemForLine<T extends MatchItem>(text: string, list: readonly T[]): T | null {
  const t = text.trim();
  if (t.length < 3 || !list.length) return null;
  const words = new Set(t.toUpperCase().split(/[\s,;:()[\]/]+/).map((w) => w.replace(/^[.\-]+|[.\-]+$/g, "")).filter((w) => w.length >= MIN_CODE_IN_TEXT));
  if (words.size) {
    const byCode = list.filter((it) => it.code.length >= MIN_CODE_IN_TEXT && words.has(it.code.trim().toUpperCase()));
    if (byCode.length === 1) return byCode[0];
  }
  const flat = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const first = flat(t.split("\n")[0]);
  const byName = list.filter((it) => flat(it.name) === first);
  if (byName.length === 1) return byName[0];
  const pick = autoPick(suggestItemsForText(t, list, 2));
  return pick && namesItemEarly(t, pick.item) ? (list.find((it) => it.id === pick.item.id) ?? null) : null;
}

// ---------------------------------------------------------------- duplicate warning

function bigrams(s: string): string[] {
  const t = s.replace(/\s+/g, " ");
  const out: string[] = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}
/** Dice coefficient on character pairs (0..1); tolerant of typos such as Hydrent / Hydrant. */
export function dice(a: string, b: string): number {
  const A = bigrams(a), B = bigrams(b);
  if (!A.length || !B.length) return a === b ? 1 : 0;
  const m = new Map<string, number>();
  for (const x of A) m.set(x, (m.get(x) ?? 0) + 1);
  let inter = 0;
  for (const y of B) { const c = m.get(y) ?? 0; if (c > 0) { inter++; m.set(y, c - 1); } }
  return (2 * inter) / (A.length + B.length);
}

const sizeKey = (s: string | null | undefined) => (s ? tokens(s).join(" ") : "");
const nameKey = (s: string) => tokens(s).filter((t) => !isSize(t)).sort().join(" ");

export type SimilarItem = { item: MatchItem; reason: string };

/**
 * Items that look like the new one: same or nearly the same name (word order and typos ignored)
 * and no conflicting size or make. Up to 5, closest first. excludeId skips the item being edited.
 */
export function similarItems(cand: { name: string; size?: string | null; make?: string | null }, list: MatchItem[], excludeId?: number): SimilarItem[] {
  const nk = nameKey(cand.name);
  if (!nk) return [];
  const ck = sizeKey(cand.size) || [...prepareText(cand.name).sizes].join(" ");
  const cm = (cand.make ?? "").trim().toLowerCase();
  const out: { item: MatchItem; reason: string; d: number }[] = [];
  for (const it of list) {
    if (it.id === excludeId) continue;
    const ik = nameKey(it.name);
    if (!ik) continue;
    const d = ik === nk ? 1 : dice(ik, nk);
    if (d < 0.8) continue;
    const isz = sizeKey(it.size) || [...prepareText(it.name).sizes].join(" ");
    if (ck && isz && ck !== isz) continue;
    const im = (it.make ?? "").trim().toLowerCase();
    if (cm && im && cm !== im) continue;
    const reason = d === 1 ? (ck && ck === isz ? "Same name and size" : "Same name") : "Very similar name";
    out.push({ item: it, reason, d: d + (ck && ck === isz ? 0.05 : 0) });
  }
  return out.sort((a, b) => b.d - a.d).slice(0, 5).map(({ item, reason }) => ({ item, reason }));
}

/** A short item name for a Master BOQ line, used when creating an item from the line. */
export function itemNameFromLine(description: string): string {
  const h = lineHeading(description).replace(/\s+/g, " ");
  const name = h.length >= 3 ? h : description.replace(/\s+/g, " ").slice(0, 80);
  // Title case a shouting heading ("MAIN HYDRANT PUMP" -> "Main Hydrant Pump"), keep mixed case as typed
  const fixed = name === name.toUpperCase() ? name.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()) : name;
  return fixed.slice(0, 200);
}

/** Group name from a template section ("A - Pumps And Accessories" -> "Pumps And Accessories"). */
export function groupFromSection(section: string | null | undefined): string {
  const s = (section ?? "").replace(/^[A-Z]{1,3}\s*[-.:)]\s*/, "").trim();
  return (s || "General").slice(0, 120);
}
