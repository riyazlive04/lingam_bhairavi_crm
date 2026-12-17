/**
 * v8 Fire Fighting Training Report: section texts with owner-editable defaults, and reading an attendee list from a
 * customer's Excel or CSV sheet. Pure helpers plus one settings reader; safe to unit-test. Maintainer: Sirah Digital.
 */
import type { DB } from "@/db";
import type { Grid, GridCell } from "./boq-import";
import { companySettingKey, type CompanyKey } from "./companies";

export type TrainingSections = {
  objective: string;
  topics: string[];
  practicalIntro: string;
  practical: string[];
  participation: string;
  observations: string[];
  conclusion: string;
  recommendations: string[];
};

export const TRAINING_DEFAULTS: TrainingSections = {
  objective: "The objective of the Fire Fighting Training was to create awareness among employees about fire hazards, fire prevention measures, emergency response procedures, and the safe use of portable fire extinguishers.",
  topics: [
    "Basic principles of fire and the fire triangle",
    "Classes of fire (Class A, B, C, D, F and electrical fires)",
    "Types of fire extinguishers and their applications",
    "Fire prevention and safety practices",
    "Emergency evacuation procedures",
    "Raising the alarm and reporting a fire emergency",
    "PASS technique (Pull, Aim, Squeeze, Sweep) for operating fire extinguishers",
    "Do's and Don'ts during a fire emergency",
  ],
  practicalIntro: "A live fire demonstration was conducted to provide hands-on experience to the participants. The practical session included:",
  practical: [
    "Identification of different fire extinguishers",
    "Safe operation of CO2, Dry Chemical Powder (DCP) and Water/Foam fire extinguishers",
    "Extinguishing controlled fires using the appropriate extinguisher",
    "Proper safety precautions during firefighting",
  ],
  participation: "Employees from various departments actively participated in the training programme. The participants showed keen interest and took part in the practical demonstration under the guidance of the trainer.",
  observations: [
    "Participants were attentive and showed good interest in the training",
    "Most participants were able to identify the right extinguisher for each class of fire",
    "Participants operated the fire extinguishers safely using the PASS technique during the practical session",
  ],
  conclusion: "The Fire Fighting Training was conducted successfully. The participants gained practical knowledge of fire prevention, emergency response and the safe use of fire extinguishers, which will help them act quickly and safely in case of a fire emergency.",
  recommendations: [
    "Conduct fire fighting training and mock drills at least once every six months",
    "Ensure all fire extinguishers are regularly inspected and maintained",
    "Keep emergency exits clear and properly marked",
    "Display emergency contact numbers and evacuation plans at prominent locations",
  ],
};

export const TRAINING_TEXT_KEYS = ["objective", "practicalIntro", "participation", "conclusion"] as const;
export const TRAINING_LIST_KEYS = ["topics", "practical", "observations", "recommendations"] as const;
export const TRAINING_TEXT_MAX = 3000;
export const TRAINING_BULLET_MAX = 300;
export const TRAINING_BULLETS_MAX = 30;
export const TRAINING_MAX_ATTENDEES = 1000;

/** Labels for the form and document settings. */
export const TRAINING_SECTION_LABELS: Record<keyof TrainingSections, string> = {
  objective: "1. Objective",
  topics: "2. Topics covered",
  practicalIntro: "3. Practical demonstration (opening line)",
  practical: "3. Practical demonstration (points)",
  participation: "4. Participation",
  observations: "5. Observations",
  conclusion: "6. Conclusion",
  recommendations: "Recommendations",
};

/** One bullet per line; blank lines and leading bullet marks ("-", "*", "1.") dropped. */
export function linesToList(text: string): string[] {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, TRAINING_BULLETS_MAX)
    .map((l) => l.slice(0, TRAINING_BULLET_MAX));
}

const text = (v: unknown, fallback: string) => (typeof v === "string" ? v.trim().slice(0, TRAINING_TEXT_MAX) : fallback);
const list = (v: unknown, fallback: string[]) =>
  Array.isArray(v) ? linesToList(v.filter((x) => typeof x === "string").join("\n")) : typeof v === "string" ? linesToList(v) : fallback;

/**
 * Stored or posted sections over the defaults. A key that is missing takes the default; a key that is present but
 * empty stays empty (the owner cleared it, so that section is not printed).
 */
export function parseTrainingSections(raw: unknown, defaults: TrainingSections = TRAINING_DEFAULTS): TrainingSections {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    objective: text(o.objective, defaults.objective),
    topics: list(o.topics, defaults.topics),
    practicalIntro: text(o.practicalIntro, defaults.practicalIntro),
    practical: list(o.practical, defaults.practical),
    participation: text(o.participation, defaults.participation),
    observations: list(o.observations, defaults.observations),
    conclusion: text(o.conclusion, defaults.conclusion),
    recommendations: list(o.recommendations, defaults.recommendations),
  };
}

/** Settings key "trainingReport" (or "chakraa:trainingReport"): the default text for new reports. */
export async function getTrainingDefaults(db: DB, company: CompanyKey = "lbe"): Promise<TrainingSections> {
  try {
    const row = await db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, companySettingKey("trainingReport", company)) });
    return parseTrainingSections(row?.value);
  } catch {
    return TRAINING_DEFAULTS;
  }
}

// ---------------------------------------------------------------- attendees
export type TrainingAttendee = { empNo: string; name: string; department: string; plant: string; phone: string };
const LIMITS: Record<keyof TrainingAttendee, number> = { empNo: 40, name: 160, department: 120, plant: 120, phone: 60 };

/** Trimmed and cut to the column sizes; rows without a name are dropped. */
export function cleanAttendees(rows: Partial<Record<keyof TrainingAttendee, unknown>>[]): TrainingAttendee[] {
  const out: TrainingAttendee[] = [];
  for (const r of rows) {
    const v = (k: keyof TrainingAttendee) => cellText(r[k] as GridCell).slice(0, LIMITS[k]);
    const a = { empNo: v("empNo"), name: v("name"), department: v("department"), plant: v("plant"), phone: v("phone") };
    if (!a.name) continue;
    out.push(a);
    if (out.length >= TRAINING_MAX_ATTENDEES) break;
  }
  return out;
}

function cellText(c: GridCell | undefined): string {
  if (c == null) return "";
  if (typeof c === "number") return String(c);
  return String(c).replace(/\s+/g, " ").trim();
}

const HEADERS: [keyof TrainingAttendee, RegExp][] = [
  ["empNo", /^(emp(loyee)?\.?\s*(no|number|id|code)\.?|e\.?\s*no\.?|staff\s*(no|id)|token\s*no\.?)$/i],
  ["name", /^((emp(loyee)?|staff|participant)\.?\s*)?name(\s*of\s*(the\s*)?(employee|participant|attendee))?$|^participant$|^attendee$/i],
  ["department", /^(dept\.?|department|section)$/i],
  ["plant", /^(plant|unit|location|site)$/i],
  ["phone", /^(phone|mobile|cell|contact)(\s*(no|number)\.?)?$|^id\s*(no|number)\.?$|^phone\s*\/\s*id$/i],
];

/**
 * Attendee rows from a sheet: the header row (within the first 10 rows) must have a Name column; Emp No,
 * Department, Plant and Phone (or ID Number) are optional. A leading S. No column is ignored.
 */
export function parseAttendeeGrid(grid: Grid): { rows: TrainingAttendee[] } | { error: string } {
  let header = -1;
  const cols: Partial<Record<keyof TrainingAttendee, number>> = {};
  for (let r = 0; r < Math.min(grid.length, 10) && header < 0; r++) {
    const cells = (grid[r] ?? []).map((c) => cellText(c).replace(/[:*]+$/, "").trim());
    const nameCol = cells.findIndex((c) => HEADERS[1][1].test(c));
    if (nameCol < 0) continue;
    header = r;
    for (const [k, re] of HEADERS) {
      const i = cells.findIndex((c) => re.test(c));
      if (i >= 0) cols[k] = i;
    }
  }
  if (header < 0) return { error: "Could not find the header row. The first row should have a Name column, and optionally Emp No, Department, Plant and Phone." };
  const raw: Partial<Record<keyof TrainingAttendee, GridCell>>[] = [];
  for (let r = header + 1; r < grid.length; r++) {
    const g = grid[r] ?? [];
    const row: Partial<Record<keyof TrainingAttendee, GridCell>> = {};
    for (const [k, i] of Object.entries(cols) as [keyof TrainingAttendee, number][]) row[k] = g[i] ?? null;
    raw.push(row);
  }
  const rows = cleanAttendees(raw);
  if (!rows.length) return { error: "The file has a header row but no names under it." };
  return { rows };
}

/** Form field name of a section ("sec_objective", "sec_topics"). */
export const sectionField = (k: keyof TrainingSections) => `sec_${k}`;

/** Sections posted from a form: paragraphs as typed, lists one point per line. Every key is present. */
export function trainingSectionsFromForm(form: FormData): TrainingSections {
  const get = (k: keyof TrainingSections) => String(form.get(sectionField(k)) ?? "");
  const raw: Record<string, unknown> = {};
  for (const k of TRAINING_TEXT_KEYS) raw[k] = get(k);
  for (const k of TRAINING_LIST_KEYS) raw[k] = linesToList(get(k));
  return parseTrainingSections(raw);
}
