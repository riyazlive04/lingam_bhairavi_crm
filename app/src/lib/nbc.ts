/**
 * NBC 2016 fire-system recommendation (site survey + rule table). Maintainer: Sirah Digital.
 *
 * Pure functions only (no server-only, no database): pages, actions, seeds and tests all use this file.
 *
 * The recommendation never invents a code requirement. It applies rows of the rule table (nbc_rules,
 * NBC 2016 Part 4 Table 7) exactly as printed, and everything it cannot decide becomes a check for the owner.
 *
 * Band rules (also shown on the rules page):
 *   - height: minHeightM < h (or <= when minInclusive) and h < maxHeightM (or <= when maxInclusive); null = open
 *   - rooms and built-up area: "more than" min (exclusive) and "up to" max (inclusive); null = open
 */

// ---------------------------------------------------------------- occupancy groups (NBC 2016 Part 4, clause 3)
export type NbcGroup = { code: string; name: string; plain: string; examples: string; subdivisions: { code: string; name: string }[] };

/** Occupancy groups A to J with plain descriptions for the sales team. Sub-division names follow NBC 2016 Part 4. */
export const NBC_GROUPS: NbcGroup[] = [
  {
    code: "A", name: "Residential", plain: "People sleep here", examples: "Lodges, hostels, apartments, houses, hotels",
    subdivisions: [
      { code: "A-1", name: "Lodging and rooming houses" },
      { code: "A-2", name: "One or two family private dwellings" },
      { code: "A-3", name: "Dormitories" },
      { code: "A-4", name: "Apartment houses (flats)" },
      { code: "A-5", name: "Hotels" },
      { code: "A-6", name: "Hotels (starred)" },
    ],
  },
  {
    code: "B", name: "Educational", plain: "Teaching and training", examples: "Schools, colleges, training institutes",
    subdivisions: [
      { code: "B-1", name: "Schools up to senior secondary level" },
      { code: "B-2", name: "All others, including training institutions" },
    ],
  },
  {
    code: "C", name: "Institutional", plain: "Care of people who cannot easily leave on their own", examples: "Hospitals, nursing homes, old age homes, jails",
    subdivisions: [
      { code: "C-1", name: "Hospitals and sanatoria" },
      { code: "C-2", name: "Custodial institutions" },
      { code: "C-3", name: "Penal and mental institutions" },
    ],
  },
  {
    code: "D", name: "Assembly", plain: "Many people gather", examples: "Wedding halls, cinemas, auditoriums, restaurants, places of worship",
    subdivisions: [
      { code: "D-1", name: "Fixed seats, more than 1000 people (theatre, auditorium)" },
      { code: "D-2", name: "Fixed seats, up to 1000 people" },
      { code: "D-3", name: "No fixed seats, more than 300 people (wedding hall, banquet)" },
      { code: "D-4", name: "No fixed seats, up to 300 people" },
      { code: "D-5", name: "Other assembly (exhibition, fair grounds)" },
      { code: "D-6", name: "Mixed with mercantile (malls with cinemas)" },
      { code: "D-7", name: "Underground and elevated railways" },
    ],
  },
  {
    code: "E", name: "Business", plain: "Offices and services", examples: "Offices, banks, IT parks, laboratories",
    subdivisions: [
      { code: "E-1", name: "Offices, banks, professional establishments" },
      { code: "E-2", name: "Laboratories, outpatient clinics, research" },
      { code: "E-3", name: "Computer installations" },
      { code: "E-4", name: "Telephone exchanges" },
      { code: "E-5", name: "Broadcasting stations, TV stations, air traffic control" },
    ],
  },
  {
    code: "F", name: "Mercantile", plain: "Selling goods", examples: "Shops, showrooms, supermarkets, markets",
    subdivisions: [
      { code: "F-1", name: "Shops, stores, markets up to 500 m²" },
      { code: "F-2", name: "Shops, stores, markets more than 500 m²" },
      { code: "F-3", name: "Underground shopping centres" },
    ],
  },
  {
    code: "G", name: "Industrial", plain: "Making or processing goods", examples: "Factories, textile mills, workshops, plants",
    subdivisions: [
      { code: "G-1", name: "Low hazard industries" },
      { code: "G-2", name: "Moderate hazard industries" },
      { code: "G-3", name: "High hazard industries" },
    ],
  },
  {
    code: "H", name: "Storage", plain: "Keeping goods", examples: "Warehouses, godowns, cold storage, parking",
    subdivisions: [{ code: "H", name: "Storage buildings" }],
  },
  {
    code: "J", name: "Hazardous", plain: "Very flammable, explosive or toxic material", examples: "Fuel, gas and chemical storage, explosives",
    subdivisions: [{ code: "J", name: "Hazardous buildings" }],
  },
];

export function groupByCode(code: string | null | undefined): NbcGroup | undefined {
  return NBC_GROUPS.find((g) => g.code === code);
}
export function groupLabel(code: string | null | undefined): string {
  const g = groupByCode(code);
  return g ? `Group ${g.code} (${g.name})` : code ? `Group ${code}` : "Not chosen";
}
export function subdivisionLabel(code: string | null | undefined): string {
  if (!code) return "Not chosen";
  for (const g of NBC_GROUPS) {
    const s = g.subdivisions.find((x) => x.code === code);
    if (s) return `${s.code} ${s.name}`;
  }
  return code;
}

// ---------------------------------------------------------------- Table 7 columns
/** Columns (3) to (10): types of installation. */
export const NBC_SYSTEMS = [
  { key: "extinguisher", label: "Fire extinguishers", column: 3 },
  { key: "hoseReel", label: "First-aid hose reel", column: 4 },
  { key: "wetRiser", label: "Wet riser", column: 5 },
  { key: "downComer", label: "Down comer", column: 6 },
  { key: "yardHydrant", label: "Yard hydrant", column: 7 },
  { key: "sprinkler", label: "Automatic sprinkler system", column: 8 },
  { key: "manualAlarm", label: "Manually operated electric fire alarm", column: 9 },
  { key: "autoDetection", label: "Automatic detection and alarm", column: 10 },
] as const;
export type NbcSystemKey = (typeof NBC_SYSTEMS)[number]["key"];
export const NBC_SYSTEM_KEYS = NBC_SYSTEMS.map((s) => s.key) as NbcSystemKey[];

/** Columns (11) to (14): water supply and pump capacity. */
export const NBC_FIGURES = [
  { key: "ugTankL", label: "Underground static water tank", unit: "litre", column: 11, hint: "Combined for wet riser, yard hydrant and sprinklers per set of pumps" },
  { key: "terraceTankL", label: "Terrace tank over each tower", unit: "litre", column: 12, hint: "Over the respective tower terrace" },
  { key: "pumpUgLpm", label: "Fire pump near the underground tank", unit: "litre/min", column: 13, hint: "Minimum pressure 3.5 kg/cm² at the remotest location" },
  { key: "pumpTerraceLpm", label: "Pump at terrace tank level", unit: "litre/min", column: 14, hint: "Minimum pressure 3.5 kg/cm²" },
] as const;
export type NbcFigureKey = (typeof NBC_FIGURES)[number]["key"];
export const NBC_FIGURE_KEYS = NBC_FIGURES.map((f) => f.key) as NbcFigureKey[];

/** Notes printed in the column headings of Table 7 (apply to the whole column, shown for reference). */
export const NBC_COLUMN_NOTES: Partial<Record<NbcSystemKey, string>> = { manualAlarm: "1", autoDetection: "2" };

/** Mapping keys for "system → BOQ template" (settings key nbc.systemTemplates): every system plus the fire pumps. */
export const TEMPLATE_KEYS = [...NBC_SYSTEM_KEYS, "pumps"] as const;
export type TemplateKey = NbcSystemKey | "pumps";
export const TEMPLATE_KEY_LABEL: Record<TemplateKey, string> = {
  ...(Object.fromEntries(NBC_SYSTEMS.map((s) => [s.key, s.label])) as Record<NbcSystemKey, string>),
  pumps: "Fire pumps",
};

// ---------------------------------------------------------------- requirements JSON (nbc_rules.requirements)
export type Cell = "R" | "NR";
/**
 * One row of Table 7. `notes` maps a system / figure key (or "occupancy" for a note on the occupancy heading)
 * to the note numbers printed in that cell, e.g. { sprinkler: "4", pumpUgLpm: "12, 13" }.
 * `printed` keeps the figure text exactly as printed, e.g. { terraceTankL: "5 000 (5 000)" }.
 * `conds` holds a condition printed in words instead of a note number (state rules, e.g. TNFRS:
 * { sprinkler: "Only for basement area, if the area is more than 200 sq.mts." }); a required cell with one is "check".
 * A figure that is null with a note or condition is "see …"; null without either is NR.
 */
export type Requirements = Record<NbcSystemKey, Cell> & Record<NbcFigureKey, number | null> & {
  notes: Record<string, string>;
  printed?: Record<string, string>;
  conds?: Record<string, string>;
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Safe reader for the jsonb column: unknown cells become NR, unknown figures null. */
export function parseRequirements(raw: unknown): Requirements {
  const o = isObj(raw) ? raw : {};
  const strMap = (v: unknown) => {
    const m: Record<string, string> = {};
    if (!isObj(v)) return m;
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === "string" && x.trim()) m[k] = x.trim();
      else if (typeof x === "number") m[k] = String(x);
    }
    return m;
  };
  const r = { notes: strMap(o.notes), printed: strMap(o.printed) } as Requirements;
  const conds = strMap(o.conds);
  if (Object.keys(conds).length) r.conds = conds; // only when present, so NBC rows read back exactly as stored
  for (const k of NBC_SYSTEM_KEYS) r[k] = o[k] === "R" ? "R" : "NR";
  for (const k of NBC_FIGURE_KEYS) {
    const v = o[k];
    r[k] = typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  }
  return r;
}

/** "4, 9" / "Note 12 & Note 13" → ["4", "9"] / ["12", "13"] */
export function noteNumbers(s: string | null | undefined): string[] {
  return s ? [...new Set(s.match(/\d+/g) ?? [])] : [];
}
/** ["4", "9"] → "Note 4 and Note 9" */
export function notesText(nums: readonly string[]): string {
  const parts = nums.map((n) => `Note ${n}`);
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

// ---------------------------------------------------------------- rules and survey facts
export type NbcRuleLike = {
  id: number;
  edition?: string | null;
  groupCode: string;
  subdivision: string;
  occupancy: string;
  condition: string;
  minHeightM: number | null;
  minInclusive: boolean;
  maxHeightM: number | null;
  maxInclusive: boolean;
  minRooms: number | null;
  maxRooms: number | null;
  minAreaSqm: number | null;
  maxAreaSqm: number | null;
  requirements: unknown;
  sourceRef: string | null;
  sortOrder: number;
  active: boolean;
  /** null = national NBC row; a state name (e.g. "Tamil Nadu") = that state's own fire rules (TN Fire Act / GOs) */
  state?: string | null;
};

// ---------------------------------------------------------------- states (state fire rules sit on top of NBC)
/** LBE is in Hosur, so a survey with no state is read as Tamil Nadu. */
export const HOME_STATE = "Tamil Nadu";
export const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir",
  "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal",
] as const;

export type Setbacks = { front?: number; rear?: number; left?: number; right?: number };

export type SurveyFacts = {
  groupCode: string | null;
  subdivision: string | null;
  heightM: number | null;
  floorsAbove?: number | null;
  basements?: number | null;
  plotAreaSqm?: number | null;
  builtUpAreaSqm?: number | null;
  rooms?: number | null;
  setbacks?: Setbacks | null;
  supply?: string | null;
  /** state of the site; its own fire rules (if loaded) are shown next to NBC */
  state?: string | null;
};

/** "A-3/A-4" → ["A-3", "A-4"] */
export function ruleSubdivisions(sub: string): string[] {
  return sub.split(/[/,]/).map((s) => s.trim()).filter(Boolean);
}

const num = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function inHeightBand(h: number, r: Pick<NbcRuleLike, "minHeightM" | "minInclusive" | "maxHeightM" | "maxInclusive">): boolean {
  if (r.minHeightM != null && (r.minInclusive ? h < r.minHeightM : h <= r.minHeightM)) return false;
  if (r.maxHeightM != null && (r.maxInclusive ? h > r.maxHeightM : h >= r.maxHeightM)) return false;
  return true;
}
/** "More than" min (exclusive), "up to" max (inclusive). */
export function inCountBand(v: number, min: number | null, max: number | null): boolean {
  if (min != null && v <= min) return false;
  if (max != null && v > max) return false;
  return true;
}
const usesHeight = (r: NbcRuleLike) => r.minHeightM != null || r.maxHeightM != null;
const usesRooms = (r: NbcRuleLike) => r.minRooms != null || r.maxRooms != null;
const usesArea = (r: NbcRuleLike) => r.minAreaSqm != null || r.maxAreaSqm != null;

/** Plain words for a rule's bands, e.g. "Height 15 m and above, up to 35 m · Rooms more than 15, up to 30". */
export function bandText(r: Pick<NbcRuleLike, "minHeightM" | "minInclusive" | "maxHeightM" | "maxInclusive" | "minRooms" | "maxRooms" | "minAreaSqm" | "maxAreaSqm">): string {
  const parts: string[] = [];
  const h: string[] = [];
  if (r.minHeightM != null) h.push(r.minInclusive ? `${r.minHeightM} m and above` : `above ${r.minHeightM} m`);
  if (r.maxHeightM != null) h.push(r.maxInclusive ? `up to ${r.maxHeightM} m` : `less than ${r.maxHeightM} m`);
  if (h.length) parts.push(`Height ${h.join(", ")}`);
  const c = (label: string, min: number | null, max: number | null, unit: string) => {
    const x: string[] = [];
    if (min != null) x.push(`more than ${min}${unit}`);
    if (max != null) x.push(`up to ${max}${unit}`);
    if (x.length) parts.push(`${label} ${x.join(", ")}`);
  };
  c("Rooms", r.minRooms, r.maxRooms, "");
  c("Built-up area", r.minAreaSqm, r.maxAreaSqm, " m²");
  return parts.length ? parts.join(" · ") : "Any height and size";
}

export type MatchResult = {
  /** active rules for the survey's group */
  groupRules: NbcRuleLike[];
  /** active rules for the group and sub-division */
  candidates: NbcRuleLike[];
  /** rules whose bands all hold */
  matched: NbcRuleLike[];
  /** facts a candidate rule needs that were not entered */
  missing: ("height" | "rooms" | "area")[];
};

/** The rule(s) of the table that apply to these survey facts. */
export function matchRules(f: SurveyFacts, rules: readonly NbcRuleLike[]): MatchResult {
  const active = rules.filter((r) => r.active).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const groupRules = f.groupCode ? active.filter((r) => r.groupCode === f.groupCode) : [];
  const candidates = f.subdivision ? groupRules.filter((r) => ruleSubdivisions(r.subdivision).includes(f.subdivision!)) : [];
  const h = num(f.heightM), rooms = num(f.rooms), area = num(f.builtUpAreaSqm);
  const missing = new Set<"height" | "rooms" | "area">();
  const matched = candidates.filter((r) => {
    let ok = true;
    if (usesHeight(r)) { if (h == null) { missing.add("height"); ok = false; } else if (!inHeightBand(h, r)) ok = false; }
    if (usesRooms(r)) { if (rooms == null) { missing.add("rooms"); ok = false; } else if (!inCountBand(rooms, r.minRooms, r.maxRooms)) ok = false; }
    if (usesArea(r)) { if (area == null) { missing.add("area"); ok = false; } else if (!inCountBand(area, r.minAreaSqm, r.maxAreaSqm)) ok = false; }
    return ok;
  });
  return { groupRules, candidates, matched, missing: [...missing] };
}

// ---------------------------------------------------------------- recommendation
export type SystemStatus = "required" | "required_note" | "not_required" | "not_decided";
export type FigureStatus = "value" | "see_note" | "not_required" | "not_decided";

/** `cond`: a condition printed in words (state rules); optional because recommendations saved before it have none. */
export type RecSystem = { key: NbcSystemKey; label: string; status: SystemStatus; notes: string[]; cond?: string | null; columnNote: string | null };
export type RecFigure = { key: NbcFigureKey; label: string; unit: string; status: FigureStatus; value: number | null; printed: string | null; notes: string[]; cond?: string | null };
export type OwnerCheck = { level: "review" | "info"; text: string };
export type Confidence = "clear" | "review";

export type Recommendation = {
  edition: string;
  ruleIds: number[];
  rule: { id: number; subdivision: string; occupancy: string; condition: string; sourceRef: string | null; bands: string } | null;
  occupancyNotes: string[];
  systems: RecSystem[];
  figures: RecFigure[];
  checks: OwnerCheck[];
  confidence: Confidence;
  /** the state's own rules, shown next to NBC; the owner picks where the two differ */
  state?: StateLayer;
};

export type StateLayer = {
  name: string;
  /** source label, from the rows' edition, e.g. "TN Fire Act" */
  label: string;
  rec: Recommendation;
  /** systems where NBC and the state rules both decide, but differently */
  differs: NbcSystemKey[];
};

export type RecommendOptions = {
  /** the owner's own setback check level in metres (settings nbc.setbackCheckM); not an NBC figure */
  setbackCheckM?: number | null;
  /** how close to a band edge (metres) counts as "close"; default 0.5 */
  edgeMarginM?: number;
  /** internal: names the rule source in messages and skips the site-fact checks (already given by the NBC layer) */
  layerLabel?: string;
};

const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

/** "NBC Note 4", "TNFRS: Only for basement area…", or both. */
export function checkText(notes: readonly string[], source = "NBC", cond?: string | null): string {
  return `${source}${notes.length ? ` ${notesText(notes)}` : ""}${cond ? `: ${cond}` : ""}`;
}
export function systemStatusLabel(s: SystemStatus, notes: readonly string[] = [], source = "NBC", cond?: string | null): string {
  if (s === "required") return "Required";
  if (s === "required_note") return `Required (check ${checkText(notes, source, cond)})`;
  if (s === "not_required") return "Not required";
  return "Not decided";
}
export function figureText(f: Pick<RecFigure, "status" | "value" | "unit" | "printed" | "notes" | "cond">, source = "NBC"): string {
  if (f.status === "value" && f.value != null) {
    const base = `${f.value.toLocaleString("en-IN")} ${f.unit}`;
    return f.notes.length || f.cond ? `${base} (check ${checkText(f.notes, source, f.cond)})` : base;
  }
  if (f.status === "see_note") return `See ${checkText(f.notes, source, f.cond)}`;
  if (f.status === "not_required") return "Not required";
  return "Not decided";
}

/**
 * Applies the rule table to the survey. With no single matching rule the systems are "Not decided" and the
 * checks say why. Checks are only generated from facts entered at the site and from the rule table.
 *
 * National NBC rows (state null) always apply. When the survey's state has its own rows for the group, they are
 * applied separately and attached as `state`; the two are never merged: where they differ, the owner picks.
 */
export function recommend(f: SurveyFacts, rules: readonly NbcRuleLike[], opts: RecommendOptions = {}): Recommendation {
  const base = recommendLayer(f, rules.filter((r) => !r.state), opts);
  const own = f.state && f.groupCode ? rules.filter((r) => r.active && r.state === f.state) : [];
  // Tamil Nadu has its own Fire Act (other states use NBC only): say so when its rows are not loaded yet (AC4).
  if (!own.length) {
    return f.state === HOME_STATE && f.groupCode
      ? { ...base, checks: [...base.checks, { level: "info", text: "No TN Fire Act rules loaded yet. NBC only: check the TN Fire Act by hand." }] }
      : base;
  }
  const label = own[0].edition?.trim() || f.state!;
  if (!own.some((r) => r.groupCode === f.groupCode)) {
    return { ...base, checks: [...base.checks, { level: "info", text: `No ${label} rules loaded for ${groupLabel(f.groupCode)}. NBC only.` }] };
  }
  const rec = recommendLayer(f, own, { ...opts, layerLabel: label });
  const a = defaultDecision(base), b = defaultDecision(rec);
  const differs = NBC_SYSTEM_KEYS.filter((k) => a[k] && b[k] && a[k] !== b[k]);
  const checks = [...base.checks];
  for (const c of rec.checks) if (!checks.some((x) => x.text === c.text)) checks.push(c);
  if (differs.length) {
    checks.push({ level: "review", text: `NBC and ${label} differ on ${differs.map((k) => TEMPLATE_KEY_LABEL[k].toLowerCase()).join(", ")}. Owner to pick.` });
  }
  const confidence: Confidence = base.confidence === "clear" && rec.confidence === "clear" && !differs.length ? "clear" : "review";
  return { ...base, checks, confidence, state: { name: f.state!, label, rec, differs } };
}

function recommendLayer(f: SurveyFacts, rules: readonly NbcRuleLike[], opts: RecommendOptions): Recommendation {
  const m = matchRules(f, rules);
  const checks: OwnerCheck[] = [];
  const review = (text: string) => checks.push({ level: "review", text });
  const info = (text: string) => checks.push({ level: "info", text });
  const h = num(f.heightM);
  const L = opts.layerLabel ?? "NBC";

  // ---- why there is no rule
  if (!f.groupCode) review(`Occupancy group not chosen. Pick the group so the ${L} table can be applied.`);
  else if (!m.groupRules.length) review(`No ${L} rule loaded for ${groupLabel(f.groupCode)} yet. Owner to decide the systems.`);
  else if (!f.subdivision) review(`Sub-division not chosen for ${groupLabel(f.groupCode)}. Pick it so the right row of the table applies.`);
  else if (!m.candidates.length) review(`No ${L} rule loaded for ${subdivisionLabel(f.subdivision)} yet. Owner to decide the systems.`);
  else if (m.missing.length && !m.matched.length) {
    const what = m.missing.map((x) => (x === "height" ? "building height" : x === "rooms" ? "number of rooms" : "built-up area")).join(" and ");
    review(`Enter the ${what}. The ${L} table for ${f.subdivision} depends on it.`);
  } else if (!m.matched.length) {
    const facts = [h != null ? `${fmtNum(h)} m height` : "", num(f.rooms) != null ? `${f.rooms} rooms` : ""].filter(Boolean).join(", ");
    review(`No row in the ${L} table for ${f.subdivision}${facts ? ` at ${facts}` : ""}. Owner to decide the systems.`);
  } else if (m.matched.length > 1) {
    review(`More than one ${L} row matches (${m.matched.map((r) => r.condition).join("; ")}). Owner to confirm which applies. The first row is shown.`);
  }

  const rule = m.matched[0] ?? null;
  const req = rule ? parseRequirements(rule.requirements) : null;
  const notesOf = (k: string) => (req ? noteNumbers(req.notes[k]) : []);
  const condOf = (k: string) => req?.conds?.[k] ?? null;

  const systems: RecSystem[] = NBC_SYSTEMS.map((s) => {
    const notes = notesOf(s.key), cond = condOf(s.key);
    const status: SystemStatus = !req ? "not_decided" : req[s.key] === "R" ? (notes.length || cond ? "required_note" : "required") : "not_required";
    // Table 7's column notes are NBC's; a state layer has none
    return { key: s.key, label: s.label, status, notes, cond, columnNote: opts.layerLabel ? null : NBC_COLUMN_NOTES[s.key] ?? null };
  });
  const figures: RecFigure[] = NBC_FIGURES.map((x) => {
    const notes = notesOf(x.key), cond = condOf(x.key);
    const value = req ? req[x.key] : null;
    const status: FigureStatus = !req ? "not_decided" : value != null ? "value" : notes.length || cond ? "see_note" : "not_required";
    return { key: x.key, label: x.label, unit: x.unit, status, value, printed: req?.printed?.[x.key] ?? null, notes, cond };
  });
  const occupancyNotes = notesOf("occupancy");

  // ---- notes of the matched row
  if (rule) {
    const all = new Set<string>(occupancyNotes);
    for (const s of systems) if (s.status !== "not_required") s.notes.forEach((n) => all.add(n));
    for (const x of figures) x.notes.forEach((n) => all.add(n));
    const list = [...all].sort((a, b) => Number(a) - Number(b));
    if (list.length) review(`This row of the ${L} table refers to ${notesText(list)}. Owner to check ${list.length === 1 ? "it" : "them"} for this building.`);
    const conditional = [...systems.filter((s) => s.status !== "not_required"), ...figures].filter((x) => x.cond).map((x) => x.label.toLowerCase());
    if (conditional.length) review(`In the ${L} rules, ${conditional.join(", ")} ${conditional.length === 1 ? "depends" : "depend"} on a condition shown under ${conditional.length === 1 ? "it" : "each"}. Owner to check for this building.`);
  }

  // ---- facts entered at the site
  if (h == null) {
    if (!m.missing.includes("height") && !opts.layerLabel) info("Building height not entered. Most NBC rules change with height, so measure it at the site.");
  } else {
    const edges = new Set<number>();
    for (const r of (m.candidates.length ? m.candidates : m.groupRules)) {
      if (r.minHeightM != null) edges.add(r.minHeightM);
      if (r.maxHeightM != null) edges.add(r.maxHeightM);
    }
    const margin = opts.edgeMarginM ?? 0.5;
    const sorted = [...edges].sort((a, b) => a - b);
    const exact = sorted.find((e) => Math.abs(h - e) < 1e-9);
    const near = sorted.find((e) => Math.abs(h - e) > 1e-9 && Math.abs(h - e) <= margin);
    if (exact != null) review(`Height is exactly on a band edge (${fmtNum(exact)} m). Confirm the measurement, since the rule changes here.`);
    else if (near != null) review(`Height ${fmtNum(h)} m is within ${fmtNum(margin)} m of the ${fmtNum(near)} m band edge. Confirm the measurement.`);
  }
  if (!opts.layerLabel) siteFactChecks(f, opts, review, info);

  const confidence: Confidence = m.matched.length === 1 && !checks.some((c) => c.level === "review") ? "clear" : "review";
  return {
    edition: rule?.edition ?? "NBC 2016",
    ruleIds: m.matched.map((r) => r.id),
    rule: rule ? { id: rule.id, subdivision: rule.subdivision, occupancy: rule.occupancy, condition: rule.condition, sourceRef: rule.sourceRef, bands: bandText(rule) } : null,
    occupancyNotes,
    systems,
    figures,
    checks,
    confidence,
  };
}

/** Checks from what was measured at the site; given once per survey, not per rule source. */
function siteFactChecks(f: SurveyFacts, opts: RecommendOptions, review: (t: string) => void, info: (t: string) => void) {
  const basements = num(f.basements) ?? 0;
  if (basements > 0) review(`Basement present (${basements}). NBC has separate basement requirements that are not loaded yet. Owner to confirm.`);
  if (f.supply === "HT") review("HT power supply. Confirm the transformer and substation protection with the owner.");
  if (!f.supply) info("Power supply (LT or HT) not entered.");
  const sb = f.setbacks ?? {};
  const sides = (["front", "rear", "left", "right"] as const).map((k) => [k, num(sb[k])] as const).filter((x): x is readonly [typeof x[0], number] => x[1] != null);
  if (!sides.length) info("Setbacks not entered. Is there room for a fire tender to reach the building? Confirm with the owner.");
  else {
    const [side, min] = sides.reduce((a, b) => (b[1] < a[1] ? b : a));
    const level = num(opts.setbackCheckM ?? null);
    if (level != null && min < level) review(`Smallest setback is ${fmtNum(min)} m (${side}), below your check level of ${fmtNum(level)} m. Is fire tender access possible? Confirm with the owner.`);
    else if (level == null) info(`Smallest setback is ${fmtNum(min)} m (${side}). Is fire tender access possible? Confirm with the owner.`);
  }
}

/** Reads a stored recommendation snapshot (site_surveys.result) safely. */
export function parseRecommendation(raw: unknown): (Recommendation & { final?: FinalDecision }) | null {
  if (!isObj(raw) || !Array.isArray(raw.systems) || !Array.isArray(raw.figures)) return null;
  return raw as unknown as Recommendation & { final?: FinalDecision };
}

// ---------------------------------------------------------------- owner decision
/** What the owner approved: R / NR per system, plus which systems he changed from the recommendation. */
export type FinalDecision = { systems: Record<NbcSystemKey, Cell>; changed: NbcSystemKey[] };

/**
 * Default decision from the recommendation; missing for a system that is not decided. With state rules, a system
 * one source leaves undecided takes the other's answer, and a system the two answer differently has no default.
 */
export function defaultDecision(rec: Pick<Recommendation, "systems" | "state">): Partial<Record<NbcSystemKey, Cell>> {
  const of = (systems: RecSystem[]) => {
    const d: Partial<Record<NbcSystemKey, Cell>> = {};
    for (const s of systems) if (s.status !== "not_decided") d[s.key] = s.status === "not_required" ? "NR" : "R";
    return d;
  };
  const d = of(rec.systems);
  if (!rec.state) return d;
  const s = of(rec.state.rec.systems);
  for (const k of NBC_SYSTEM_KEYS) {
    if (!s[k]) continue;
    if (!d[k]) d[k] = s[k];
    else if (d[k] !== s[k]) delete d[k];
  }
  return d;
}

/** True when every system has a default, so the owner can approve without changing anything. */
export function fullyDecided(rec: Pick<Recommendation, "systems" | "state">): boolean {
  const d = defaultDecision(rec);
  return NBC_SYSTEM_KEYS.every((k) => d[k]);
}

/** Owner's final decision; throws when a system is left undecided. */
export function finalDecision(rec: Pick<Recommendation, "systems" | "state">, overrides: Partial<Record<NbcSystemKey, Cell>> = {}): FinalDecision {
  const base = defaultDecision(rec);
  const systems = {} as Record<NbcSystemKey, Cell>;
  const changed: NbcSystemKey[] = [];
  for (const k of NBC_SYSTEM_KEYS) {
    const v = overrides[k] ?? base[k];
    if (!v) throw new Error(`Decide ${TEMPLATE_KEY_LABEL[k].toLowerCase()}: required or not required`);
    systems[k] = v;
    if (base[k] !== v) changed.push(k);
  }
  return { systems, changed };
}

// ---------------------------------------------------------------- survey status
export const SURVEY_STATUSES = ["draft", "recommended", "approved", "quoted"] as const;
export type SurveyStatus = (typeof SURVEY_STATUSES)[number];
export const SURVEY_STATUS_LABEL: Record<SurveyStatus, string> = {
  draft: "Draft", recommended: "Awaiting owner", approved: "Approved", quoted: "Quoted",
};
export const SURVEY_STATUS_SEMANTIC: Record<SurveyStatus, "neutral" | "warning" | "success" | "info"> = {
  draft: "neutral", recommended: "warning", approved: "success", quoted: "info",
};
export function parseSurveyStatus(v: unknown): SurveyStatus {
  return (SURVEY_STATUSES as readonly string[]).includes(String(v)) ? (v as SurveyStatus) : "draft";
}

// ---------------------------------------------------------------- settings
/** settings nbc.systemTemplates: { extinguisher: templateId, ... } */
export function parseSystemTemplates(raw: unknown): Partial<Record<TemplateKey, number>> {
  const o = isObj(raw) ? raw : {};
  const out: Partial<Record<TemplateKey, number>> = {};
  for (const k of TEMPLATE_KEYS) {
    const v = Number(o[k]);
    if (Number.isInteger(v) && v > 0) out[k] = v;
  }
  return out;
}
/** settings nbc.setbackCheckM: a positive number, or null when not set. */
export function parseSetbackCheck(raw: unknown): number | null {
  const v = typeof raw === "number" ? raw : isObj(raw) ? Number(raw.value) : Number(raw);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * Groups the required systems by BOQ template so one template is pulled once.
 * Systems with no template come back with templateId null (one free-text line each).
 */
export function quotationPlan(required: readonly TemplateKey[], map: Partial<Record<TemplateKey, number>>): { templateId: number | null; keys: TemplateKey[] }[] {
  const out: { templateId: number | null; keys: TemplateKey[] }[] = [];
  for (const k of required) {
    const t = map[k] ?? null;
    const existing = t != null ? out.find((p) => p.templateId === t) : undefined;
    if (existing) existing.keys.push(k);
    else out.push({ templateId: t, keys: [k] });
  }
  return out;
}

// ---------------------------------------------------------------- units (the team speaks in feet and square feet)
export const FT_TO_M = 0.3048;
export const SQFT_TO_SQM = 0.09290304;

/**
 * Reads what people type: "45", "45,000", "1,50,000", "1.5 lakh", "2 crore", "12k". Returns null when unreadable.
 */
export function parseQuantity(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input).trim().toLowerCase().replace(/,/g, "").replace(/\s+/g, " ");
  if (!s) return null;
  const m = /^(\d+(?:\.\d+)?|\.\d+)\s*(lakhs?|lacs?|l|crores?|cr|k|thousand)?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  const mult = !m[2] ? 1 : /^(lakhs?|lacs?|l)$/.test(m[2]) ? 1e5 : /^(crores?|cr)$/.test(m[2]) ? 1e7 : 1e3;
  const v = n * mult;
  return Number.isFinite(v) ? v : null;
}

export function toMetric(value: number, unit: "m" | "ft" | "sqm" | "sqft"): number {
  const v = unit === "ft" ? value * FT_TO_M : unit === "sqft" ? value * SQFT_TO_SQM : value;
  return Math.round(v * 100) / 100;
}

// ---------------------------------------------------------------- comparing snapshots
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (isObj(v)) return Object.fromEntries(Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => [k, stable(v[k])]));
  return v;
}
/** True when two recommendations say the same thing (ignores key order from jsonb and the owner's decision). */
export function sameRecommendation(a: unknown, b: unknown): boolean {
  const strip = (x: unknown) => (isObj(x) ? { ...x, final: undefined } : x);
  return JSON.stringify(stable(strip(a))) === JSON.stringify(stable(strip(b)));
}
