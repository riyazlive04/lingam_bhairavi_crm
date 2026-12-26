/** v8 cash bill and fire fighting training report: pure helpers, access area and navigation. */
import { describe, expect, it } from "vitest";
import {
  CASH_BILL_DEFAULT_PAYMENT_NOTE, cashBillParty, cashBillWords, isCashBill, parseCashBillSettings, priceCashBill,
} from "@/lib/cash-bill";
import {
  TRAINING_DEFAULTS, cleanAttendees, linesToList, parseAttendeeGrid, parseTrainingSections, trainingSectionsFromForm,
} from "@/lib/training-report";
import { areaForPath, canOpen, canWriteArea, moduleForPath } from "@/lib/rbac";
import { NAV } from "@/components/nav";
import { dmy } from "@/components/print-format";

describe("cash bill helpers", () => {
  it("prices lines without GST and totals the quantity", () => {
    const p = priceCashBill([
      { itemId: 1, description: "ABC 6 kg refilling", qty: 2, unit: "Nos", rate: 450 },
      { itemId: null, description: "CO2 4.5 kg refilling", qty: 1, unit: "Nos", rate: 1250.555 },
    ]);
    expect(p.lines.map((l) => l.amount)).toEqual([900, 1250.56]);
    expect(p.totalQty).toBe(3);
    expect(p.total).toBe(2150.56);
  });

  it("writes the total in words to match the total", () => {
    expect(cashBillWords(2150.56)).toBe("Two Thousand One Hundred Fifty Rupees and Fifty Six Paise only");
    expect(cashBillWords(1200)).toBe("One Thousand Two Hundred Rupees only");
    expect(cashBillWords(125000)).toBe("One Lakh Twenty Five Thousand Rupees only");
  });

  it("payment note defaults and trims", () => {
    expect(parseCashBillSettings(undefined).paymentNote).toBe(CASH_BILL_DEFAULT_PAYMENT_NOTE);
    expect(parseCashBillSettings({ paymentNote: "  " }).paymentNote).toBe(CASH_BILL_DEFAULT_PAYMENT_NOTE);
    expect(parseCashBillSettings({ paymentNote: " 50% advance " }).paymentNote).toBe("50% advance");
  });

  it("prints the walk-in buyer, else the customer", () => {
    expect(cashBillParty({ walkInName: "Ravi", walkInPhone: "98765" }, { name: "Walk-in", phone: "1" })).toEqual({ name: "Ravi", phone: "98765" });
    expect(cashBillParty({ walkInName: "Ravi", walkInPhone: null }, { name: "Walk-in", phone: "1" })).toEqual({ name: "Ravi", phone: "" });
    expect(cashBillParty({}, { name: "Acme", phone: "044 1234" })).toEqual({ name: "Acme", phone: "044 1234" });
    expect(isCashBill({ billFormat: "cash_bill" })).toBe(true);
    expect(isCashBill({ billFormat: "standard" })).toBe(false);
  });

  it("dates print as dd/mm/yyyy and dd.mm.yyyy", () => {
    expect(dmy("2026-12-05", "/")).toBe("05/12/2026");
    expect(dmy("2026-12-05", ".")).toBe("05.12.2026");
    expect(dmy("2026-12-05")).toBe("05-12-2026");
  });
});

describe("training report sections", () => {
  it("defaults fill missing keys; a cleared section stays empty", () => {
    expect(parseTrainingSections(undefined)).toEqual(TRAINING_DEFAULTS);
    const s = parseTrainingSections({ objective: "", topics: ["Only this"] });
    expect(s.objective).toBe("");
    expect(s.topics).toEqual(["Only this"]);
    expect(s.recommendations).toEqual(TRAINING_DEFAULTS.recommendations);
    expect(TRAINING_DEFAULTS.topics).toHaveLength(8);
    expect(TRAINING_DEFAULTS.practical).toHaveLength(4);
    expect(TRAINING_DEFAULTS.recommendations[0]).toBe("Conduct fire fighting training and mock drills at least once every six months");
  });

  it("one point per line, bullet marks and blank lines dropped", () => {
    expect(linesToList("- First\n\n* Second\n3. Third\n  • Fourth  ")).toEqual(["First", "Second", "Third", "Fourth"]);
  });

  it("reads every section from a form", () => {
    const f = new FormData();
    f.set("sec_objective", " Awareness ");
    f.set("sec_topics", "Fire triangle\nPASS");
    f.set("sec_practical", "");
    const s = trainingSectionsFromForm(f);
    expect(s.objective).toBe("Awareness");
    expect(s.topics).toEqual(["Fire triangle", "PASS"]);
    expect(s.practical).toEqual([]);
    expect(s.conclusion).toBe("");
  });
});

describe("attendee import", () => {
  it("finds the header and maps the columns, ID Number as the phone column", () => {
    const grid = [
      ["List of attendees", null],
      ["S. no", "Emp No", "Name", "Department", "Plant", "ID Number"],
      [1, 1001, "Arun K", "Production", "Plant 1", 9876543210],
      [2, "1002", " Priya  S ", "Stores", "Plant 2", "98765 43211"],
      [3, null, null, null, null, null],
    ];
    const r = parseAttendeeGrid(grid);
    expect("rows" in r && r.rows).toEqual([
      { empNo: "1001", name: "Arun K", department: "Production", plant: "Plant 1", phone: "9876543210" },
      { empNo: "1002", name: "Priya S", department: "Stores", plant: "Plant 2", phone: "98765 43211" },
    ]);
  });

  it("needs a Name column and at least one name", () => {
    expect(parseAttendeeGrid([["Emp No", "Dept"], [1, "X"]])).toHaveProperty("error");
    expect(parseAttendeeGrid([["Name"], [null]])).toHaveProperty("error");
    expect("rows" in parseAttendeeGrid([["Employee Name", "Mobile No"], ["A", "1"]])).toBe(true);
  });

  it("cleans rows to the column sizes and drops rows without a name", () => {
    const out = cleanAttendees([{ name: "x".repeat(300), empNo: 7 }, { name: "  " }, {}]);
    expect(out).toHaveLength(1);
    expect(out[0].name).toHaveLength(160);
    expect(out[0].empNo).toBe("7");
  });
});

describe("access and navigation", () => {
  it("training reports are an area of AMC and service", () => {
    expect(moduleForPath("/training-reports/3/print")).toBe("amc");
    expect(areaForPath("amc", "/training-reports/3")).toBe("training");
    // v10 (client, 26 Dec 2026): the site engineer no longer gets AMC contracts or training reports by default
    expect(canOpen("engineer", "/training-reports")).toBe(false);
    expect(canOpen("coordinator", "/training-reports")).toBe(true);
    expect(canOpen("store", "/training-reports")).toBe(false);
    expect(canWriteArea("sales", "amc", "training")).toBe(true);
    expect(canWriteArea("accounts", "amc", "training")).toBe(false);
    expect(canOpen({ role: "sales", access: { amc: { areas: { training: false } } } }, "/training-reports")).toBe(false);
  });

  it("is in the Service menu", () => {
    const service = NAV.find((g) => g.id === "service")!;
    expect(service.items.map((i) => i.href)).toContain("/training-reports");
  });
});
