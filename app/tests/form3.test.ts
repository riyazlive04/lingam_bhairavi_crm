import { describe, expect, it } from "vitest";
import {
  DEFAULT_DIVISION, FORM3_KEYS, FORM3_ROWS, answerKey, form3Overrides, form3Values, onlyForm3, prefillForm3, systemDecision, withoutForm3,
  type Form3Input,
} from "@/lib/form3";
import type { NbcSystemKey, RecFigure, RecSystem, Recommendation } from "@/lib/nbc";

/** The rows of TN Fire & Rescue Services Appendix III, in the order printed on the client's filled sample. */
const SAMPLE_ROWS = [
  ["1.", "Premises Number and Name of the building"],
  ["2.", "Occupants"], ["", "a. Name of Firm or company or Business factory"], ["", "b. Name of the Proprietor / Owner"], ["", "c. Name of the contract"],
  ["3.", "Description of"], ["", "a. Nature of Business, trade or process"], ["", "b. Commodities and quantities applied for"],
  ["", "c. Position of storages in relation to number of rooms, floor area, etc"],
  ["", "d. Commodities already licensed together with quantities (by Municipality, State or Central Govt) State license Number"],
  ["", "e. Trade, business or commodities applied for disapproved with reasons if any"],
  ["4.", "Building"], ["", "a. Construction features (Fire resistance of the building in hours)"],
  ["", "(i) General: Low fire risk-cement concrete or Brick-walled"], ["", "(ii) Particulars: Number of storey and basement if any"],
  ["", "Walls"], ["", "Emergency Doors"], ["", "Windows (barred etc.,)"], ["", "Varandhas or Balconies"], ["", "Floors (attics, mezzanine floors, list etc.,)"],
  ["", "Ceiling"], ["", "Roof (or terrace)"], ["", "Number of staircase and position enclosed or open"],
  ["", "b. Other occupations within immediate 20/ all-round the proposed building"],
  ["5.", "Observation"], ["", "(i) Width of Road/Street Lane"], ["", "(ii) Accessibility for Fire engines"], ["", "(iii) Nearest Fire hydrant"], ["", "(iv) Bounded on"],
  ["", "North"], ["", "South"], ["", "East"], ["", "West"],
  ["6.", "Nearest means of communication"], ["", "(i) Telephone"], ["", "(ii) Street Fire Alarm"], ["", "(iii) Fire Station"], ["", "(iv) Police choke or station / Telephone No."],
  ["7.", "Installed Fire fighting equipments, if any"],
  ["8.", "Fire Detection"], ["", "(i) Fire detecting and alarm systems, if any"], ["", "(ii) Watchman, if any"],
  ["9.", "Water supply, other sources, if any"],
];

const sys = (key: NbcSystemKey, status: RecSystem["status"]): RecSystem => ({ key, label: key, status, notes: [], columnNote: null });
const fig = (key: RecFigure["key"], value: number | null, status: RecFigure["status"] = value == null ? "not_required" : "value"): RecFigure =>
  ({ key, label: key, unit: "litre", status, value, printed: null, notes: [] });

function rec(systems: RecSystem[], figures: RecFigure[] = [], extra: Partial<Recommendation> = {}): Recommendation {
  return { edition: "NBC 2016", ruleIds: [1], rule: null, occupancyNotes: [], systems, figures, checks: [], confidence: "clear", ...extra };
}

const base: Form3Input = {
  survey: {
    projectName: "M/s Sample Textiles, Unit 2", siteAddress: "Plot 14, SIPCOT Phase II, Hosur 635109", state: "Tamil Nadu",
    groupCode: "G", subdivision: "G-2", heightM: 9.5, floorsAbove: 1, basements: 0, builtUpAreaSqm: 2400, plotAreaSqm: 6000,
    answers: { approachRoadM: 12, notes: "Cotton stored in bales" },
  },
  customer: { name: "Sample Textiles Pvt Ltd", contactPerson: "R. Kumar", address: "Old address", city: "Hosur", state: "Tamil Nadu" },
  lead: null,
  rec: rec(
    [sys("extinguisher", "required"), sys("hoseReel", "required"), sys("wetRiser", "not_required"), sys("downComer", "not_required"),
      sys("yardHydrant", "required_note"), sys("sprinkler", "not_required"), sys("manualAlarm", "required"), sys("autoDetection", "not_decided")],
    [fig("ugTankL", 100000), fig("terraceTankL", 10000), fig("pumpUgLpm", 2280), fig("pumpTerraceLpm", null)],
  ),
};

describe("Form 3 rows", () => {
  it("has every row of the client's form, in the same order and wording", () => {
    expect(FORM3_ROWS.map((r) => [r.sno ?? "", r.label])).toEqual(SAMPLE_ROWS);
  });
  it("gives each answer row a distinct key, and every key except the addressee is on the form", () => {
    const keys = FORM3_ROWS.flatMap((r) => (r.key ? [r.key] : []));
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys, "division"].sort()).toEqual([...FORM3_KEYS].sort());
  });
});

describe("prefillForm3", () => {
  const v = prefillForm3(base);

  it("fills what the CRM knows from the survey and the customer", () => {
    expect(v.premises).toBe("M/s Sample Textiles, Unit 2, Plot 14, SIPCOT Phase II, Hosur 635109");
    expect(v.firmName).toBe("Sample Textiles Pvt Ltd");
    expect(v.ownerName).toBe("R. Kumar");
    expect(v.natureOfBusiness).toMatch(/^G-2 .+\(Group G, Industrial\)$/);
    expect(v.storeysBasements).toBe("1 floor above ground, no basement, height 9.5 m, built-up area 2,400 m²");
    expect(v.roadWidth).toBe("12 m");
    expect(v.installedEquipment).toBe("As recommended: Fire extinguishers, First-aid hose reel, Yard hydrant, fire pump 2,280 litre/min");
    expect(v.detectionAlarm).toBe("Yes: Manually operated electric fire alarm");
    expect(v.waterSupply).toBe("Underground static water tank 1,00,000 litres; terrace tank 10,000 litres");
    expect(v.division).toBe(DEFAULT_DIVISION);
  });

  it("leaves what only the building's papers know empty, never undefined", () => {
    for (const k of ["contractName", "commodities", "walls", "emergencyDoors", "roof", "staircases", "boundNorth", "fireStation", "watchman"] as const) {
      expect(v[k]).toBe("");
    }
    for (const k of FORM3_KEYS) expect(typeof v[k]).toBe("string");
  });

  it("uses the owner's final decision over the recommendation", () => {
    const approved = { ...base.rec!, final: { systems: { extinguisher: "R", hoseReel: "NR", yardHydrant: "NR", sprinkler: "R", manualAlarm: "NR", autoDetection: "NR" } as const } };
    const a = prefillForm3({ ...base, rec: approved });
    expect(a.installedEquipment).toBe("As approved: Fire extinguishers, Automatic sprinkler system, fire pump 2,280 litre/min");
    expect(a.detectionAlarm).toBe("No");
  });

  it("takes a system from the state rules when NBC has no answer", () => {
    const withState = rec([sys("autoDetection", "not_decided")], [], {
      state: { name: "Tamil Nadu", label: "TNFRS", differs: [], rec: rec([sys("autoDetection", "required")], [fig("ugTankL", 50000)]) },
    });
    expect(systemDecision(withState, "autoDetection")).toBe("R");
    const a = prefillForm3({ ...base, rec: withState });
    expect(a.detectionAlarm).toBe("Yes: Automatic detection and alarm");
    expect(a.waterSupply).toBe("Underground static water tank 50,000 litres");
  });

  it("falls back to the lead and the customer's address, and copes with a bare survey", () => {
    const a = prefillForm3({
      survey: { ...base.survey, siteAddress: null, heightM: null, floorsAbove: null, builtUpAreaSqm: null, groupCode: null, subdivision: null, answers: {} },
      customer: null, lead: { name: "Priya", company: "Lakshmi Lodge", city: "Hosur" }, rec: null,
    });
    expect(a.premises).toBe("M/s Sample Textiles, Unit 2");
    expect(a.firmName).toBe("Lakshmi Lodge");
    expect(a.ownerName).toBe("Priya");
    expect(a.natureOfBusiness).toBe("");
    expect(a.storeysBasements).toBe("");
    expect(a.installedEquipment).toBe("");
    expect(a.detectionAlarm).toBe("");
    expect(a.roadWidth).toBe("");
  });
});

describe("saved answers", () => {
  const prefill = prefillForm3(base);

  it("keeps only rows that differ from the prefill, trimmed, including a cleared prefilled row", () => {
    const o = form3Overrides({ ...prefill, walls: "  Solid brick walls ", roadWidth: "", firmName: prefill.firmName }, prefill);
    expect(o).toEqual({ [answerKey("walls")]: "Solid brick walls", [answerKey("roadWidth")]: "" });
  });

  it("prints saved rows over the prefill and reports which were typed", () => {
    const { values, saved } = form3Values(prefill, { [answerKey("walls")]: "Solid brick walls", [answerKey("roadWidth")]: "", notes: "x" });
    expect(values.walls).toBe("Solid brick walls");
    expect(values.roadWidth).toBe("");
    expect(values.firmName).toBe(prefill.firmName);
    expect([...saved].sort()).toEqual(["roadWidth", "walls"]);
  });

  it("separates Form 3 rows from the survey's own answers", () => {
    const answers = { approachRoadM: 12, notes: "n", [answerKey("walls")]: "Brick" };
    expect(withoutForm3(answers)).toEqual({ approachRoadM: 12, notes: "n" });
    expect(onlyForm3(answers)).toEqual({ [answerKey("walls")]: "Brick" });
    expect(withoutForm3(null)).toEqual({});
  });
});
