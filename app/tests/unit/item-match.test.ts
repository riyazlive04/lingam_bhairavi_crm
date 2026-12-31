import { describe, expect, it } from "vitest";
import { autoPick, groupFromSection, itemNameFromLine, likelyItemForLine, lineHeading, normaliseText, similarItems, suggestItemsForText, tokens, type MatchItem } from "@/lib/item-match";
import { MASTER_BOQ_TEMPLATES } from "@/db/seed-data/master-boq";
import { SEED_ITEMS } from "@/db/seed-data/items";

const ITEMS: MatchItem[] = SEED_ITEMS.map((s, i) => ({ id: i + 1, code: s.code, name: s.name, groupName: s.groupName, size: s.size, make: s.make, uom: s.uom }));
const best = (text: string) => suggestItemsForText(text, ITEMS, 5);

describe("normalising text", () => {
  it("reads every way of writing a pipe size as one token", () => {
    for (const s of ["150 mm", "150mm dia", "150 NB", "150NB", '6"', "6 inch"]) expect(normaliseText(s)).toBe("150nb");
    expect(normaliseText('1" Ball valve')).toBe("25nb ball valve");
    expect(normaliseText("4.5 Kgs")).toBe("4.5kg");
  });
  it("drops work words and folds plurals and spellings", () => {
    expect(tokens("Supply, installation and testing of MS pipes")).toEqual(["ms", "pipe"]);
    expect(tokens("Mild Steel piping")).toEqual(["ms", "pipe"]);
    expect(tokens("Carbon-di-oxide extinguishers")).toEqual(["co2", "extinguisher"]);
  });
  it("finds the heading of a Master BOQ line, ignoring IS: numbers", () => {
    expect(lineHeading("MAIN HYDRANT PUMP: Supply, Installation ...")).toBe("MAIN HYDRANT PUMP");
    expect(lineHeading("MS PIPES AS PER IS:3589/1239 Heavy Class: 100 NB")).toBe("MS PIPES AS PER IS:3589/1239 Heavy Class");
  });
});

describe("suggesting items for Master BOQ lines", () => {
  it("matches pipes, valves, sprinklers and extinguishers by name and size", () => {
    expect(best("MS PIPES AS PER IS:3589/1239 Heavy Class: 100 NB")[0].item.name).toBe("Pipe MS 100NB");
    expect(best("Foot valve with matching flanges - 150 NB")[0].item.name).toBe("Foot Valve 150NB");
    expect(best("Instrumentation Arrangement: 25 mm dia air release valve")[0].item.name).toBe("Air Release valve 25NB");
    expect(best("Supply & Fixing of 1\" Ball valve")[0].item.name).toBe("Ball Valve 25NB");
    expect(best("ABC dry powder type fire extinguisher of 6 Kgs. Capacity")[0].item.name).toMatch(/^Fire Extinguisher ABC 6 Kg/);
  });
  it("never prefers a different size", () => {
    const s = best("MS PIPES AS PER IS:3589/1239 Heavy Class: 80 NB");
    expect(s[0].item.size).toBe("80NB");
    expect(s.every((x) => x.item.size == null || x.item.size === "80NB" || x.score < 0.5)).toBe(true);
  });
  it("pre-selects only a clear winner", () => {
    expect(autoPick(best("Foot valve with matching flanges - 150 NB"))?.item.name).toBe("Foot Valve 150NB");
    // two makes of the same extinguisher tie: a person picks the make
    expect(autoPick(best("ABC dry powder type fire extinguisher of 6 Kgs. Capacity"))).toBeNull();
    // painting of pipes is not a pipe
    expect(autoPick(best("Painting of the aboveground MS pipes / valves with one coat of metal primer"))).toBeNull();
    // an inlet with a butterfly valve is not a butterfly valve
    expect(autoPick(best("4Way fire brigade inlet for Ring main filling with 100 NB Butterfly valve."))).toBeNull();
  });
  it("finds something for most Master BOQ lines and pre-selects only some", () => {
    const lines = MASTER_BOQ_TEMPLATES.flatMap((t) => t.lines);
    const withAny = lines.filter((l) => best(l.description).length > 0).length;
    const picked = lines.filter((l) => autoPick(best(l.description))).length;
    expect(withAny / lines.length).toBeGreaterThan(0.6);
    expect(picked).toBeGreaterThan(10);
    expect(picked).toBeLessThan(withAny);
  });
});

describe("making an item from a line", () => {
  it("uses a short title-cased heading and the section as the group", () => {
    expect(itemNameFromLine("MAIN HYDRANT PUMP: Supply, Installation, Testing")).toBe("Main Hydrant Pump");
    expect(itemNameFromLine("Foot valve with matching flanges - 150 NB")).toBe("Foot valve with matching flanges - 150 NB");
    expect(groupFromSection("A - Pumps And Accessories")).toBe("Pumps And Accessories");
    expect(groupFromSection(null)).toBe("General");
  });
});

describe("similar item warning", () => {
  const list: MatchItem[] = [
    { id: 1, code: "HV-1", name: "Single Hydrant Valve", groupName: "Hydrant Valve", size: "63mm", make: "Newage", uom: "Nos" },
    { id: 2, code: "HV-2", name: "Double Hydrant Valve", groupName: "Hydrant Valve", size: "63mm", make: null, uom: "Nos" },
    { id: 3, code: "P-1", name: "Pipe MS 100NB", groupName: "Pipe MS", size: "100NB", make: null, uom: "Mtr" },
  ];
  it("warns on the same name in another order or with a typo", () => {
    expect(similarItems({ name: "Hydrant valve single", size: "63 mm" }, list).map((s) => s.item.id)).toEqual([1]);
    expect(similarItems({ name: "Single Hydrent Valve" }, list)[0]).toMatchObject({ item: { id: 1 }, reason: "Very similar name" });
    expect(similarItems({ name: "MS Pipe", size: "100 NB" }, list)[0]).toMatchObject({ item: { id: 3 }, reason: "Same name and size" });
  });
  it("does not warn for another size, another make or the item itself", () => {
    expect(similarItems({ name: "Pipe MS", size: "150NB" }, list)).toEqual([]);
    expect(similarItems({ name: "Single Hydrant Valve", make: "Kartar" }, list)).toEqual([]);
    expect(similarItems({ name: "Single Hydrant Valve" }, list, 1)).toEqual([]);
  });
});

describe("the item a typed quotation line most likely means (stock hint, v10)", () => {
  const pick = (text: string) => likelyItemForLine(text, ITEMS)?.code ?? null;
  it("takes an item code / part number written in the line", () => {
    expect(pick("Supply of pipe as per drawing, part no. HS-PMS-150")).toBe("HS-PMS-150");
    expect(pick("hs-pgi-50 (as per customer PO)")).toBe("HS-PGI-50");
  });
  it("takes the exact item name, case and spacing ignored", () => {
    expect(pick("pipe  ms 100nb")).toBe("HS-PMS-100");
    expect(pick("Elbow GI 80NB\nwith fixing clamps")).toBe("HS-EGI-80");
  });
  it("takes a clear best match and nothing when it is unclear", () => {
    expect(pick("MS pipe 150 mm dia heavy class")).toBe("HS-PMS-150");
    expect(pick("Pipe")).toBeNull(); // every pipe fits: no single item
    expect(pick("Civil work for pump room foundation")).toBeNull();
    expect(pick("ab")).toBeNull();
    expect(likelyItemForLine("Pipe MS 100NB", [])).toBeNull();
  });
});

describe("stock hint matches name the item early in the line", () => {
  const pick = (text: string) => likelyItemForLine(text, ITEMS)?.code ?? null;
  it("keeps the right item for long Master BOQ lines", () => {
    expect(pick("Foot valve with matching flanges - 150 NB")).toBe("HS-FV-150");
    expect(pick("Instrumentation Arrangement: 25 mm dia air release valve")).toBe("HS-ARV-25");
    expect(pick("MS Piping: Supply, Erection, Testing and Commissioning of MS pipes (heavy class 'C') confirming to IS: 1239, 150 mm dia")).toBe("HS-PMS-150");
  });
  it("does not take an accessory or a part mentioned later for the line", () => {
    expect(pick("Supply, fixing, testing and commissioning of Y Stainer as per detailed specifications complete companion flange, nuts, gaskets, bolts etc complete as required.:")).toBeNull();
    expect(pick("Air Vessel Tank: Supply, Installation, Testing and Commissioning of Air vessel tank, fabricated out of 3mm thick MS sheet, size 300 mm dia & 1200 mm height complete with 25 mm air release valve, pressure gauge")).toBeNull();
  });
});
