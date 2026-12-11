import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { customers, siteSurveys } from "@/db/schema";
import { loadForm3, saveForm3Details } from "@/app/(app)/site-surveys/_lib/form3";
import { DEFAULT_DIVISION, answerKey } from "@/lib/form3";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let sid: number;

beforeAll(async () => {
  t = await freshSeededDb();
  const [c] = await t.db.insert(customers).values({ name: "Sample Textiles Pvt Ltd", contactPerson: "R. Kumar", city: "Hosur" }).returning();
  const [s] = await t.db.insert(siteSurveys).values({
    number: "SS/TEST/F3", projectName: "Weaving shed", siteAddress: "Plot 14, SIPCOT Phase II, Hosur", customerId: c.id,
    groupCode: "G", subdivision: "G-2", floorsAbove: 1, heightM: 9, builtUpAreaSqm: 2400, answers: { approachRoadM: 12, notes: "keep me" },
  }).returning();
  sid = s.id;
});
afterAll(async () => { await t?.close(); });

const answers = async () => (await t.db.select({ a: siteSurveys.answers }).from(siteSurveys).where(eq(siteSurveys.id, sid)))[0].a;

describe("Form 3 details on a site survey", () => {
  it("prefills from the survey and customer before anything is typed", async () => {
    const d = (await loadForm3(t.db, sid))!;
    expect(d.values.firmName).toBe("Sample Textiles Pvt Ltd");
    expect(d.values.ownerName).toBe("R. Kumar");
    expect(d.values.premises).toBe("Weaving shed, Plot 14, SIPCOT Phase II, Hosur");
    expect(d.values.roadWidth).toBe("12 m");
    expect(d.values.division).toBe(DEFAULT_DIVISION);
    expect(d.saved.size).toBe(0);
  });

  it("saves typed rows into answers, keeps the survey's own answers, and reads them back", async () => {
    const d = (await loadForm3(t.db, sid))!;
    const kept = await saveForm3Details(t.db, sid, { ...d.values, walls: "Solid brick walls", emergencyDoors: "5 nos", division: "Krishnagiri Division, Krishnagiri" });
    expect(kept.sort()).toEqual([answerKey("emergencyDoors"), answerKey("walls")]);
    expect(await answers()).toEqual({ approachRoadM: 12, notes: "keep me", [answerKey("walls")]: "Solid brick walls", [answerKey("emergencyDoors")]: "5 nos" });

    const again = (await loadForm3(t.db, sid))!;
    expect(again.values.walls).toBe("Solid brick walls");
    expect(again.values.emergencyDoors).toBe("5 nos");
    expect([...again.saved].sort()).toEqual(["emergencyDoors", "walls"]);
  });

  it("a second save replaces the earlier rows; clearing a prefilled row keeps it blank", async () => {
    const d = (await loadForm3(t.db, sid))!;
    await saveForm3Details(t.db, sid, { ...d.values, walls: "", emergencyDoors: "5 nos", roadWidth: "" });
    const a = await answers();
    expect(a[answerKey("walls")]).toBeUndefined();
    expect(a[answerKey("roadWidth")]).toBe("");
    expect(a.notes).toBe("keep me");
    expect((await loadForm3(t.db, sid))!.values.roadWidth).toBe("");
  });

  it("refuses an unknown survey", async () => {
    await expect(saveForm3Details(t.db, 999999, {})).rejects.toThrow("Site survey not found");
    expect(await loadForm3(t.db, 999999)).toBeNull();
  });
});
