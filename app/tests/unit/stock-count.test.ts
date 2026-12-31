/** Physical stock count import: header variants, row skipping, units, matching and the movement rule (pure functions). */
import { describe, expect, it } from "vitest";
import {
  countMovement, countUom, descKey, detectCountHeader, indexCountItems, makeKey, matchCountRow, parseCountGrid, parseCountSheets,
  resolveCountTarget, type CountItem, type CountRow,
} from "@/lib/stock-count";

const item = (id: number, name: string, extra: Partial<CountItem> = {}): CountItem =>
  ({ id, code: `T-${id}`, name, description: null, make: null, size: null, uom: "Nos", active: true, ...extra });

describe("stock count parsing", () => {
  it("skips the title row and reads the S.No / Item Description / Make / Stock Qty / UOM layout", () => {
    const grid = [
      ["STOCK DETAILS TEST MONTH", null, null, null, null],
      ["S.No.", "Item Description", "Make", " Stock Qty", " UOM"],
      [1, "Widget ABC 1KG CAPACITY", "ACME", 8, "NOS"],
      [2, "Widget hose", null, "12", "MTRS (APPROXIMATE)"],
      [3, "Bracket", null, 42, "NOS"],
      [null, null, null, null, null],
      [null, "Total", null, 62, null],
    ];
    const warnings: string[] = [];
    const { rows, info } = parseCountGrid("Sheet A", grid, warnings);
    expect(rows).toEqual([
      { sheet: "Sheet A", rowNo: 3, code: null, description: "Widget ABC 1KG CAPACITY", make: "ACME", qty: 8, uom: "Nos" },
      { sheet: "Sheet A", rowNo: 4, code: null, description: "Widget hose", make: null, qty: 12, uom: "Mtr" },
      { sheet: "Sheet A", rowNo: 5, code: null, description: "Bracket", make: null, qty: 42, uom: "Nos" },
    ]);
    expect(info.columns.join(" ")).toContain("Quantity: Stock Qty");
    expect(warnings).toEqual([]);
  });

  it("reads other header words: Particulars, Brand, Closing Stock, Unit, Item Code", () => {
    const grid = [
      ["Godown count", null],
      [],
      ["Sl No", "Item Code", "Particulars", "Brand", "Opening Qty", "Closing Stock", "Unit"],
      [1, "W-1", "Gadget", "(Brandy)", 5, 3, "KGS"],
    ];
    const head = detectCountHeader(grid);
    expect(head).toEqual({ headerRow: 2, columns: { sno: 0, code: 1, description: 2, make: 3, qty: 5, uom: 6 } });
    const { rows } = parseCountGrid("S", grid);
    expect(rows[0]).toMatchObject({ code: "W-1", description: "Gadget", make: "Brandy", qty: 3, uom: "Kg" });
    expect(detectCountHeader([["Description", "Qty"]])?.columns).toEqual({ description: 0, qty: 1 });
  });

  it("warns about rows without a quantity or with a negative one, and reports sheets without a header", () => {
    const warnings: string[] = [];
    const { rows } = parseCountGrid("S", [["Description", "Qty"], ["Gadget", null], ["Gizmo", -2], ["Doohickey", "3 Nos"], [null, 4]], warnings);
    expect(rows.map((r) => [r.description, r.qty])).toEqual([["Doohickey", 3]]);
    expect(warnings).toHaveLength(3);
    const all = parseCountSheets([{ name: "Notes", grid: [["just text"]] }]);
    expect(all.rows).toEqual([]);
    expect(all.sheets[0].note).toMatch(/No Description and Quantity header/);
    expect(all.warnings[0]).toMatch(/No stock rows/);
  });

  it("normalises units", () => {
    expect(["NOS", "Nos.", "PCS", "MTRS", "Rmt", "KGS", "ROLLS", "Roll", "SET", "Box", "Length", "POCKET", "", "LS"].map(countUom))
      .toEqual(["Nos", "Nos", "Pcs", "Mtr", "Rmt", "Kg", "Roll", "Roll", "Set", "Box", "Length", "Pocket", "Nos", "LS"]);
  });
});

describe("stock count matching", () => {
  const list = [
    item(1, "Widget ABC 6KG", { make: "Acme" }),
    item(2, "Widget ABC 6KG", { make: "Bolt Co" }),
    item(3, "Plain bracket"),
    item(4, "Twin hose"), item(5, "Twin hose"),
    item(6, "Gadget", { size: "25 mm", make: "Acme" }),
    item(7, "Old gizmo", { active: false }), item(8, "Old gizmo"),
    item(9, "Tagged part", { make: "Acme", code: "TP-9" }),
  ];
  const idx = indexCountItems(list);
  const m = (description: string, make: string | null = null, code: string | null = null) => matchCountRow({ description, make, code }, idx);

  it("normalises descriptions and makes", () => {
    expect(descKey("New cylinderWATER MIST 6 KG")).toBe(descKey("new cylinder water mist 6kg"));
    expect(descKey("1.5 sq.mm")).toBe("1.5sqmm");
    expect(makeKey(" (Honey Well)")).toBe("honeywell");
  });

  it("matches by code, then description and make, then a unique description", () => {
    expect(m("anything", null, "tp-9")).toMatchObject({ status: "matched", itemId: 9, via: "code" });
    expect(m("widget abc 6 kg", "ACME")).toMatchObject({ status: "matched", itemId: 1, via: "description_make" });
    expect(m("Plain  Bracket")).toMatchObject({ status: "matched", itemId: 3, via: "description", makeDiffers: false });
    expect(m("Gadget 25mm")).toMatchObject({ status: "matched", itemId: 6 });
    // only one item has the description: matched, the different make is flagged
    expect(m("Gadget 25 mm", "Other")).toMatchObject({ status: "matched", itemId: 6, makeDiffers: true });
    // an inactive duplicate does not make the active item ambiguous
    expect(m("Old gizmo")).toMatchObject({ status: "matched", itemId: 8 });
  });

  it("reports ambiguous and new rows", () => {
    expect(m("Twin hose")).toEqual({ status: "ambiguous", candidates: [4, 5] });
    expect(m("Widget ABC 6KG")).toEqual({ status: "ambiguous", candidates: [1, 2] });
    expect(m("Widget ABC 6KG", "Zed")).toEqual({ status: "ambiguous", candidates: [1, 2] });
    expect(m("Something else")).toEqual({ status: "new" });
  });

  it("follows only choices that fit the match", () => {
    const row: CountRow = { sheet: "S", rowNo: 3, code: null, description: "Twin hose", make: null, qty: 2, uom: "Nos" };
    const amb = { status: "ambiguous" as const, candidates: [4, 5] };
    expect(resolveCountTarget(row, amb, 5, true)).toEqual({ kind: "item", itemId: 5 });
    expect(resolveCountTarget(row, amb, 3, true).kind).toBe("skip");
    expect(resolveCountTarget(row, { status: "new" }, "create", true).kind).toBe("new");
    expect(resolveCountTarget(row, { status: "new" }, "create", false).kind).toBe("skip");
    expect(resolveCountTarget(row, { status: "matched", itemId: 3, via: "description", makeDiffers: false }, 9, true)).toEqual({ kind: "item", itemId: 3 });
    expect(resolveCountTarget(row, { status: "matched", itemId: 3, via: "description", makeDiffers: false }, "skip", true).kind).toBe("skip");
  });

  it("posts the difference: opening stock for an item that never moved, an adjustment otherwise, nothing when equal", () => {
    expect(countMovement({ itemId: 1, counted: 8, onHand: 0, hasMovements: false })).toEqual({ itemId: 1, qty: 8, type: "opening" });
    expect(countMovement({ itemId: 1, counted: 8, onHand: 10, hasMovements: true })).toEqual({ itemId: 1, qty: -2, type: "adjust" });
    expect(countMovement({ itemId: 1, counted: 0.3, onHand: 0.1 + 0.2, hasMovements: true })).toBeNull();
    expect(countMovement({ itemId: 1, counted: 0, onHand: 0, hasMovements: false })).toBeNull();
  });
});
