/**
 * v3 seed for the NBC recommender. Maintainer: Sirah Digital.
 *
 * seedNbcRules: NBC 2016 Part 4, Table 7, Residential rows (A-1 to A-4) exactly as printed. Reference data,
 *   loaded on every database. Idempotent: skips when any rule exists, so the owner's edits are never overwritten.
 * seedSurveysDemo: three demo site surveys (apartment, lodge, textile factory) plus a demo system → BOQ template
 *   mapping. Idempotent: skips when any survey exists.
 *
 * Does not import server-only modules (safe in scripts and tests).
 */
import { asc, count, eq, sql } from "drizzle-orm";
import type { DB } from "../index";
import { boqTemplates, customers, nbcRules, settings, siteSurveys, users } from "../schema";
import { financialYear, todayIST } from "@/lib/format";
import { recommend, type NbcRuleLike, type Requirements, type SurveyFacts } from "@/lib/nbc";

type RuleSeed = Omit<typeof nbcRules.$inferInsert, "requirements"> & { requirements: Requirements };

const NR = "NR" as const;
const R = "R" as const;
const NONE = { extinguisher: NR, hoseReel: NR, wetRiser: NR, downComer: NR, yardHydrant: NR, sprinkler: NR, manualAlarm: NR, autoDetection: NR,
  ugTankL: null, terraceTankL: null, pumpUgLpm: null, pumpTerraceLpm: null } as const;
const T7 = "NBC 2016 Part 4, Table 7";
const A1 = "Lodging and rooming houses (A-1)";
const A34 = "Dormitories (A-3) and apartment houses (A-4)";

/** Residential rows of Table 7. Cell "R (see Note n)" = "R" plus notes[key] = "n". Figures keep the printed text. */
export const NBC_RESIDENTIAL_RULES: RuleSeed[] = [
  {
    groupCode: "A", subdivision: "A-1", occupancy: A1, condition: "Less than 15 m in height, up to 15 rooms",
    maxHeightM: 15, maxInclusive: false, maxRooms: 15, sourceRef: `${T7}, A-1 (a)(1)(i)`, sortOrder: 10,
    requirements: { ...NONE, extinguisher: R, sprinkler: R, terraceTankL: 5000,
      notes: { occupancy: "3", sprinkler: "4", terraceTankL: "5" }, printed: { terraceTankL: "5 000 (see Note 5)" } },
  },
  {
    groupCode: "A", subdivision: "A-1", occupancy: A1, condition: "Less than 15 m in height, more than 15 and up to 30 rooms",
    maxHeightM: 15, maxInclusive: false, minRooms: 15, maxRooms: 30, sourceRef: `${T7}, A-1 (a)(1)(ii)`, sortOrder: 20,
    requirements: { ...NONE, extinguisher: R, hoseReel: R, sprinkler: R, terraceTankL: 5000, pumpTerraceLpm: 450,
      notes: { occupancy: "3", sprinkler: "4", terraceTankL: "6", pumpTerraceLpm: "6" },
      printed: { terraceTankL: "5 000 (5 000) (see Note 6)", pumpTerraceLpm: "450 (450) (see Note 6)" } },
  },
  {
    groupCode: "A", subdivision: "A-1", occupancy: A1, condition: "Less than 15 m in height, more than 30 rooms",
    maxHeightM: 15, maxInclusive: false, minRooms: 30, sourceRef: `${T7}, A-1 (a)(1)(iii)`, sortOrder: 30,
    requirements: { ...NONE, extinguisher: R, hoseReel: R, sprinkler: R, manualAlarm: R, terraceTankL: 10000, pumpTerraceLpm: 450,
      notes: { occupancy: "3", sprinkler: "4", manualAlarm: "7", terraceTankL: "6", pumpTerraceLpm: "6" },
      printed: { terraceTankL: "10 000 (5 000) (see Note 6)", pumpTerraceLpm: "450 (450) (see Note 6)" } },
  },
  {
    groupCode: "A", subdivision: "A-2", occupancy: "One or two family private dwellings (A-2)", condition: "Any height",
    sourceRef: `${T7}, A-2 (b)`, sortOrder: 40,
    requirements: { ...NONE, notes: { occupancy: "3" } },
  },
  {
    groupCode: "A", subdivision: "A-3/A-4", occupancy: A34, condition: "Less than 15 m in height",
    maxHeightM: 15, maxInclusive: false, sourceRef: `${T7}, A-3/A-4 (c)(1)`, sortOrder: 50,
    requirements: { ...NONE, extinguisher: R, hoseReel: R, sprinkler: R, terraceTankL: 5000, pumpTerraceLpm: 450,
      notes: { sprinkler: "4", terraceTankL: "6", pumpTerraceLpm: "6" },
      printed: { terraceTankL: "5 000 (5 000) (see Note 6)", pumpTerraceLpm: "450 (450) (see Note 6)" } },
  },
  {
    groupCode: "A", subdivision: "A-3/A-4", occupancy: A34, condition: "15 m and above but not exceeding 35 m in height",
    minHeightM: 15, minInclusive: true, maxHeightM: 35, maxInclusive: true, sourceRef: `${T7}, A-3/A-4 (c)(2)`, sortOrder: 60,
    requirements: { ...NONE, extinguisher: R, hoseReel: R, downComer: R, sprinkler: R, manualAlarm: R, terraceTankL: 25000, pumpTerraceLpm: 900,
      notes: { sprinkler: "4", manualAlarm: "8" }, printed: { terraceTankL: "25 000", pumpTerraceLpm: "900" } },
  },
  {
    groupCode: "A", subdivision: "A-3/A-4", occupancy: A34, condition: "Above 35 m but not exceeding 45 m in height",
    minHeightM: 35, minInclusive: false, maxHeightM: 45, maxInclusive: true, sourceRef: `${T7}, A-3/A-4 (c)(3)`, sortOrder: 70,
    requirements: { ...NONE, extinguisher: R, hoseReel: R, wetRiser: R, sprinkler: R, manualAlarm: R, ugTankL: 75000, terraceTankL: 5000,
      notes: { sprinkler: "4, 9", pumpUgLpm: "10" }, printed: { ugTankL: "75 000", terraceTankL: "5 000", pumpUgLpm: "(see Note 10)" } },
  },
  {
    groupCode: "A", subdivision: "A-3/A-4", occupancy: A34, condition: "Above 45 m but not exceeding 60 m in height",
    minHeightM: 45, minInclusive: false, maxHeightM: 60, maxInclusive: true, sourceRef: `${T7}, A-3/A-4 (c)(4)`, sortOrder: 80,
    requirements: { ...NONE, extinguisher: R, hoseReel: R, wetRiser: R, yardHydrant: R, sprinkler: R, manualAlarm: R, ugTankL: 150000, terraceTankL: 10000,
      notes: { pumpUgLpm: "11" }, printed: { ugTankL: "150 000", terraceTankL: "10 000", pumpUgLpm: "(see Note 11)" } },
  },
  {
    groupCode: "A", subdivision: "A-3/A-4", occupancy: A34, condition: "Above 60 m in height",
    minHeightM: 60, minInclusive: false, sourceRef: `${T7}, A-3/A-4 (c)(5)`, sortOrder: 90,
    requirements: { ...NONE, extinguisher: R, hoseReel: R, wetRiser: R, yardHydrant: R, sprinkler: R, manualAlarm: R, autoDetection: R,
      ugTankL: 200000, terraceTankL: 10000,
      notes: { pumpUgLpm: "12, 13" }, printed: { ugTankL: "200 000", terraceTankL: "10 000", pumpUgLpm: "(see Note 12 and Note 13)" } },
  },
];

export async function seedNbcRules(db: DB): Promise<void> {
  const [{ n }] = await db.select({ n: count() }).from(nbcRules);
  if (Number(n) > 0) return;
  await db.insert(nbcRules).values(NBC_RESIDENTIAL_RULES.map((r) => ({ edition: "NBC 2016", ...r })));
}

/** Same numbering as lib/sequence nextNumber("site_survey"), without the server-only import. */
async function nextSurveyNo(db: DB, date: string) {
  const fy = financialYear(date);
  const r = await db.execute(sql`INSERT INTO sequences(key, value) VALUES (${`site_survey:${fy}`}, 1)
    ON CONFLICT (key) DO UPDATE SET value = sequences.value + 1 RETURNING value`);
  const v = Number((r as unknown as { rows: { value: number }[] }).rows[0].value);
  return `LBE/SS/${fy}/${String(v).padStart(4, "0")}`;
}

export async function seedSurveysDemo(db: DB): Promise<void> {
  const [{ n }] = await db.select({ n: count() }).from(siteSurveys);
  if (Number(n) > 0) return;
  const rules = (await db.select().from(nbcRules)) as NbcRuleLike[];
  const byName = async (name: string) => (await db.select({ id: customers.id }).from(customers).where(eq(customers.name, name)))[0]?.id ?? null;
  const userId = async (email: string) => (await db.select({ id: users.id }).from(users).where(eq(users.email, email)))[0]?.id ?? null;
  const [sales, engineer, admin] = [await userId("sales@lbe.demo"), await userId("engineer@lbe.demo"), await userId("admin@lbe.demo")];

  // A lodge customer for the demo (the demo customer list has no lodge).
  let lodgeId = await byName("Sri Lakshmi Residency");
  if (!lodgeId) {
    const [c] = await db.insert(customers).values({
      name: "Sri Lakshmi Residency", contactPerson: "K. Murugesan (Proprietor)", phone: "+91 9443055120", email: "stay@srilakshmiresidency.example.com",
      address: "Bagalur Road", city: "Hosur", state: "Tamil Nadu", type: "customer", notes: "Lodge, 25 rooms. Demo customer for the site survey.",
    }).returning({ id: customers.id });
    lodgeId = c.id;
  }
  const builder = await byName("Skyline Builders & Developers");
  const textile = await byName("Annapoorna Textiles Pvt Ltd");
  const today = todayIST();

  type Demo = { facts: SurveyFacts; customerId: number | null; projectName: string; siteAddress: string; floorsAbove: number; status: "draft" | "recommended" | "approved";
    createdBy: number | null; answers: Record<string, string>; note?: string };
  const demos: Demo[] = [
    {
      customerId: builder, projectName: "Skyline Residency, Tower B (apartments)", siteAddress: "Saravanampatti, Coimbatore", floorsAbove: 7, status: "recommended", createdBy: sales,
      facts: { groupCode: "A", subdivision: "A-4", heightM: 22, floorsAbove: 7, basements: 0, plotAreaSqm: 4200, builtUpAreaSqm: 9800, setbacks: { front: 9, rear: 6, left: 6, right: 7 }, supply: "LT" },
      answers: { approachRoadM: "12", notes: "Stilt parking at ground. 56 flats. Builder wants the quotation this week." },
    },
    {
      customerId: lodgeId, projectName: "Sri Lakshmi Residency lodge, 25 rooms", siteAddress: "Bagalur Road, Hosur", floorsAbove: 3, status: "approved", createdBy: engineer,
      facts: { groupCode: "A", subdivision: "A-1", heightM: 11.5, floorsAbove: 3, basements: 0, plotAreaSqm: 650, builtUpAreaSqm: 1400, rooms: 25, setbacks: { front: 4.5, rear: 3, left: 2, right: 2 }, supply: "LT" },
      answers: { approachRoadM: "9", notes: "Ground plus 3. Reception and restaurant at ground floor." },
      note: "Checked Notes 4 and 6 for this lodge. Go ahead as recommended.",
    },
    {
      customerId: textile, projectName: "Annapoorna Textiles, new weaving shed", siteAddress: "Shoolagiri Industrial Area, Shoolagiri", floorsAbove: 1, status: "draft", createdBy: sales,
      facts: { groupCode: "G", subdivision: "G-2", heightM: 9, floorsAbove: 1, basements: 0, plotAreaSqm: 12000, builtUpAreaSqm: 13935, setbacks: { front: 12, rear: 6, left: 7.5, right: 7.5 }, supply: "HT" },
      answers: { approachRoadM: "15", notes: "Built-up area told as 1.5 lakh sq ft. Cotton yarn storage at one end of the shed." },
    },
  ];

  for (const d of demos) {
    const result = recommend(d.facts, rules);
    const approved = d.status === "approved";
    const final = approved ? { systems: Object.fromEntries(result.systems.map((s) => [s.key, s.status === "not_required" ? "NR" : "R"])), changed: [] } : undefined;
    const number = await nextSurveyNo(db, today);
    await db.insert(siteSurveys).values({
      number, customerId: d.customerId, projectName: d.projectName, siteAddress: d.siteAddress,
      groupCode: d.facts.groupCode, subdivision: d.facts.subdivision, heightM: d.facts.heightM, floorsAbove: d.floorsAbove,
      basements: d.facts.basements ?? 0, plotAreaSqm: d.facts.plotAreaSqm ?? null, builtUpAreaSqm: d.facts.builtUpAreaSqm ?? null,
      rooms: d.facts.rooms ?? null, setbacks: d.facts.setbacks ?? null, supply: d.facts.supply ?? null, answers: d.answers,
      result: final ? { ...result, final } : result, matchedRuleId: result.ruleIds[0] ?? null, status: d.status,
      reviewNote: d.note ?? null, approvedBy: approved ? admin : null, approvedAt: approved ? new Date() : null, createdBy: d.createdBy,
    });
  }

  // Demo mapping of systems to the standard BOQ templates (only when the owner has not set one).
  const [existing] = await db.select().from(settings).where(eq(settings.key, "nbc.systemTemplates"));
  if (!existing) {
    const tpls = await db.select({ id: boqTemplates.id, name: boqTemplates.name }).from(boqTemplates).orderBy(asc(boqTemplates.id));
    const find = (prefix: string) => tpls.find((t) => t.name.startsWith(prefix))?.id;
    const map: Record<string, number> = {};
    const ext = find("Fire Extinguishers: New Supply");
    const fas = find("Fire Alarm (2-Loop");
    const hyd = find("Hydrant System: Standard");
    if (ext) map.extinguisher = ext;
    if (fas) { map.manualAlarm = fas; map.autoDetection = fas; }
    if (hyd) map.yardHydrant = hyd;
    if (Object.keys(map).length) await db.insert(settings).values({ key: "nbc.systemTemplates", value: map }).onConflictDoNothing();
  }
}
