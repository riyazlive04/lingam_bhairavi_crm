import { describe, expect, it } from "vitest";
import {
  checkCounts, composeExtType, excelSerialToIso, groupBySite, matchHeader, parseExtinguisherSheets, parseSheetDate, planExtinguisherImport,
  registerCheckLine, remarkText, rowsAsSheet, sheetDate, splitExtType, REGISTER_CHECK_ITEM,
} from "@/lib/amc-extinguishers";

describe("parseSheetDate", () => {
  it("reads day-first dates in the sheet styles", () => {
    expect(parseSheetDate("12-06-2026")).toBe("2026-06-12");
    expect(parseSheetDate("14.11.2026")).toBe("2026-11-14");
    expect(parseSheetDate("1.2.2027")).toBe("2027-02-01");
    expect(parseSheetDate("5/7/26")).toBe("2026-07-05");
    expect(parseSheetDate(" 11 - 06 - 2029 ")).toBe("2029-06-11");
    expect(parseSheetDate("12-Jun-2026")).toBe("2026-06-12");
    expect(parseSheetDate("3 Sept 2026")).toBe("2026-09-03");
  });
  it("reads Excel dates: serial numbers and the ISO text the Excel reader gives", () => {
    expect(excelSerialToIso(46185)).toBe("2026-06-12");
    expect(parseSheetDate(46185)).toBe("2026-06-12");
    expect(parseSheetDate("46185")).toBe("2026-06-12");
    expect(parseSheetDate("2026-06-12")).toBe("2026-06-12");
    expect(parseSheetDate("2026-06-12T00:00:00.000Z")).toBe("2026-06-12");
  });
  it("leaves anything else blank instead of failing", () => {
    for (const v of ["", "N/A", "31-02-2026", "13-13-2026", "abc", null, undefined, 7, "12-06"]) expect(parseSheetDate(v as string)).toBeNull();
  });
  it("prints back in the sheet style", () => {
    expect(sheetDate("2026-11-14", ".")).toBe("14.11.2026");
    expect(sheetDate("2026-06-12")).toBe("12-06-2026");
    expect(sheetDate(null)).toBe("");
  });
});

describe("type and capacity", () => {
  it("keeps the refill tracker's combined label and splits it back", () => {
    expect(composeExtType("ABC", "6 KG")).toBe("ABC 6 KG");
    expect(composeExtType("", "")).toBe("Extinguisher");
    expect(splitExtType("ABC 6 KG", "6 KG")).toEqual({ type: "ABC", capacity: "6 KG" });
    expect(splitExtType("CO2 4.5 Kg", null)).toEqual({ type: "CO2", capacity: "4.5 Kg" });
    expect(splitExtType("Foam 9 L", null)).toEqual({ type: "Foam", capacity: "9 L" });
    expect(splitExtType("Clean Agent", null)).toEqual({ type: "Clean Agent", capacity: "" });
    expect(splitExtType("Extinguisher", "50 LTRS")).toEqual({ type: "", capacity: "50 LTRS" });
  });
});

describe("matchHeader", () => {
  it("matches the customer's headings and common variants", () => {
    expect(matchHeader("Sl. No.")).toBe("slNo");
    expect(matchHeader("FE Cylinder Sl. No")).toBe("cylinderNo");
    expect(matchHeader("Department Location")).toBe("location");
    expect(matchHeader("FE Type")).toBe("feType");
    expect(matchHeader("F/E Capacity")).toBe("capacity");
    expect(matchHeader("Refilling Date")).toBe("refillDate");
    expect(matchHeader("Next Refilling Due Date")).toBe("nextRefillDue");
    expect(matchHeader("Next HP Test Due Date")).toBe("hptDue");
    expect(matchHeader("Remarks")).toBe("remarks");
    expect(matchHeader("Site")).toBe("site");
    expect(matchHeader("Cylinder ID")).toBe("cylinderNo");
    expect(matchHeader("HPT Due On")).toBe("hptDue");
    expect(matchHeader("Security Office")).toBeNull();
  });
});

const SAMPLE = [
  ["AIR WORKS INDIA ENGINEERING PVT. LTD.", null, null, null, null, null, null, null, null],
  ["FIRE EXTINGUISHERS MONTHLY REPORT"],
  ["LOCATION - HANGER - 1", null, null, null, null, null, null, "Service On: 14.11.2026\nService Due on: 11.12.2026"],
  ["Sl. No.", "FE Cylinder Sl. No", "Department Location", "FE Type", "F/E Capacity", "Refilling Date", "Next Refilling Due Date", "Next HP Test Due Date", "Remarks"],
  [1, "H1/01", "Security Office", "ABC", "6 KG", "12-06-2026", "11-06-2027", "11-06-2029", null],
  [2, "H1/02", "Store", "CO2", "4.5 KG", "12.06.2026", "11.6.2027", null, "Missing"],
  [3, null, null, null, null, null, null, null, null],
  ["LOCATION - TRAINING"],
  ["Sl. No.", "FE Cylinder Sl. No", "Department Location", "FE Type", "F/E Capacity", "Refilling Date", "Next Refilling Due Date", "Next HP Test Due Date", "Remarks"],
  [1, "TR/01", "Class room", "Clean Agent", "2 KG", 46185, null, null, null],
  [2, null, "Spares", "M.Foam", "9 LTRS", null, null, null, null],
];

describe("parseExtinguisherSheets", () => {
  it("reads the customer's monthly report as it is, site from the LOCATION line, several sites in one sheet", () => {
    const r = parseExtinguisherSheets([{ name: "Sheet1", rows: SAMPLE }]);
    expect(r.rows.map((x) => [x.site, x.cylinderNo])).toEqual([["HANGER - 1", "H1/01"], ["HANGER - 1", "H1/02"], ["TRAINING", "TR/01"], ["TRAINING", ""]]);
    expect(r.rows[0]).toMatchObject({ location: "Security Office", feType: "ABC", capacity: "6 KG", refillDate: "2026-06-12", nextRefillDue: "2027-06-11", hptDue: "2029-06-11" });
    expect(r.rows[1]).toMatchObject({ refillDate: "2026-06-12", nextRefillDue: "2027-06-11", hptDue: null, remarks: "Missing" });
    expect(r.rows[2].refillDate).toBe("2026-06-12");
    expect(r.columns.cylinderNo).toBe("FE Cylinder Sl. No");
    expect(r.sheetsWithoutHeader).toEqual([]);
  });

  it("uses a Site column first, then the sheet name", () => {
    const withSite = parseExtinguisherSheets([{ name: "List", rows: [["Site", "FE Cylinder Sl. No", "Department Location", "FE Type", "F/E Capacity"], ["GAM", "GAM/01", "Gate", "DCP", "9 KG"]] }]);
    expect(withSite.rows[0].site).toBe("GAM");
    const byName = parseExtinguisherSheets([{ name: "Warehouse", rows: [["FE Cylinder Sl. No", "Department Location", "FE Type", "F/E Capacity"], ["WA-01", "Dock", "ABC", "6 KG"]] }]);
    expect(byName.rows[0].site).toBe("Warehouse");
    const generic = parseExtinguisherSheets([{ name: "Sheet2", rows: [["FE Cylinder Sl. No", "Department Location", "FE Type", "F/E Capacity"], ["X/1", "Dock", "ABC", "6 KG"]] }]);
    expect(generic.rows[0].site).toBe("Main");
  });

  it("takes rows of plain text from a photo or PDF reader the same way", () => {
    const rows = SAMPLE.map((r) => r.map((c) => (c == null ? "" : String(c))));
    const r = parseExtinguisherSheets([rowsAsSheet("photo", rows)]);
    expect(r.rows).toHaveLength(4);
    expect(r.rows[2].refillDate).toBe("2026-06-12");
  });

  it("follows the user's column choice and can leave a column out", () => {
    const rows = [["Tag", "Area", "Kind", "Size", "Done on"], ["T1", "Gate", "ABC", "6 KG", "01-01-2026"]];
    const auto = parseExtinguisherSheets([{ name: "Sheet1", rows }]);
    expect(auto.rows).toHaveLength(0); // only Area and Size are known names
    const chosen = parseExtinguisherSheets([{ name: "Sheet1", rows }], { cylinderNo: "Tag", feType: "Kind", refillDate: "Done on", location: "" });
    expect(chosen.rows[0]).toMatchObject({ cylinderNo: "T1", feType: "ABC", capacity: "6 KG", refillDate: "2026-01-01", location: "" });
  });

  it("reads the LBE master list layout too", () => {
    const r = parseExtinguisherSheets([{ name: "Sheet1", rows: [
      ["FIRE EXTINGUISHER MASTER LIST"],
      ["Ex. No.", "Type", "Capacity", "Location", "Last Refill Date", "Next Refill Date", "Remark"],
      ["1", "ABC (S.P)", "6 kg", "Reception", "12.06.2026", "11.06.2027", "Good"],
      ["2", "DCP (Outer catridge Trolley type)", "25 kg", "Yard", null, null, null],
    ] }]);
    expect(r.rows[0]).toMatchObject({ cylinderNo: "1", feType: "ABC (S.P)", capacity: "6 kg", location: "Reception", refillDate: "2026-06-12", nextRefillDue: "2027-06-11", remarks: "Good" });
    expect(r.rows[1].feType).toBe("DCP (Outer catridge Trolley type)");
  });

  it("reports sheets with no heading row and never flags data", () => {
    const r = parseExtinguisherSheets([{ name: "Notes", rows: [["hello"], ["world"]] }]);
    expect(r.rows).toEqual([]);
    expect(r.sheetsWithoutHeader).toEqual(["Notes"]);
  });
});

describe("planExtinguisherImport", () => {
  it("updates the same site and cylinder number, matches spares by location, type and capacity, adds the rest", () => {
    const parsed = parseExtinguisherSheets([{ name: "Sheet1", rows: SAMPLE }]).rows;
    const plan = planExtinguisherImport(parsed, [
      { id: 10, site: "Hanger - 1", serialNo: "h1/01", location: "Old", extType: "ABC 6 KG", capacity: "6 KG" },
      { id: 11, site: "Training", serialNo: null, location: "Spares", extType: "M.Foam 9 LTRS", capacity: "9 LTRS" },
    ]);
    expect(plan.rows.map((r) => [r.cylinderNo, r.action, r.id ?? null])).toEqual([["H1/01", "update", 10], ["H1/02", "new", null], ["TR/01", "new", null], ["", "update", 11]]);
    expect(plan.counts).toEqual({ new: 2, update: 2 });
    expect(plan.sites).toEqual([{ site: "HANGER - 1", count: 2 }, { site: "TRAINING", count: 2 }]);
  });
});

describe("grouping and check summary", () => {
  it("groups by site in first-seen order and sorts units", () => {
    const g = groupBySite([
      { id: 3, site: "Training", sortOrder: 3 }, { id: 1, site: "Hanger 1", sortOrder: 1 }, { id: 2, site: "hanger 1 ", sortOrder: 2 }, { id: 4, site: null, sortOrder: 0 },
    ]);
    expect(g.map((x) => [x.site, x.items.map((i) => i.id)])).toEqual([["Main", [4]], ["Hanger 1", [1, 2]], ["Training", [3]]]);
  });

  it("counts results and writes one checklist line for the visit", () => {
    const checks = [{ assetId: 1, result: "ok" }, { assetId: 2, result: "missing" }, { assetId: 3, result: "refill_due" }, { assetId: 4, result: "weird" }];
    expect(checkCounts(checks)).toMatchObject({ ok: 1, missing: 1, refill_due: 1, other: 1, total: 4, issues: 3 });
    const line = registerCheckLine(checks, [{ id: 1, serialNo: "H1/01", location: null }, { id: 2, serialNo: "H1/02", location: null }, { id: 3, serialNo: null, location: "Store" }], 10);
    expect(line.item).toBe(REGISTER_CHECK_ITEM);
    expect(line.ok).toBe(false);
    expect(line.remark).toBe("4 of 10 checked, 1 OK; 1 missing (H1/02); 1 refill due (Store); 1 other");
    expect(registerCheckLine([{ assetId: 1, result: "ok" }], [], 1).ok).toBe(true);
  });

  it("remarks column shows the issue and the remark", () => {
    expect(remarkText("ok", "")).toBe("");
    expect(remarkText("ok", "Shifted to gate")).toBe("Shifted to gate");
    expect(remarkText("missing", "")).toBe("Missing");
    expect(remarkText("missing", "Missing since Oct")).toBe("Missing since Oct");
    expect(remarkText("damaged", "Hose cut")).toBe("Damaged: Hose cut");
  });
});

describe("replanVisitDates (editing a contract)", () => {
  it("plans only from today on and skips dates kept by done visits", async () => {
    const { replanVisitDates, scheduleVisits } = await import("@/lib/amc");
    const all = scheduleVisits("2026-01-01", "2026-12-31", 4);
    expect(replanVisitDates("2026-01-01", "2026-12-31", 4, "2026-06-01")).toEqual(all.filter((d) => d >= "2026-06-01"));
    expect(replanVisitDates("2026-01-01", "2026-12-31", 4, "2026-01-01", [all[1]])).toEqual(all.filter((d) => d !== all[1]));
    expect(replanVisitDates("2026-01-01", "2026-12-31", 0, "2026-01-01")).toEqual([]);
  });
});

describe("AMC access for the extinguisher register and contract edits", () => {
  it("owner, sales and coordinator keep the register and edit contracts; engineers record checks only", async () => {
    const { amcAccess } = await import("@/app/(app)/amc/_lib/access");
    expect(amcAccess("admin")).toMatchObject({ register: true, edit: true, write: true });
    expect(amcAccess("sales")).toMatchObject({ register: true, edit: true });
    expect(amcAccess("coordinator")).toMatchObject({ register: true, edit: true, write: false, manage: false });
    expect(amcAccess("engineer")).toMatchObject({ register: false, edit: false, write: true });
    expect(amcAccess("accounts")).toMatchObject({ register: false, edit: false });
  });
});
