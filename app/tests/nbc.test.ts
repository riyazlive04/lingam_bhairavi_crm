/** NBC recommender: rule matching on every seeded band edge, statuses, owner checks, units. Maintainer: Sirah Digital. */
import { describe, expect, it } from "vitest";
import { NBC_RESIDENTIAL_RULES } from "@/db/seed-v3/nbc";
import {
  bandText, defaultDecision, figureText, finalDecision, fullyDecided, matchRules, noteNumbers, notesText, parseQuantity, parseRecommendation,
  parseRequirements, parseSystemTemplates, quotationPlan, recommend, systemStatusLabel, toMetric, type NbcRuleLike, type SurveyFacts,
} from "@/lib/nbc";

const RULES: NbcRuleLike[] = NBC_RESIDENTIAL_RULES.map((r, i) => ({
  id: i + 1, edition: "NBC 2016", groupCode: r.groupCode, subdivision: r.subdivision, occupancy: r.occupancy, condition: r.condition,
  minHeightM: r.minHeightM ?? null, minInclusive: r.minInclusive ?? false, maxHeightM: r.maxHeightM ?? null, maxInclusive: r.maxInclusive ?? true,
  minRooms: r.minRooms ?? null, maxRooms: r.maxRooms ?? null, minAreaSqm: r.minAreaSqm ?? null, maxAreaSqm: r.maxAreaSqm ?? null,
  requirements: r.requirements, sourceRef: r.sourceRef ?? null, sortOrder: r.sortOrder ?? 0, active: true,
}));
const byRef = (suffix: string) => RULES.find((r) => r.sourceRef?.endsWith(suffix))!;
const apt = (heightM: number | null, extra: Partial<SurveyFacts> = {}): SurveyFacts => ({ groupCode: "A", subdivision: "A-4", heightM, ...extra });
const lodge = (rooms: number | null, heightM = 10): SurveyFacts => ({ groupCode: "A", subdivision: "A-1", heightM, rooms });
const matchedRef = (f: SurveyFacts) => matchRules(f, RULES).matched.map((r) => r.sourceRef);
const sys = (f: SurveyFacts) => Object.fromEntries(recommend(f, RULES).systems.map((s) => [s.key, s.status]));

describe("seeded rows", () => {
  it("has the nine residential rows of Table 7", () => {
    expect(RULES).toHaveLength(9);
    expect(RULES.every((r) => r.groupCode === "A")).toBe(true);
  });
  it("every requirements JSON reads back unchanged", () => {
    for (const r of NBC_RESIDENTIAL_RULES) expect(parseRequirements(r.requirements)).toEqual({ ...r.requirements, printed: r.requirements.printed ?? {} });
  });
});

describe("apartment height bands (A-3/A-4)", () => {
  it.each([
    [14.99, "(c)(1)"], [15, "(c)(2)"], [22, "(c)(2)"], [35, "(c)(2)"], [35.01, "(c)(3)"], [45, "(c)(3)"], [45.01, "(c)(4)"], [60, "(c)(4)"], [61, "(c)(5)"],
  ])("%s m matches %s", (h, ref) => {
    expect(matchedRef(apt(h))).toEqual([`NBC 2016 Part 4, Table 7, A-3/A-4 ${ref}`]);
  });
  it("dormitories (A-3) use the same rows", () => {
    expect(matchedRef({ groupCode: "A", subdivision: "A-3", heightM: 40 })).toEqual(["NBC 2016 Part 4, Table 7, A-3/A-4 (c)(3)"]);
  });
  it("below 15 m: extinguisher and hose reel required, sprinkler subject to Note 4, terrace tank 5000 l", () => {
    const rec = recommend(apt(12), RULES);
    const s = Object.fromEntries(rec.systems.map((x) => [x.key, x]));
    expect(s.extinguisher.status).toBe("required");
    expect(s.hoseReel.status).toBe("required");
    expect(s.wetRiser.status).toBe("not_required");
    expect(s.sprinkler.status).toBe("required_note");
    expect(systemStatusLabel(s.sprinkler.status, s.sprinkler.notes)).toBe("Required (check NBC Note 4)");
    const tank = rec.figures.find((f) => f.key === "terraceTankL")!;
    expect(tank).toMatchObject({ status: "value", value: 5000, printed: "5 000 (5 000) (see Note 6)", notes: ["6"] });
    expect(rec.figures.find((f) => f.key === "ugTankL")!.status).toBe("not_required");
  });
  it("15 to 35 m: down comer and manual alarm (Note 8), 25000 l terrace tank, 900 l/min pump", () => {
    const rec = recommend(apt(22), RULES);
    expect(sys(apt(22))).toMatchObject({ downComer: "required", manualAlarm: "required_note", wetRiser: "not_required", yardHydrant: "not_required", autoDetection: "not_required" });
    expect(rec.figures.find((f) => f.key === "terraceTankL")!.value).toBe(25000);
    expect(rec.figures.find((f) => f.key === "pumpTerraceLpm")!.value).toBe(900);
  });
  it("35 to 45 m: wet riser, Notes 4 and 9 on sprinkler, pump see Note 10", () => {
    const rec = recommend(apt(40), RULES);
    const sp = rec.systems.find((s) => s.key === "sprinkler")!;
    expect(sp.notes).toEqual(["4", "9"]);
    expect(systemStatusLabel(sp.status, sp.notes)).toBe("Required (check NBC Note 4 and Note 9)");
    expect(rec.figures.find((f) => f.key === "pumpUgLpm")).toMatchObject({ status: "see_note", value: null, notes: ["10"] });
    expect(rec.figures.find((f) => f.key === "ugTankL")!.value).toBe(75000);
    expect(sys(apt(40)).downComer).toBe("not_required");
  });
  it("45 to 60 m adds the yard hydrant; above 60 m adds automatic detection", () => {
    expect(sys(apt(50))).toMatchObject({ yardHydrant: "required", sprinkler: "required", autoDetection: "not_required" });
    expect(sys(apt(61))).toMatchObject({ yardHydrant: "required", autoDetection: "required" });
    const top = recommend(apt(61), RULES);
    expect(top.figures.find((f) => f.key === "ugTankL")!.value).toBe(200000);
    expect(top.figures.find((f) => f.key === "pumpUgLpm")!.notes).toEqual(["12", "13"]);
  });
});

describe("lodging houses (A-1), rooms bands", () => {
  it.each([[15, "(a)(1)(i)"], [16, "(a)(1)(ii)"], [30, "(a)(1)(ii)"], [31, "(a)(1)(iii)"]])("%s rooms matches %s", (rooms, ref) => {
    expect(matchedRef(lodge(rooms))).toEqual([`NBC 2016 Part 4, Table 7, A-1 ${ref}`]);
  });
  it("up to 15 rooms: no hose reel, terrace tank 5000 l (Note 5)", () => {
    const rec = recommend(lodge(10), RULES);
    expect(sys(lodge(10))).toMatchObject({ extinguisher: "required", hoseReel: "not_required", sprinkler: "required_note" });
    expect(rec.figures.find((f) => f.key === "terraceTankL")).toMatchObject({ value: 5000, notes: ["5"] });
    expect(rec.occupancyNotes).toEqual(["3"]);
  });
  it("more than 30 rooms: manual alarm subject to Note 7, 10000 l terrace tank", () => {
    const rec = recommend(lodge(40), RULES);
    expect(rec.systems.find((s) => s.key === "manualAlarm")).toMatchObject({ status: "required_note", notes: ["7"] });
    expect(rec.figures.find((f) => f.key === "terraceTankL")).toMatchObject({ value: 10000, printed: "10 000 (5 000) (see Note 6)" });
  });
  it("15 m and taller: no row in the table, so nothing is decided", () => {
    expect(matchedRef(lodge(20, 15))).toEqual([]);
    const rec = recommend(lodge(20, 18), RULES);
    expect(rec.systems.every((s) => s.status === "not_decided")).toBe(true);
    expect(rec.confidence).toBe("review");
    expect(rec.checks.some((c) => c.text.startsWith("No row in the NBC table for A-1 at 18 m height, 20 rooms"))).toBe(true);
  });
  it("asks for the rooms when they are missing", () => {
    const rec = recommend(lodge(null), RULES);
    expect(rec.rule).toBeNull();
    expect(rec.checks.some((c) => c.level === "review" && c.text.includes("number of rooms"))).toBe(true);
  });
});

describe("private dwellings (A-2)", () => {
  it("everything is not required at any height", () => {
    for (const h of [6, 20, null]) {
      const rec = recommend({ groupCode: "A", subdivision: "A-2", heightM: h }, RULES);
      expect(rec.rule?.subdivision).toBe("A-2");
      expect(rec.systems.every((s) => s.status === "not_required")).toBe(true);
      expect(rec.figures.every((f) => f.status === "not_required")).toBe(true);
    }
  });
  it("still asks the owner to check Note 3 on the occupancy heading", () => {
    const rec = recommend({ groupCode: "A", subdivision: "A-2", heightM: 7, supply: "LT", setbacks: { front: 3 } }, RULES);
    expect(rec.checks.filter((c) => c.level === "review").map((c) => c.text)).toEqual(["This row of the NBC table refers to Note 3. Owner to check it for this building."]);
    expect(rec.confidence).toBe("review");
  });
});

describe("unknown or incomplete occupancy", () => {
  it("group without rules (G industrial) is not decided with a clear check", () => {
    const rec = recommend({ groupCode: "G", subdivision: "G-2", heightM: 9, supply: "LT" }, RULES);
    expect(rec.rule).toBeNull();
    expect(rec.ruleIds).toEqual([]);
    expect(rec.systems.every((s) => s.status === "not_decided")).toBe(true);
    expect(rec.figures.every((f) => f.status === "not_decided")).toBe(true);
    expect(rec.checks[0]).toEqual({ level: "review", text: "No NBC rule loaded for Group G (Industrial) yet. Owner to decide the systems." });
    expect(rec.confidence).toBe("review");
  });
  it("unknown group code", () => {
    const rec = recommend({ groupCode: "Z", subdivision: null, heightM: 9 }, RULES);
    expect(rec.checks[0].text).toBe("No NBC rule loaded for Group Z yet. Owner to decide the systems.");
  });
  it("A-5 hotels are not loaded yet", () => {
    expect(recommend({ groupCode: "A", subdivision: "A-5", heightM: 9 }, RULES).checks[0].text).toContain("No NBC rule loaded for A-5 Hotels yet");
  });
  it("no group chosen", () => {
    expect(recommend({ groupCode: null, subdivision: null, heightM: 9 }, RULES).checks[0].text).toContain("Occupancy group not chosen");
  });
  it("inactive rules are ignored", () => {
    const off = RULES.map((r) => ({ ...r, active: r.sourceRef?.endsWith("(c)(2)") ? false : r.active }));
    expect(matchRules(apt(22), off).matched).toEqual([]);
  });
  it("two overlapping rows are flagged and the first is shown", () => {
    const dup = [...RULES, { ...byRef("(c)(2)"), id: 99, condition: "Copy", sortOrder: 999 }];
    const rec = recommend(apt(22), dup);
    expect(rec.ruleIds).toEqual([6, 99]);
    expect(rec.rule?.id).toBe(6);
    expect(rec.checks.some((c) => c.text.startsWith("More than one NBC row matches"))).toBe(true);
  });
});

describe("owner checks come only from facts", () => {
  it("height exactly on a band edge", () => {
    expect(recommend(apt(15), RULES).checks.map((c) => c.text)).toContain("Height is exactly on a band edge (15 m). Confirm the measurement, since the rule changes here.");
    expect(recommend(apt(35), RULES).checks.some((c) => c.text.includes("band edge (35 m)"))).toBe(true);
  });
  it("height close to a band edge", () => {
    expect(recommend(apt(14.8), RULES).checks.some((c) => c.text === "Height 14.8 m is within 0.5 m of the 15 m band edge. Confirm the measurement.")).toBe(true);
    expect(recommend(apt(22), RULES).checks.some((c) => c.text.includes("band edge"))).toBe(false);
  });
  it("basement, HT supply, setbacks", () => {
    const t = recommend(apt(22, { basements: 2, supply: "HT", setbacks: { front: 9, left: 3.5 } }), RULES).checks.map((c) => c.text);
    expect(t).toContain("Basement present (2). NBC has separate basement requirements that are not loaded yet. Owner to confirm.");
    expect(t).toContain("HT power supply. Confirm the transformer and substation protection with the owner.");
    expect(t).toContain("Smallest setback is 3.5 m (left). Is fire tender access possible? Confirm with the owner.");
  });
  it("setback check level is the owner's own figure and only then a review", () => {
    const below = recommend(apt(22, { setbacks: { front: 4 } }), RULES, { setbackCheckM: 6 }).checks;
    expect(below).toContainEqual({ level: "review", text: "Smallest setback is 4 m (front), below your check level of 6 m. Is fire tender access possible? Confirm with the owner." });
    const above = recommend(apt(22, { setbacks: { front: 8 } }), RULES, { setbackCheckM: 6 }).checks;
    expect(above.some((c) => c.text.includes("setback"))).toBe(false);
  });
  it("clear only when one row matched, no notes and no review checks", () => {
    const rules = [{ ...byRef("(c)(2)"), requirements: { ...parseRequirements(byRef("(c)(2)").requirements), notes: {} } }];
    expect(recommend(apt(22, { supply: "LT", setbacks: { front: 9 } }), rules).confidence).toBe("clear");
    expect(recommend(apt(22, { supply: "HT", setbacks: { front: 9 } }), rules).confidence).toBe("review");
    expect(recommend(apt(22, { supply: "LT", setbacks: { front: 9 } }), RULES).confidence).toBe("review");
  });
});

describe("owner decision and quotation plan", () => {
  it("defaults to the recommendation and records changes", () => {
    const rec = recommend(apt(22), RULES);
    const d = finalDecision(rec, { autoDetection: "R", downComer: "NR" });
    expect(d.systems.autoDetection).toBe("R");
    expect(d.changed.sort()).toEqual(["autoDetection", "downComer"]);
  });
  it("cannot approve with undecided systems unless every one is set", () => {
    const rec = recommend({ groupCode: "G", subdivision: "G-2", heightM: 9 }, RULES);
    expect(() => finalDecision(rec)).toThrow(/Decide fire extinguishers/);
    const all = Object.fromEntries(rec.systems.map((s) => [s.key, "R" as const]));
    expect(finalDecision(rec, all).changed).toHaveLength(8);
  });
  it("groups systems that share a template; free-text lines for the rest", () => {
    const plan = quotationPlan(["extinguisher", "manualAlarm", "autoDetection", "wetRiser", "pumps"], { extinguisher: 3, manualAlarm: 7, autoDetection: 7 });
    expect(plan).toEqual([
      { templateId: 3, keys: ["extinguisher"] }, { templateId: 7, keys: ["manualAlarm", "autoDetection"] },
      { templateId: null, keys: ["wetRiser"] }, { templateId: null, keys: ["pumps"] },
    ]);
  });
  it("reads the template mapping setting safely", () => {
    expect(parseSystemTemplates({ extinguisher: "4", sprinkler: 0, bogus: 3, pumps: 9 })).toEqual({ extinguisher: 4, pumps: 9 });
    expect(parseSystemTemplates(null)).toEqual({});
  });
});

describe("helpers", () => {
  it("notes", () => {
    expect(noteNumbers("Note 12 & Note 13")).toEqual(["12", "13"]);
    expect(notesText(["4", "9"])).toBe("Note 4 and Note 9");
    expect(notesText(["1", "2", "3"])).toBe("Note 1, Note 2 and Note 3");
  });
  it("band text", () => {
    expect(bandText(byRef("(c)(2)"))).toBe("Height 15 m and above, up to 35 m");
    expect(bandText(byRef("(a)(1)(ii)"))).toBe("Height less than 15 m · Rooms more than 15, up to 30");
    expect(bandText(byRef("A-2 (b)"))).toBe("Any height and size");
  });
  it("reads what the team types", () => {
    expect(parseQuantity("1.5 lakh")).toBe(150000);
    expect(parseQuantity("1,50,000")).toBe(150000);
    expect(parseQuantity("2 crore")).toBe(2e7);
    expect(parseQuantity("12k")).toBe(12000);
    expect(parseQuantity(" 72.5 ")).toBe(72.5);
    expect(parseQuantity("abc")).toBeNull();
    expect(parseQuantity("")).toBeNull();
  });
  it("converts feet and square feet", () => {
    expect(toMetric(50, "ft")).toBe(15.24);
    expect(toMetric(150000, "sqft")).toBe(13935.46);
    expect(toMetric(22, "m")).toBe(22);
  });
});

describe("snapshot comparison", () => {
  it("ignores key order and the owner's decision", async () => {
    const { sameRecommendation } = await import("@/lib/nbc");
    const rec = recommend(apt(22), RULES);
    const reordered = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(rec).reverse())));
    expect(sameRecommendation({ ...reordered, final: { systems: {}, changed: [] } }, rec)).toBe(true);
    expect(sameRecommendation(recommend(apt(40), RULES), rec)).toBe(false);
  });
});

// ---------------------------------------------------------------- state fire rules (build-docs/features/state-fire-rules.md)
// TEST FIXTURE ONLY: an invented "TN" row to exercise the layer. It is not the TN Fire Act and is never seeded.
const nbcC2 = byRef("A-3/A-4 (c)(2)");
const TN_ROW: NbcRuleLike = {
  ...nbcC2, id: 900, edition: "TN Fire Act", state: "Tamil Nadu", sourceRef: "TEST FIXTURE, not the TN Fire Act",
  requirements: { ...parseRequirements(nbcC2.requirements), wetRiser: "R", downComer: "NR", ugTankL: 100000 },
};
const WITH_TN = [...RULES, TN_ROW];
const tn = (heightM: number | null, extra: Partial<SurveyFacts> = {}) => apt(heightM, { state: "Tamil Nadu", ...extra });

describe("state-fire-rules", () => {
  it("AC1: a TN survey shows the TN rules next to NBC and flags where they differ", () => {
    const rec = recommend(tn(22), WITH_TN);
    expect(rec.state?.label).toBe("TN Fire Act");
    expect(rec.state?.rec.rule?.id).toBe(900);
    expect(rec.state?.differs.sort()).toEqual(["downComer", "wetRiser"]);
    expect(rec.checks.some((c) => c.level === "review" && c.text.includes("NBC and TN Fire Act differ on"))).toBe(true);
    expect(rec.confidence).toBe("review");
  });
  it("AC1: owner picks: differing systems have no default and approval needs a choice for each", () => {
    const rec = recommend(tn(22), WITH_TN);
    const d = defaultDecision(rec);
    expect(d.wetRiser).toBeUndefined();
    expect(d.downComer).toBeUndefined();
    expect(d.extinguisher).toBe("R"); // both agree
    expect(fullyDecided(rec)).toBe(false);
    expect(() => finalDecision(rec)).toThrow(/wet riser/i);
    const final = finalDecision(rec, { wetRiser: "R", downComer: "R" });
    expect(final.systems.wetRiser).toBe("R");
    expect(final.changed.sort()).toEqual(["downComer", "wetRiser"]);
  });
  it("AC2: figures are not merged: NBC figures stay NBC's, TN figures stay in the TN layer", () => {
    const plain = recommend(apt(22), RULES);
    const rec = recommend(tn(22), WITH_TN);
    expect(rec.figures).toEqual(plain.figures);
    expect(rec.state?.rec.figures.find((f) => f.key === "ugTankL")?.value).toBe(100000);
    expect(figureText(rec.state!.rec.figures.find((f) => f.key === "ugTankL")!, "TN Fire Act")).toBe("1,00,000 litre");
  });
  it("AC3: a Karnataka survey ignores Tamil Nadu rows", () => {
    expect(recommend(apt(22, { state: "Karnataka" }), WITH_TN)).toEqual(recommend(apt(22), RULES));
  });
  it("AC4: with no TN rows loaded, a TN survey gives today's NBC result plus an info check", () => {
    const plain = recommend(apt(22), RULES), rec = recommend(tn(22), RULES);
    expect({ ...rec, checks: rec.checks.slice(0, -1) }).toEqual(plain);
    expect(rec.checks.at(-1)).toEqual({ level: "info", text: "No TN Fire Act rules loaded yet. NBC only: check the TN Fire Act by hand." });
    expect(rec.confidence).toBe(plain.confidence);
  });
  it("AC4: TN rows for another group only: NBC result plus an info note", () => {
    const rec = recommend({ groupCode: "A", subdivision: "A-4", heightM: 22, state: "Tamil Nadu" }, [...RULES, { ...TN_ROW, groupCode: "G", subdivision: "G-1" }]);
    expect(rec.state).toBeUndefined();
    expect(rec.checks.at(-1)).toEqual({ level: "info", text: "No TN Fire Act rules loaded for Group A (Residential). NBC only." });
  });
  it("AC4: an inactive TN row is ignored", () => {
    expect(recommend(tn(22), [...RULES, { ...TN_ROW, active: false }])).toEqual(recommend(tn(22), RULES)); // same as no TN rows at all
  });
  it("NBC undecided but TN decides: the TN answer is the default", () => {
    // a lodge 16 m tall has no NBC row (see "15 m and taller" above); give TN a row for it
    const tnLodge: NbcRuleLike = { ...TN_ROW, subdivision: "A-1", minHeightM: 15, minInclusive: true, maxHeightM: null, minRooms: null, maxRooms: null };
    const rec = recommend({ ...lodge(20, 16), state: "Tamil Nadu" }, [...RULES, tnLodge]);
    expect(rec.systems.every((s) => s.status === "not_decided")).toBe(true);
    expect(rec.state?.differs).toEqual([]);
    expect(defaultDecision(rec)).toEqual(defaultDecision(rec.state!.rec));
    expect(fullyDecided(rec)).toBe(true);
  });
  it("TN layer messages name the TN source, and site-fact checks are not repeated", () => {
    const rec = recommend(tn(50, { basements: 1, supply: "HT" }), WITH_TN);
    expect(rec.checks.filter((c) => c.text.startsWith("Basement present"))).toHaveLength(1);
    expect(rec.checks.some((c) => c.text === "No row in the TN Fire Act table for A-4 at 50 m height. Owner to decide the systems.")).toBe(true);
    expect(systemStatusLabel("required_note", ["4"], "TN Fire Act")).toBe("Required (check TN Fire Act Note 4)");
  });
  it("AC6: an old snapshot without the state layer still reads and decides as before", () => {
    const old = JSON.parse(JSON.stringify(recommend(apt(22), RULES)));
    delete old.state;
    const rec = parseRecommendation(old)!;
    expect(rec.state).toBeUndefined();
    expect(defaultDecision(rec)).toEqual(defaultDecision(recommend(apt(22), RULES)));
    expect(fullyDecided(rec)).toBe(true);
  });
});

// ---------------------------------------------------------------- written conditions (build-docs/features/tn-fire-rules-draft.md, section 7)
// TEST FIXTURE ONLY: the wording copies TNFRS p. 6 (A-3/A-4 below 15 m), but the row is built here for the test.
const COND_ROW: NbcRuleLike = {
  ...TN_ROW, id: 901, edition: "TNFRS", subdivision: "A-3/A-4", minHeightM: null, minInclusive: false, maxHeightM: 15, maxInclusive: false,
  sourceRef: "TEST FIXTURE",
  requirements: {
    extinguisher: "R", hoseReel: "R", wetRiser: "NR", downComer: "NR", yardHydrant: "NR", sprinkler: "R", manualAlarm: "NR", autoDetection: "NR",
    ugTankL: null, terraceTankL: 5000, pumpUgLpm: null, pumpTerraceLpm: null, notes: {},
    printed: { terraceTankL: "(a). 5,000 liters (or) (b).10000 liters if the basement is sprinklered." },
    conds: { sprinkler: "Only for basement area, if the area is more than 200 sq.mts.", pumpTerraceLpm: "450 LPM, or 900 LPM if the basement area is sprinklered" },
  },
};

describe("written conditions on a rule (TNFRS style)", () => {
  const rec = recommend(tn(10), [...RULES, COND_ROW]);
  const layer = rec.state!.rec;
  const s = (k: string) => layer.systems.find((x) => x.key === k)!;
  const f = (k: string) => layer.figures.find((x) => x.key === k)!;
  it("a required system with a condition is 'check', labelled with the source and the words", () => {
    expect(s("sprinkler").status).toBe("required_note");
    expect(s("sprinkler").cond).toBe("Only for basement area, if the area is more than 200 sq.mts.");
    expect(systemStatusLabel("required_note", s("sprinkler").notes, "TNFRS", s("sprinkler").cond))
      .toBe("Required (check TNFRS: Only for basement area, if the area is more than 200 sq.mts.)");
    expect(s("extinguisher").status).toBe("required");
  });
  it("a figure with no value but a condition is 'see', a value keeps its printed text", () => {
    expect(f("pumpTerraceLpm").status).toBe("see_note");
    expect(figureText(f("pumpTerraceLpm"), "TNFRS")).toBe("See TNFRS: 450 LPM, or 900 LPM if the basement area is sprinklered");
    expect(figureText(f("terraceTankL"), "TNFRS")).toBe("5,000 litre");
    expect(f("terraceTankL").printed).toContain("10000 liters if the basement is sprinklered");
  });
  it("conditional items become one owner check naming them; the state layer has no NBC column notes", () => {
    expect(layer.checks).toContainEqual({ level: "review", text: "In the TNFRS rules, automatic sprinkler system, pump at terrace tank level depend on a condition shown under each. Owner to check for this building." });
    expect(layer.systems.every((x) => x.columnNote === null)).toBe(true);
    expect(rec.systems.some((x) => x.columnNote)).toBe(true); // NBC keeps them
  });
  it("NBC labels without a condition are unchanged", () => {
    expect(systemStatusLabel("required_note", ["4"])).toBe("Required (check NBC Note 4)");
    expect(systemStatusLabel("required_note", ["4"], "NBC", null)).toBe("Required (check NBC Note 4)");
  });
  it("conditions survive the JSON column and old rows without them read as none", () => {
    expect(parseRequirements(JSON.parse(JSON.stringify(COND_ROW.requirements))).conds?.sprinkler).toBe("Only for basement area, if the area is more than 200 sq.mts.");
    expect(parseRequirements({ extinguisher: "R" }).conds).toBeUndefined();
  });
});
