/**
 * v10 master BOQ (client meeting 26 Dec 2026): parsing the client's master Excel (header variants, categories, sections,
 * sub-rows), planning the import (archive, never delete), filling rates from master prices, and category sheets.
 */
import { describe, expect, it } from "vitest";
import {
  categoryForSection, categoryForSheet, classifyHeader, groupIntoSheets, masterCodeAllocator, masterRatesFor, parseMasterSheets, parseMoney,
  planMasterImport, type ExistingItem, type SheetGrid,
} from "@/lib/master-boq";

describe("categories and headers", () => {
  it("maps sheet names to categories and skips SUMMARY", () => {
    expect(categoryForSheet("PUMP")).toBe("pump");
    expect(categoryForSheet("Pump House")).toBe("pump");
    expect(categoryForSheet("HYDRANT")).toBe("hydrant");
    expect(categoryForSheet("SPRINKLER ")).toBe("sprinkler");
    expect(categoryForSheet("Fire Alarm")).toBe("fas");
    expect(categoryForSheet("PA SYSTEM")).toBe("pa");
    expect(categoryForSheet("Fire Signages")).toBe("sign");
    expect(categoryForSheet("EXTINGUISHERS")).toBe("ext");
    expect(categoryForSheet("SUMMARY")).toBeNull();
    expect(categoryForSheet("Sheet3")).toBeNull();
  });

  it("reads header variations", () => {
    expect(classifyHeader("S.NO")).toBe("sno");
    expect(classifyHeader("Sl. No.")).toBe("sno");
    expect(classifyHeader("MATERIAL DESCRIPTION")).toBe("description");
    expect(classifyHeader("Particulars")).toBe("description");
    expect(classifyHeader("MAKE")).toBe("make");
    expect(classifyHeader("Brand")).toBe("make");
    expect(classifyHeader("UNIT")).toBe("unit");
    expect(classifyHeader("UOM")).toBe("unit");
    expect(classifyHeader("TOTAL QTY")).toBe("qty");
    expect(classifyHeader("Supplier Price")).toBe("supplier");
    expect(classifyHeader("Purchase Rate")).toBe("supplier");
    expect(classifyHeader("Customer Price")).toBe("customer");
    expect(classifyHeader("Selling Rate")).toBe("customer");
    expect(classifyHeader("SUPPLY RATE")).toBe("supply");
    expect(classifyHeader("ERECTION RATE")).toBe("erection");
    expect(classifyHeader("Installation Rate")).toBe("erection");
    expect(classifyHeader("SUPPLY AMOUNT")).toBeNull();
    expect(classifyHeader("ERECTION AMOUNT")).toBeNull();
    expect(classifyHeader("Item Code")).toBe("code");
  });

  it("parses money in Indian formats", () => {
    expect(parseMoney("₹ 1,23,456.50")).toBe(123456.5);
    expect(parseMoney("Rs. 450/-")).toBe(450);
    expect(parseMoney(1200)).toBe(1200);
    expect(parseMoney("-")).toBeNull();
    expect(parseMoney("on request")).toBeNull();
    expect(parseMoney(null)).toBeNull();
  });
});

describe("parseMasterSheets", () => {
  it("reads the client layout: two-row SUPPLY / ERECTION header, sections, sub-rows, totals skipped", () => {
    const hydrant: SheetGrid = {
      name: "HYDRANT",
      grid: [
        ["BILL OF MATERIAL FOR FIRE HYDRANT SYSTEM", null, null, null, null, null, null, null, null],
        ["S.NO", "MATERIAL DESCRIPTION", "MAKE", "UNIT", "TOTAL QTY", "SUPPLY", null, "ERECTION", null],
        [null, null, null, null, null, "RATE", "AMOUNT", "RATE", "AMOUNT"],
        ["A", "PIPES AND FITTINGS", null, null, null, null, null, null, null],
        [1, "M.S. Pipe heavy class (IS 1239) with fittings", null, null, null, null, null, null, null],
        ["a", "150 mm dia", "Tata", "Rmt", 10, 2100, 21000, 450, 4500],
        ["b", "100 mm dia", "Tata", "Rmt", 20, "1,450.00", 29000, 350, 7000],
        [2, "Landing valve single headed 63 mm", "Newage", "Nos", 4, 5200, 20800, 600, 2400],
        [null, "TOTAL", null, null, null, null, 70800, null, 13900],
      ],
    };
    const summary: SheetGrid = { name: "SUMMARY", grid: [["S.NO", "DESCRIPTION", "SUPPLY AMOUNT"], ["A", "Pump house", 100]] };
    const r = parseMasterSheets([summary, hydrant]);
    expect(r.sheets.find((s) => s.name === "SUMMARY")?.category).toBeNull();
    expect(r.rows).toHaveLength(3);
    const [p150, p100, lv] = r.rows;
    expect(p150).toMatchObject({ category: "hydrant", make: "Tata", uom: "Rmt", customerPrice: 2100, supplierPrice: null, erectionRate: 450, groupName: "PIPES AND FITTINGS", sort: 1 });
    expect(p150.description).toBe("M.S. Pipe heavy class (IS 1239) with fittings - 150 mm dia");
    expect(p100.customerPrice).toBe(1450);
    expect(lv.description).toBe("Landing valve single headed 63 mm");
    // only the supply rate is there: it is taken as the customer price, and the missing supplier price is reported
    expect(r.warnings.some((w) => /no supplier price/i.test(w))).toBe(true);
  });

  it("reads explicit supplier and customer price columns and one variant per pump size", () => {
    const pump: SheetGrid = {
      name: "Pump House",
      grid: [
        ["Sl No", "Item Code", "Description", "Brand", "UOM", "Supplier Price", "Customer Price", "Erection Rate"],
        [1, "", "Main hydrant pump 2280 LPM at 70 MWC", "Kirloskar", "Nos", 180000, 240000, 15000],
        [2, "", "Main hydrant pump 1680 LPM at 70 MWC", "Kirloskar", "Nos", 150000, 205000, 15000],
        [3, "P-JOCKEY", "Jockey pump 180 LPM", "Kirloskar", "Nos", "45,000", "62,000", ""],
        [4, "", "Main hydrant pump 2280 LPM at 70 MWC", "kirloskar", "Nos", 1, 2, 3],
      ],
    };
    const r = parseMasterSheets([pump]);
    expect(r.rows.map((x) => x.description)).toEqual(["Main hydrant pump 2280 LPM at 70 MWC", "Main hydrant pump 1680 LPM at 70 MWC", "Jockey pump 180 LPM"]);
    expect(r.rows[0]).toMatchObject({ category: "pump", supplierPrice: 180000, customerPrice: 240000, erectionRate: 15000, code: null });
    expect(r.rows[2]).toMatchObject({ code: "P-JOCKEY", supplierPrice: 45000, customerPrice: 62000, erectionRate: null });
    expect(r.warnings.some((w) => /row 5: same description and make/.test(w))).toBe(true);
    expect(r.sheets[0].columns).toEqual(expect.arrayContaining(["supplier price", "customer price", "erection rate"]));
  });

  it("warns when a category sheet has no header and when no items are found", () => {
    const r = parseMasterSheets([{ name: "SPRINKLER", grid: [["just a note"], ["another"]] }]);
    expect(r.rows).toHaveLength(0);
    expect(r.warnings.join(" ")).toMatch(/no header row/i);
    expect(r.warnings.join(" ")).toMatch(/No items were found/);
  });
});

const item = (o: Partial<ExistingItem> & { id: number; code: string; name: string }): ExistingItem => ({
  description: null, make: null, boqCategory: null, active: true, supplierPrice: null, customerPrice: null, erectionRate: 0, ...o,
});

describe("planMasterImport", () => {
  const rows = parseMasterSheets([{
    name: "PUMP", grid: [
      ["S.NO", "MATERIAL DESCRIPTION", "MAKE", "UNIT", "SUPPLIER PRICE", "CUSTOMER PRICE"],
      [1, "Main hydrant pump 2280 LPM", "Kirloskar", "Nos", 100, 150],
      [2, "Jockey pump 180 LPM", "Kirloskar", "Nos", 40, 60],
      [3, "Diesel pump 2280 LPM", null, "Nos", 300, 400],
    ],
  }]).rows;
  const existing = [
    item({ id: 1, code: "MB-PUMP-001", name: "Main hydrant pump 2280 LPM", make: "Kirloskar", boqCategory: "pump", customerPrice: 140, supplierPrice: 100 }),
    item({ id: 2, code: "MB-PUMP-002", name: "Old pump 999 LPM", boqCategory: "pump" }),
    item({ id: 3, code: "MB-HYD-001", name: "Hydrant valve", boqCategory: "hydrant" }),
    item({ id: 4, code: "EXT-ABC6", name: "ABC 6 kg extinguisher" }),
    item({ id: 5, code: "X1", name: "Jockey pump 180 LPM", make: "Kirloskar", active: false }),
  ];

  it("updates matches, creates new rows, and archives only old master items of the imported categories", () => {
    const plan = planMasterImport(existing, rows, true);
    expect(plan.updates.map((u) => [u.id, u.priceChanged, u.reactivated])).toEqual([[1, true, false], [5, true, true]]);
    expect(plan.creates.map((c) => c.description)).toEqual(["Diesel pump 2280 LPM"]);
    // the hydrant item (other category) and the non-master extinguisher stay
    expect(plan.archives.map((a) => a.id)).toEqual([2]);
  });

  it("archives nothing without replace", () => {
    expect(planMasterImport(existing, rows, false).archives).toEqual([]);
  });

  it("allocates free item codes per category", () => {
    const next = masterCodeAllocator(["MB-PUMP-001", "MB-PUMP-003"]);
    expect([next("pump"), next("pump"), next("pump"), next("hydrant")]).toEqual(["MB-PUMP-002", "MB-PUMP-004", "MB-PUMP-005", "MB-HYDRANT-001"]);
  });
});

describe("masterRatesFor", () => {
  it("fills only empty rates from the master prices", () => {
    const items = new Map([[7, { id: 7, supplierPrice: 100, customerPrice: 150, erectionRate: 20 }], [8, { id: 8, supplierPrice: null, customerPrice: null, erectionRate: 0 }]]);
    const out = masterRatesFor([
      { id: 1, itemId: 7, supplyRate: 0, costRate: 0, erectionRate: 0 },
      { id: 2, itemId: 7, supplyRate: 175, costRate: 0, erectionRate: 30 }, // Sales already priced: kept
      { id: 3, itemId: 8, supplyRate: 0, costRate: 0, erectionRate: 0 },   // no master price: nothing
      { id: 4, itemId: null, supplyRate: 0, costRate: 0, erectionRate: 0 },
    ], items);
    expect(out).toEqual([
      { id: 1, supplyRate: 150, costRate: 100, costSource: "list", erectionRate: 20 },
      { id: 2, costRate: 100, costSource: "list" },
    ]);
  });
});

describe("category sheets", () => {
  it("groups lines by category in A to I order with totals, other items last, qty 0 left out", () => {
    const sheets = groupIntoSheets([
      { description: "Valve", make: null, uom: "Nos", qty: 2, supplyRate: 100, erectionRate: 10, category: "hydrant" },
      { description: "Pump", make: "K", uom: "Nos", qty: 1, supplyRate: 1000, erectionRate: 50, category: "pump" },
      { description: "Misc", make: null, uom: "LS", qty: 1, supplyRate: 5, erectionRate: 0, category: null },
      { description: "Zero", make: null, uom: "Nos", qty: 0, supplyRate: 5, erectionRate: 0, category: "pump" },
    ]);
    expect(sheets.map((s) => [s.sheet, s.letter, s.lines.length, s.supplyTotal, s.erectionTotal])).toEqual([
      ["PUMP", "A", 1, 1000, 50], ["HYDRANT", "B", 1, 200, 20], ["OTHER", "J", 1, 5, 0],
    ]);
  });

  it("finds the category of a line from its section", () => {
    expect(categoryForSection("A - Pump house")).toBe("pump");
    expect(categoryForSection("Sprinkler system")).toBe("sprinkler");
    expect(categoryForSection("A - Pumps And Accessories", new Map([["a - pumps and accessories", "pump" as const]]))).toBe("pump");
    expect(categoryForSection(null)).toBeNull();
  });
});
