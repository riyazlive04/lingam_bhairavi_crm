/**
 * Fire licence application, Form 3 (TN Fire & Rescue Services, Appendix III, "See Section 13").
 * Rows follow the form LBE files with the Divisional Officer, in its own order and wording.
 * Pure: the survey page prefills what the CRM already knows; everything else is typed by hand and
 * saved in site_surveys.answers under "form3.<key>" (only where it differs from the prefill).
 * Maintainer: Sirah Digital.
 */
import {
  NBC_SYSTEMS, groupByCode, subdivisionLabel,
  type Cell, type NbcFigureKey, type NbcSystemKey, type Recommendation, type RecFigure, type RecSystem,
} from "./nbc";

export const FORM3_KEYS = [
  "premises",
  "firmName", "ownerName", "contractName",
  "natureOfBusiness", "commodities", "storagePosition", "commoditiesLicensed", "disapproved",
  "fireResistance", "generalConstruction",
  "storeysBasements", "walls", "emergencyDoors", "windows", "verandahs", "floors", "ceiling", "roof", "staircases",
  "nearbyOccupancies",
  "roadWidth", "fireEngineAccess", "nearestHydrant", "boundNorth", "boundSouth", "boundEast", "boundWest",
  "telephone", "streetFireAlarm", "fireStation", "police",
  "installedEquipment",
  "detectionAlarm", "watchman",
  "waterSupply",
  "division",
] as const;
export type Form3Key = (typeof FORM3_KEYS)[number];
export type Form3Values = Record<Form3Key, string>;

/** Prefix used inside site_surveys.answers. */
export const FORM3_PREFIX = "form3.";
export const answerKey = (k: Form3Key) => `${FORM3_PREFIX}${k}`;
export const FORM3_MAX = 600;
/** Division used when settings "form3" has none (Hosur sites). The owner changes it in Settings › Documents. */
export const DEFAULT_DIVISION = "Krishnagiri Division, Krishnagiri";

/**
 * One printed row. `key` absent = a heading row (S.No and description only).
 * `level` indents the description: 0 = main item, 1 = a./b./(i), 2 = particulars under (ii).
 */
export type Form3Row = { sno?: string; label: string; key?: Form3Key; level: 0 | 1 | 2; hint?: string };

export const FORM3_ROWS: Form3Row[] = [
  { sno: "1.", label: "Premises Number and Name of the building", key: "premises", level: 0 },
  { sno: "2.", label: "Occupants", level: 0 },
  { label: "a. Name of Firm or company or Business factory", key: "firmName", level: 1 },
  { label: "b. Name of the Proprietor / Owner", key: "ownerName", level: 1 },
  { label: "c. Name of the contract", key: "contractName", level: 1 },
  { sno: "3.", label: "Description of", level: 0 },
  { label: "a. Nature of Business, trade or process", key: "natureOfBusiness", level: 1 },
  { label: "b. Commodities and quantities applied for", key: "commodities", level: 1 },
  { label: "c. Position of storages in relation to number of rooms, floor area, etc", key: "storagePosition", level: 1 },
  { label: "d. Commodities already licensed together with quantities (by Municipality, State or Central Govt) State license Number", key: "commoditiesLicensed", level: 1 },
  { label: "e. Trade, business or commodities applied for disapproved with reasons if any", key: "disapproved", level: 1 },
  { sno: "4.", label: "Building", level: 0 },
  { label: "a. Construction features (Fire resistance of the building in hours)", key: "fireResistance", level: 1 },
  { label: "(i) General: Low fire risk-cement concrete or Brick-walled", key: "generalConstruction", level: 1 },
  { label: "(ii) Particulars: Number of storey and basement if any", key: "storeysBasements", level: 1 },
  { label: "Walls", key: "walls", level: 2 },
  { label: "Emergency Doors", key: "emergencyDoors", level: 2 },
  { label: "Windows (barred etc.,)", key: "windows", level: 2 },
  { label: "Varandhas or Balconies", key: "verandahs", level: 2 },
  { label: "Floors (attics, mezzanine floors, list etc.,)", key: "floors", level: 2 },
  { label: "Ceiling", key: "ceiling", level: 2 },
  { label: "Roof (or terrace)", key: "roof", level: 2 },
  { label: "Number of staircase and position enclosed or open", key: "staircases", level: 2 },
  {
    label: "b. Other occupations within immediate 20/ all-round the proposed building",
    hint: "Shops, Godowns, Factories, Work-shops, Hotels, Departments Stores, Schools, Hospitals, Residence, Offices etc.,",
    key: "nearbyOccupancies", level: 1,
  },
  { sno: "5.", label: "Observation", level: 0 },
  { label: "(i) Width of Road/Street Lane", key: "roadWidth", level: 1 },
  { label: "(ii) Accessibility for Fire engines", key: "fireEngineAccess", level: 1 },
  { label: "(iii) Nearest Fire hydrant", key: "nearestHydrant", level: 1 },
  {
    label: "(iv) Bounded on",
    hint: "If open space, state width and whether road, lane by lane or sweeper's lane; if structures, state shop building etc., and proximity",
    level: 1,
  },
  { label: "North", key: "boundNorth", level: 2 },
  { label: "South", key: "boundSouth", level: 2 },
  { label: "East", key: "boundEast", level: 2 },
  { label: "West", key: "boundWest", level: 2 },
  { sno: "6.", label: "Nearest means of communication", level: 0 },
  { label: "(i) Telephone", key: "telephone", level: 1 },
  { label: "(ii) Street Fire Alarm", key: "streetFireAlarm", level: 1 },
  { label: "(iii) Fire Station", key: "fireStation", level: 1 },
  { label: "(iv) Police choke or station / Telephone No.", key: "police", level: 1 },
  {
    sno: "7.", label: "Installed Fire fighting equipments, if any",
    hint: "Buckets, sand fire-extinguishers and their types, fire-aid, hose, reel, private hydrants and hose, sprinklers, pumps etc.,",
    key: "installedEquipment", level: 0,
  },
  { sno: "8.", label: "Fire Detection", level: 0 },
  { label: "(i) Fire detecting and alarm systems, if any", key: "detectionAlarm", level: 1 },
  { label: "(ii) Watchman, if any", key: "watchman", level: 1 },
  {
    sno: "9.", label: "Water supply, other sources, if any",
    hint: "Lists, Static tanks, Wells, Ponds etc., storage tank (over-head, surface or underground)",
    key: "waterSupply", level: 0,
  },
];

/** Form 3 rows that the CRM can fill from the survey, for the "prefilled" hint on the edit form. */
export type Form3Input = {
  survey: {
    projectName: string; siteAddress: string | null; state: string | null;
    groupCode: string | null; subdivision: string | null;
    heightM: number | null; floorsAbove: number | null; basements: number;
    builtUpAreaSqm: number | null; plotAreaSqm: number | null;
    answers: Record<string, unknown> | null;
    /** v6 (REQ-095): location pinned at the site */
    geoLat?: number | null; geoLng?: number | null;
  };
  customer?: { name: string; contactPerson: string | null; address: string | null; city: string | null; state: string | null } | null;
  lead?: { name: string; company: string | null; city: string | null } | null;
  /** parseRecommendation(survey.result), with the owner's final decision when approved */
  rec?: (Recommendation & { final?: { systems: Partial<Record<NbcSystemKey, Cell>> } }) | null;
  /** the owner's default division (settings "form3"); blank uses DEFAULT_DIVISION */
  division?: string | null;
};

const FIREFIGHTING: NbcSystemKey[] = ["extinguisher", "hoseReel", "wetRiser", "downComer", "yardHydrant", "sprinkler"];
const DETECTION: NbcSystemKey[] = ["manualAlarm", "autoDetection"];
const label = (k: NbcSystemKey) => NBC_SYSTEMS.find((s) => s.key === k)!.label;
const num = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const clean = (parts: (string | null | undefined | false)[], sep = ", ") => parts.map((p) => (p ? p.trim() : "")).filter(Boolean).join(sep);

/** Required / not required / unknown for one system: the owner's final word first, then NBC and the state rules. */
export function systemDecision(rec: Form3Input["rec"], key: NbcSystemKey): "R" | "NR" | null {
  if (!rec) return null;
  const f = rec.final?.systems?.[key];
  if (f) return f;
  const of = (list: RecSystem[] | undefined) => list?.find((s) => s.key === key)?.status;
  const answers = [of(rec.systems), of(rec.state?.rec.systems)];
  if (answers.some((s) => s === "required" || s === "required_note")) return "R";
  if (answers.some((s) => s === "not_required")) return "NR";
  return null;
}

/** A figure value (tank litres, pump litre/min) from NBC or else the state rules. */
function figureValue(rec: Form3Input["rec"], key: NbcFigureKey): number | null {
  if (!rec) return null;
  const pick = (list: RecFigure[] | undefined) => list?.find((f) => f.key === key && f.status === "value" && f.value != null)?.value ?? null;
  return pick(rec.figures) ?? pick(rec.state?.rec.figures);
}

/** Everything the CRM already knows, in Form 3 wording. Keys it cannot know are "". */
export function prefillForm3(input: Form3Input): Form3Values {
  const { survey: s, customer: c, lead: l, rec } = input;
  const v = Object.fromEntries(FORM3_KEYS.map((k) => [k, ""])) as Form3Values;

  const place = s.siteAddress?.trim() || clean([c?.address, c?.city, c?.state]);
  const gps = s.geoLat != null && s.geoLng != null ? `GPS ${s.geoLat.toFixed(6)}, ${s.geoLng.toFixed(6)}` : null;
  v.premises = clean([s.projectName, place, gps]);
  v.firmName = c?.name?.trim() || l?.company?.trim() || l?.name?.trim() || "";
  v.ownerName = c?.contactPerson?.trim() || (l?.company ? l.name.trim() : "");

  const group = groupByCode(s.groupCode);
  if (group) v.natureOfBusiness = s.subdivision ? `${subdivisionLabel(s.subdivision)} (Group ${group.code}, ${group.name})` : `Group ${group.code}, ${group.name}`;

  const storeys: string[] = [];
  if (s.floorsAbove != null) storeys.push(`${plural(s.floorsAbove, "floor")} above ground`);
  storeys.push(s.basements ? plural(s.basements, "basement") : "no basement");
  if (s.heightM != null) storeys.push(`height ${num(s.heightM)} m`);
  if (s.builtUpAreaSqm != null) storeys.push(`built-up area ${num(s.builtUpAreaSqm)} m²`);
  if (s.floorsAbove != null || s.heightM != null || s.builtUpAreaSqm != null || s.basements) v.storeysBasements = storeys.join(", ");

  const road = Number(s.answers?.approachRoadM);
  if (s.answers?.approachRoadM != null && s.answers.approachRoadM !== "" && Number.isFinite(road)) v.roadWidth = `${num(road)} m`;

  const decided = rec?.final ? "As approved" : "As recommended";
  const fight: string[] = FIREFIGHTING.filter((k) => systemDecision(rec, k) === "R").map(label);
  const pumps = (["pumpUgLpm", "pumpTerraceLpm"] as const).map((k) => figureValue(rec, k)).filter((x): x is number => x != null);
  if (pumps.length) fight.push(`fire pump${pumps.length > 1 ? "s" : ""} ${pumps.map((p) => `${num(p)} litre/min`).join(" and ")}`);
  if (fight.length) v.installedEquipment = `${decided}: ${fight.join(", ")}`;

  const det = DETECTION.map((k) => [k, systemDecision(rec, k)] as const);
  const yes = det.filter(([, d]) => d === "R").map(([k]) => label(k));
  if (yes.length) v.detectionAlarm = `Yes: ${yes.join(", ")}`;
  else if (det.every(([, d]) => d === "NR")) v.detectionAlarm = "No";

  const ug = figureValue(rec, "ugTankL");
  const terrace = figureValue(rec, "terraceTankL");
  v.waterSupply = clean([ug != null && `Underground static water tank ${num(ug)} litres`, terrace != null && `terrace tank ${num(terrace)} litres`], "; ");

  v.division = input.division?.trim() || DEFAULT_DIVISION;
  return v;
}

/** The form as it prints: what was typed and saved wins, otherwise the prefill. */
export function form3Values(prefill: Form3Values, answers: Record<string, unknown> | null | undefined): { values: Form3Values; saved: Set<Form3Key> } {
  const values = { ...prefill };
  const saved = new Set<Form3Key>();
  for (const k of FORM3_KEYS) {
    const raw = answers?.[answerKey(k)];
    if (typeof raw === "string") { values[k] = raw; saved.add(k); }
  }
  return { values, saved };
}

/** What to keep in answers after a save: only the rows that differ from the prefill (so later survey edits still flow in). */
export function form3Overrides(submitted: Partial<Record<Form3Key, string>>, prefill: Form3Values): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of FORM3_KEYS) {
    const v = (submitted[k] ?? "").replace(/\r\n/g, "\n").trim().slice(0, FORM3_MAX);
    if (v !== prefill[k].trim()) out[answerKey(k)] = v;
  }
  return out;
}

/** Survey answers without any Form 3 rows. */
export function withoutForm3<T>(answers: Record<string, T> | null | undefined): Record<string, T> {
  return Object.fromEntries(Object.entries(answers ?? {}).filter(([k]) => !k.startsWith(FORM3_PREFIX)));
}

/** Only the Form 3 rows of the survey answers (kept when the survey itself is edited). */
export function onlyForm3<T>(answers: Record<string, T> | null | undefined): Record<string, T> {
  return Object.fromEntries(Object.entries(answers ?? {}).filter(([k]) => k.startsWith(FORM3_PREFIX)));
}
