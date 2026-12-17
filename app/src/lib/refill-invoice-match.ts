/**
 * Refill tracker from invoices: pure matching rules (no database), so unit tests can import them.
 * Maintainer: Sirah Digital.
 *
 * An invoice line is an extinguisher line when
 *   - refill: the item's system is extinguisher_refill, or a line without an item says refill and names an
 *     extinguisher type ("Refilling of ABC 6 Kg ...", "ABC 6 kg refilling"), or the item name does;
 *   - new: the item's system is extinguisher_new, or the item name says "extinguisher" (Tally items),
 *     and it is not an accessory (stand, bracket, sign, cabinet, hose, valve, ...).
 * Type and capacity come from the item group or name and its size ("Refilling ABC 6 Kg, Safex" is
 * extType "ABC 6 Kg", make Safex). A line whose type or capacity cannot be told is left alone.
 * Customer units match on the same type and capacity (units and spelling ignored: "6 KG" = "6 Kg",
 * "9 L" = "9 Ltr"), whatever the make.
 */
import { composeExtType, splitExtType } from "./amc-extinguishers";

const CAP_RE = /(\d+(?:\.\d+)?)\s*(kgs?|kilo(?:gram)?s?|ltrs?|lit(?:re|er)s?|lt|l)(?![a-z])\.?/i;

/** "6 Kg", "6KG", "6 kgs" -> "6 kg"; "9 Ltr", "9 L" -> "9 l"; null when there is no capacity. */
export function capacityKey(s: string | null | undefined): string | null {
  const m = CAP_RE.exec(s ?? "");
  if (!m) return null;
  return `${Number(m[1])} ${m[2].toLowerCase().startsWith("k") ? "kg" : "l"}`;
}

/** The capacity as written (for the register): the item size when it reads as one, else the text found. */
function capacityLabel(...sources: (string | null | undefined)[]): string | null {
  for (const s of sources) {
    const m = CAP_RE.exec(s ?? "");
    if (m) return m[0].replace(/\s+/g, " ").trim();
  }
  return null;
}

/** Known extinguisher types, checked in order (clean agent and water before CO2, ABC before DCP). */
const KINDS: [label: string, re: RegExp][] = [
  ["Clean Agent", /clean\s*agent|\bhfc\b|fe[\s-]?36|novec|halotron/i],
  ["Water", /\bwater\b/i],
  ["Foam", /\bfoam\b|\bafff\b/i],
  ["K Type", /\bk[\s-]*type\b|wet\s*chemical/i],
  ["CO2", /\bco\s*2\b|carbon\s*dioxide/i],
  ["ABC", /\babc\b|\bmap\s*\d*\b/i],
  ["DCP", /\bdcp\b|dry\s*(chemical|powder)|\bbc\b/i],
  ["Modular", /modular|ceiling\s*mount/i],
];

const STRIP_WORDS = /\b(fire|extinguishers?|refill(?:ing|ed)?|charges?|of|type|new|supply|portable|stored\s*pressure|cartridge\s*type|isi|marked)\b/gi;

/** Canonical type label for free text, or the cleaned text itself when it is not a known type. */
export function kindLabel(text: string | null | undefined): string {
  const t = (text ?? "").trim();
  for (const [label, re] of KINDS) if (re.test(t)) return label;
  return t.replace(CAP_RE, " ").replace(STRIP_WORDS, " ").replace(/[(),.\-/]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Matching key of a type label: lower case, letters and digits only. */
export const kindKey = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Type and capacity keys of a unit in the register (extType "ABC 6 KG", or type and capacity apart). */
export function assetKeys(extType: string, capacity: string | null | undefined): { kind: string; cap: string | null } {
  const s = splitExtType(extType, capacity);
  return { kind: kindKey(kindLabel(s.type || extType)), cap: capacityKey(s.capacity || extType) };
}

export type ExtLineInput = {
  itemId?: number | null;
  system?: string | null;
  name?: string | null;
  groupName?: string | null;
  size?: string | null;
  make?: string | null;
  description?: string | null;
};

export type ExtLine = {
  mode: "refill" | "new";
  /** label for the register, e.g. "ABC 6 Kg" */
  extType: string;
  kind: string;
  capacity: string;
  make: string | null;
  kindKey: string;
  capKey: string;
};

const ACCESSORY = /\b(stand|bracket|sign(age|s)?|cabinet|box|hose|nozzle|valve|gauge|cover|seal|label|tag|holder|hook|spare|pin|horn|discharge\s*tube|siphon)\b/i;
const NOT_A_REFILL = /\b(hpt|hydraulic|pressure\s*test|inspection|service\s*visit)\b/i;
const EXT_WORDS = /extinguisher|\babc\b|\bco\s*2\b|\bdcp\b|\bfoam\b|clean\s*agent|\bk[\s-]*type\b/i;

/** Make written after a comma in a description: "Refilling of ABC 6 Kg fire extinguisher, Safex (Block A)" -> "Safex". */
function makeFromText(s: string): string | null {
  const m = /,\s*([^,()]+?)\s*(?:\(|$)/.exec(s);
  const v = m?.[1]?.trim();
  return v && !CAP_RE.test(v) && v.length <= 60 ? v : null;
}

/** Whether an invoice line refills or supplies extinguishers, and which type and capacity; null when it does neither. */
export function extinguisherLine(l: ExtLineInput): ExtLine | null {
  const name = (l.name ?? "").trim();
  const group = (l.groupName ?? "").trim();
  const desc = (l.description ?? "").trim();
  let mode: ExtLine["mode"] | null = null;
  if (l.itemId != null && l.system) {
    if (l.system === "extinguisher_refill") mode = "refill";
    else if (l.system === "extinguisher_new") mode = "new";
    else if (/refill/i.test(name) && EXT_WORDS.test(name)) mode = "refill";
    else if (/extinguisher/i.test(name)) mode = "new";
  } else if (l.itemId == null && /\brefill/i.test(desc) && EXT_WORDS.test(desc)) {
    mode = "refill";
  }
  if (!mode) return null;
  const text = l.itemId != null ? name : desc;
  if (NOT_A_REFILL.test(text)) return null;
  if (mode === "new" && ACCESSORY.test(name)) return null;

  const capacity = capacityLabel(l.size, l.itemId != null ? name : desc, group);
  const capKey = capacityKey(capacity);
  if (!capacity || !capKey) return null;
  // type: a known type in the group, the name or the description; else the group without the generic words
  let kind = "";
  for (const src of [group, name, desc]) {
    if (!src) continue;
    const k = kindLabel(src);
    if (KINDS.some(([label]) => label === k)) { kind = k; break; }
  }
  if (!kind) kind = kindLabel(group) || kindLabel(text.split(",")[0]);
  if (!kind) return null;
  const make = (l.make ?? "").trim() || (l.itemId == null ? makeFromText(desc) : null);
  return { mode, extType: composeExtType(kind, capacity), kind, capacity, make: make || null, kindKey: kindKey(kind), capKey };
}

/** Whole units on a line (a line of 2.5 is not a count of extinguishers): 0 when not a whole number. */
export function wholeUnits(qty: number): number {
  const n = Math.round(Number(qty));
  return n >= 1 && Math.abs(n - Number(qty)) < 1e-6 ? Math.min(n, 1000) : 0;
}

export type RankableAsset = { id: number; make: string | null; location: string | null; nextDueDate: string };

/**
 * Order in which the customer's matching units are refilled: units whose location the line names first
 * (a refill quotation from the tracker lists them), then the same make, then units with no make, then
 * the rest; within each, the oldest next due date first.
 */
export function rankAssets<T extends RankableAsset>(assets: T[], line: { make: string | null; description?: string | null }): T[] {
  const desc = (line.description ?? "").toLowerCase();
  const make = (line.make ?? "").trim().toLowerCase();
  const tier = (a: T) => {
    const named = a.location && a.location.trim().length >= 2 && desc.includes(a.location.trim().toLowerCase()) ? 0 : 1;
    const am = (a.make ?? "").trim().toLowerCase();
    const mk = !make || am === make ? 0 : !am ? 1 : 2;
    return named * 10 + mk;
  };
  return [...assets].sort((a, b) => tier(a) - tier(b) || a.nextDueDate.localeCompare(b.nextDueDate) || a.id - b.id);
}

/** What a refill_services row written by an invoice remembers, so cancelling the invoice can put things back. */
export type InvoiceServiceMeta = {
  src: "invoice";
  number: string;
  /** units counted on this row */
  qty: number;
  /** the unit was added to the register by this invoice */
  created: boolean;
  /** the unit was split off a larger line of the register (that line's id) */
  splitFrom: number | null;
  /** the unit's dates before the invoice changed them (null for a unit the invoice added) */
  prev: { lastRefillDate: string | null; nextDueDate: string; installDate: string | null } | null;
};

export function parseServiceMeta(notes: string | null | undefined): InvoiceServiceMeta | null {
  if (!notes || !notes.startsWith("{")) return null;
  try {
    const o = JSON.parse(notes) as Partial<InvoiceServiceMeta>;
    return o && o.src === "invoice" && typeof o.number === "string" ? (o as InvoiceServiceMeta) : null;
  } catch {
    return null;
  }
}

/** Plain text for a service row in the unit's history (invoice rows keep their details as JSON). */
export function serviceNoteText(notes: string | null | undefined): string | null {
  const m = parseServiceMeta(notes);
  if (!m) return notes ?? null;
  const units = `${m.qty} unit${m.qty === 1 ? "" : "s"}`;
  if (m.created && m.splitFrom) return `From invoice ${m.number}. ${units} split off unit #${m.splitFrom} for this refill.`;
  if (m.created) return `From invoice ${m.number}. ${units} added to the register by this invoice.`;
  return `From invoice ${m.number}. ${units} refilled.`;
}

/** An item master row that refills or supplies extinguishers (the invoice forms show a next refill date for it). */
export const isExtinguisherItem = (i: { id: number; system: string; name: string; groupName: string; size: string | null; make: string | null }) =>
  !!extinguisherLine({ itemId: i.id, system: i.system, name: i.name, groupName: i.groupName, size: i.size, make: i.make });
