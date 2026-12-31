/**
 * Similar customer names, so a short or misspelt name typed on a quotation or invoice ("marigold medaow", "thenmozhi")
 * does not become a second customer next to the real one ("Marigold Meadows Club", "Thenmozhi Papers Ltd.,").
 * Pure module (no database), safe in the browser. Maintainer: Sirah Digital.
 *
 * How names are compared:
 * - normalisePartyName: lower case, punctuation removed, "M/s", "Pvt", "Private", "Ltd", "Limited", "LLP", "Co",
 *   "Company" and "(P)" dropped, spaces collapsed;
 * - two words match when they are the same, differ only by a plural "s", one starts with the other (5+ letters), have
 *   the same letters in another order (4+ letters, same first letter), or are one typo apart (two for 7+ letters);
 * - two names are similar when every word of the shorter name matches a word of the longer one, or when the names
 *   written without spaces are at least 85% the same (edit distance).
 */

/** Short hint shown beside the name wherever a customer is added. */
export const PARTY_NAME_HINT = "Type the full company name as in Tally / on their GST certificate";

const DROP = new Set(["m", "s", "ms", "p", "pvt", "private", "ltd", "limited", "llp", "co", "company"]);

/**
 * A name as it should be saved: spaces collapsed, no leading or trailing spaces or commas.
 * @example cleanPartyName("  Thenmozhi Papers Ltd., ") // "Thenmozhi Papers Ltd."
 */
export const cleanPartyName = (raw: string | null | undefined) =>
  String(raw ?? "").replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");

/** The words of a name that tell companies apart (see the module comment). */
export function partyNameTokens(raw: string | null | undefined): string[] {
  const s = String(raw ?? "").toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bm\s*\/\s*s\b/g, " ") // M/s, M / s
    .replace(/[^\p{L}\p{N}]+/gu, " ");
  const out: string[] = [];
  for (const w of s.split(" ")) if (w && !DROP.has(w) && !out.includes(w)) out.push(w);
  return out;
}

/**
 * Lower case, no punctuation, no company suffixes, single spaces.
 * @example normalisePartyName("M/s. Thenmozhi Papers Pvt. Ltd.,") // "thenmozhi papers"
 */
export const normalisePartyName = (raw: string | null | undefined) => partyNameTokens(raw).join(" ");

/** Levenshtein distance; stops early (returns max + 1) once the distance must exceed `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

const singular = (w: string) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);
const sortedLetters = (w: string) => [...w].sort().join("");

/** Two words that are the same, or the same with a typo (see the module comment). */
export function wordsMatch(x: string, y: string): boolean {
  if (x === y) return true;
  const a = singular(x), b = singular(y);
  if (a === b) return true;
  const short = Math.min(a.length, b.length);
  if (short >= 5 && (a.startsWith(b) || b.startsWith(a))) return true;
  if (short < 4) return false;
  if (a.length === b.length && a[0] === b[0] && sortedLetters(a) === sortedLetters(b)) return true; // "medaow" / "meadow"
  return editDistance(a, b, 2) <= (short >= 7 ? 2 : 1);
}

/**
 * How alike two names are, 0 to 1. 1 is the same name after normalising; 0.8 and above means every word of the
 * shorter name is in the longer one; otherwise the share of the name (without spaces) that is the same.
 */
export function nameSimilarity(x: string | null | undefined, y: string | null | undefined): number {
  const ta = partyNameTokens(x), tb = partyNameTokens(y);
  if (!ta.length || !tb.length) return 0;
  const na = ta.join(" "), nb = tb.join(" ");
  if (na === nb) return 1;
  const [s, l] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const matched = s.filter((w) => l.some((u) => wordsMatch(w, u))).length;
  let score = 0;
  if (matched === s.length && s.join("").length >= 4) score = 0.8 + 0.19 * (s.length / l.length);
  else score = Math.min(0.79, matched / (ta.length + tb.length - matched));
  const ca = ta.join(""), cb = tb.join("");
  const long = Math.max(ca.length, cb.length);
  if (Math.min(ca.length, cb.length) >= 6) {
    const budget = Math.floor(long * 0.15);
    const d = editDistance(ca, cb, budget);
    if (d <= budget) score = Math.max(score, 1 - d / long);
  }
  return Math.round(score * 1000) / 1000;
}

/** True when two names are probably the same company (score 0.8 or more). */
export const isSimilarName = (x: string | null | undefined, y: string | null | undefined) => nameSimilarity(x, y) >= 0.8;

/**
 * The parties in `list` whose name is similar to `name`, most alike first (at most `limit`).
 * @example similarParties("marigold medaow", [{ id: 1, name: "Marigold Meadows Club" }]) // [{ id: 1, name: "Marigold Meadows Club", score: 0.927 }]
 */
export function similarParties<T extends { name: string }>(name: string, list: readonly T[], limit = 5): (T & { score: number })[] {
  if (!partyNameTokens(name).length) return [];
  return list
    .map((p) => ({ ...p, score: nameSimilarity(name, p.name) }))
    .filter((p) => p.score >= 0.8)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}
