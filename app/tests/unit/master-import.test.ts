/** Masters import: header detection, value checks and the add / update / skip plan. */
import { describe, expect, it } from "vitest";
import { parseMasterGrid, parseSystem, planMasterImport, type ParsedSheet } from "@/lib/master-import";

const sheet = (kind: Parameters<typeof parseMasterGrid>[0], grid: (string | number | null)[][]) => {
  const s = parseMasterGrid(kind, grid);
  if ("error" in s) throw new Error(s.error);
  return s as ParsedSheet;
};

describe("parseMasterGrid", () => {
  it("finds the header under a title row and reads loose column names", () => {
    const s = sheet("customers", [["Customer list"], ["Party Name", "Mobile", "GST No", "Credit Days"], ["Acme Ltd", "98400 1", "33abc", 45]]);
    expect(s.rows[0].values).toMatchObject({ name: "Acme Ltd", phone: "98400 1", gstin: "33ABC", paymentTermsDays: 45 });
  });
  it("reports a missing header", () => {
    expect(parseMasterGrid("items", [["foo", "bar"]])).toHaveProperty("error");
  });
  it("flags bad values per row and skips blank lines", () => {
    const s = sheet("items", [["Item name", "GST %", "List price"], ["Pipe", 17, 10], [null, null, null], ["Valve", "18%", "₹1,250"]]);
    expect(s.rows).toHaveLength(2);
    expect(s.rows[0].problem).toMatch(/GST/);
    expect(s.rows[1].values).toMatchObject({ name: "Valve", gstRate: 18, listPrice: 1250 });
  });
  it("prefers the exact label over an alias when both columns exist", () => {
    const s = sheet("items", [["Description", "Item name"], ["Long text", "Pipe"]]);
    expect(s.rows[0].values.name).toBe("Pipe");
  });
});

describe("parseSystem", () => {
  it("accepts keys, labels and plain words", () => {
    expect(parseSystem("fire_alarm")).toBe("fire_alarm");
    expect(parseSystem("Hydrant & Sprinkler")).toBe("hydrant_sprinkler");
    expect(parseSystem("FAS")).toBe("fire_alarm");
    expect(parseSystem("Extinguisher refilling")).toBe("extinguisher_refill");
    expect(parseSystem("banana")).toBeNull();
  });
});

describe("planMasterImport", () => {
  it("adds, updates only filled cells, and skips ambiguous or repeated rows", () => {
    const s = sheet("customers", [["Customer name", "City", "GSTIN"], ["Acme", "Hosur", null], ["New Co", "Salem", null], ["Twin", "X", null], ["acme ", "Hosur", null]]);
    const plan = planMasterImport("customers", s, {
      customers: [
        { id: 1, name: "ACME", gstin: null, city: "Chennai", phone: "123" },
        { id: 2, name: "Twin", gstin: null }, { id: 3, name: "twin", gstin: null },
      ],
    });
    expect(plan.counts).toEqual({ new: 1, update: 1, same: 0, skipped: 2 });
    const up = plan.rows.find((r) => r.action === "update")!;
    expect(up.id).toBe(1);
    expect(up.changes).toEqual(["name", "city"]);
    expect(up.set).not.toHaveProperty("phone"); // blank cell never clears
    expect(plan.skipped.map((x) => x.reason).join(" ")).toMatch(/share this name[\s\S]*Same name as row 2|Same name as row 2[\s\S]*share this name/);
  });
  it("matches items by code, else by name + size + make, and leaves add-only rows alone", () => {
    const s = sheet("items", [["Item code", "Item name", "Size", "Make", "List price"], ["P1", "Pipe", "100 NB", "Tata", 900], [null, "Valve", "50", "Audco", 400], [null, "Elbow", null, null, 50]]);
    const existing = { items: [
      { id: 7, code: "P1", name: "Pipe", size: "100 NB", make: "Tata", listPrice: 850 },
      { id: 8, code: "V9", name: "valve", size: "50", make: "audco", listPrice: 400 },
    ] };
    const plan = planMasterImport("items", s, existing);
    // matched case-insensitively; the sheet's capitals then tidy the saved name and make
    expect(plan.rows.map((r) => [r.action, r.id ?? null])).toEqual([["update", 7], ["update", 8], ["new", null]]);
    expect(plan.rows[1].changes).toEqual(["name", "make"]);
    const addOnly = planMasterImport("items", s, existing, { addOnly: true });
    expect(addOnly.counts).toMatchObject({ new: 1, update: 0, skipped: 2 });
  });
  it("groups BOQ lines into templates, links items and needs a system for a new template", () => {
    const s = sheet("boq", [
      ["Template name", "System", "Description", "Item code", "Unit"],
      ["Hydrant std", "hydrant", "MS Pipe 100 NB", "P1", "Mtr"],
      ["Hydrant std", null, "Landing valve", null, "Nos"],
      ["No system", null, "Thing", null, null],
      ["Old tpl", null, "Existing line", null, "Set"],
    ]);
    const plan = planMasterImport("boq", s, {
      items: [{ id: 7, code: "P1", name: "Pipe", size: null, make: null }, { id: 9, code: "LV", name: "Landing valve", size: null, make: null }],
      templates: [{ id: 3, name: "Old tpl", lines: [{ id: 30, description: "existing line", section: null, boqRef: null, uom: "Nos", defaultQty: 0, itemId: null }] }],
    });
    expect(plan.newTemplates).toEqual(["Hydrant std"]);
    expect(plan.rows.filter((r) => r.action === "new").map((r) => r.itemId)).toEqual([7, 9]);
    expect(plan.rows.find((r) => r.id === 30)).toMatchObject({ action: "update", changes: ["uom"] });
    expect(plan.skipped[0].reason).toMatch(/System is needed/);
  });
});
