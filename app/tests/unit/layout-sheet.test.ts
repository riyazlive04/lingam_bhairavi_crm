import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYOUT_NOTES, DEFAULT_LAYOUT_TITLE, LEGEND_SYMBOLS, canPrintLayout, drawingNumber, layoutPrintQuery, layoutSettingsFromForm, parseLayoutPrint,
  parseLayoutSheetSettings, printNotes, rotateBy, sheetDate,
} from "@/lib/layout-sheet";

const D = { dwg: "LBE/SS/2026-27/0005-L1", date: "2026-12-17", drawn: "Senthil", checked: "", approved: "Owner" };

describe("layout sheet settings", () => {
  it("unset gives the built-in legend, all shown, and the standard notes", () => {
    const s = parseLayoutSheetSettings(undefined);
    expect(s.legend.map((r) => r.key)).toEqual(LEGEND_SYMBOLS.map((x) => x.key));
    expect(s.legend.every((r) => r.visible)).toBe(true);
    expect(s.notes).toEqual(DEFAULT_LAYOUT_NOTES);
    for (const k of ["butterfly_valve", "hydrant_single", "hydrant_double", "hose_reel", "booster_pump", "pressure_switch"]) expect(s.legend.some((r) => r.key === k)).toBe(true);
  });

  it("keeps the stored order, drops unknown keys and repeats, appends missing symbols, blank names fall back", () => {
    const s = parseLayoutSheetSettings({ legend: [{ key: "hooter", label: "Siren", visible: false }, { key: "nope" }, { key: "hooter" }, { key: "ext_co2", label: "  " }], notes: [] });
    expect(s.legend[0]).toEqual({ key: "hooter", label: "Siren", visible: false });
    expect(s.legend[1]).toEqual({ key: "ext_co2", label: "CO2 extinguisher", visible: true });
    expect(s.legend).toHaveLength(LEGEND_SYMBOLS.length);
    expect(s.notes).toEqual([]);
  });

  it("reads the settings form: order numbers, names, show ticks and notes", () => {
    const f = new FormData();
    f.set("count", "3");
    f.set("key_0", "hydrant_single"); f.set("pos_0", "3"); f.set("label_0", "Hydrant"); f.set("show_0", "on");
    f.set("key_1", "hose_reel"); f.set("pos_1", "1"); f.set("label_1", "");
    f.set("key_2", "bogus"); f.set("pos_2", "0");
    f.set("notes", "One\n\n Two ");
    const s = layoutSettingsFromForm(f);
    expect(s.legend.slice(0, 2)).toEqual([{ key: "hose_reel", label: "Hose reel drum", visible: false }, { key: "hydrant_single", label: "Hydrant", visible: true }]);
    expect(s.notes).toEqual(["One", "Two"]);
  });
});

describe("per-print fields", () => {
  it("defaults, then the page address wins; bad values fall back", () => {
    expect(parseLayoutPrint({}, D)).toEqual({ paper: "a3", rotate: 0, title: DEFAULT_LAYOUT_TITLE, dwg: D.dwg, scale: "NTS", rev: "R0", date: D.date, drawn: "Senthil", checked: "", approved: "Owner", notes: "" });
    const p = parseLayoutPrint({ paper: "a4", rot: "270", date: "17-12-2026", checked: "Ravi", title: "x".repeat(200) }, D);
    expect(p.paper).toBe("a4");
    expect(p.rotate).toBe(270);
    expect(p.date).toBe(D.date);
    expect(p.checked).toBe("Ravi");
    expect(p.title).toHaveLength(80);
    expect(parseLayoutPrint({ rot: "45", paper: "a0" }, D)).toMatchObject({ rotate: 0, paper: "a3" });
  });

  it("the query string reproduces the same print", () => {
    const p = parseLayoutPrint({ paper: "a4", rot: "90", notes: "A\nB", approved: "" }, D);
    const back = parseLayoutPrint(Object.fromEntries(new URLSearchParams(layoutPrintQuery(p))), D);
    expect(back).toEqual(p);
    expect(back.approved).toBe("");
  });

  it("rotation, notes, dates, drawing numbers and file types", () => {
    expect(rotateBy(0, -90)).toBe(270);
    expect(rotateBy(270, 90)).toBe(0);
    expect(printNotes(" a \n\nb\r\n")).toEqual(["a", "b"]);
    expect(sheetDate("2026-12-01")).toBe("01 Dec 2026");
    expect(drawingNumber("LBE/SS/2026-27/0005", 2)).toBe("LBE/SS/2026-27/0005-L2");
    expect(canPrintLayout("image/png")).toBe(true);
    expect(canPrintLayout("application/pdf")).toBe(false);
  });
});
