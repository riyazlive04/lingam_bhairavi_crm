/**
 * v9 pure parts: GSTIN check character, state and PAN; HSN keywords, history match and the item master tick;
 * the GST lookup adapters with a mocked fetch; Mode/Terms of payment; the GST report HSN summary; HSN in the Tally
 * narration.
 */
import { describe, expect, it, vi } from "vitest";
import { checkGstin, gstinCheckChar, isGstinChecksumValid, normalizeGstin } from "@/lib/gstin";
import {
  bestHistoryMatch, descriptionSimilarity, hsnFromKeywords, hsnProblem, isSac, lineHsn, normalizeHsn, saveToItemDefault, suggestFrom,
} from "@/lib/hsn";
import { GST_ADAPTERS, isoDateOf, taxpayerAddress, taxpayerName } from "@/lib/gst-lookup-core";
import { callProvider, testGstLookupKey } from "@/lib/gst-lookup";
import { cleanTerms, daysFromTerms, dueDateFor, isListedTerms, printedTerms, termsFromDays } from "@/lib/payment-terms";
import { hsnSummary } from "@/lib/gst-reports";
import { itemsNarration } from "@/lib/tally/xml";

const VALID = ["33BOAPS0323D1ZM", "33AAACK6751B1ZZ", "29ABHCS0797B1Z5"];

describe("GSTIN check", () => {
  it("accepts the three sample GSTINs and gives their state and PAN", () => {
    for (const g of VALID) expect(isGstinChecksumValid(g), g).toBe(true);
    expect(checkGstin("33BOAPS0323D1ZM")).toEqual({ ok: true, gstin: "33BOAPS0323D1ZM", stateCode: "33", state: "Tamil Nadu", pan: "BOAPS0323D" });
    expect(checkGstin("29ABHCS0797B1Z5")).toMatchObject({ ok: true, stateCode: "29", state: "Karnataka", pan: "ABHCS0797B" });
    expect(checkGstin("33AAACK6751B1ZZ")).toMatchObject({ ok: true, state: "Tamil Nadu", pan: "AAACK6751B" });
  });

  it("works out the check character from the first 14", () => {
    for (const g of VALID) expect(gstinCheckChar(g.slice(0, 14))).toBe(g[14]);
    expect(gstinCheckChar("33ABCDE1234F1")).toBeNull();
    expect(gstinCheckChar("33ABCDE1234F1@")).toBeNull();
  });

  it("catches one mistyped character anywhere", () => {
    const g = "33BOAPS0323D1ZM";
    expect(checkGstin("33BOAPS0323D1ZN")).toMatchObject({ ok: false, problem: expect.stringContaining("should be M") });
    for (let i = 2; i < 12; i++) {
      const c = g[i];
      const swap = /\d/.test(c) ? String((Number(c) + 1) % 10) : c === "Z" ? "A" : String.fromCharCode(c.charCodeAt(0) + 1);
      expect(isGstinChecksumValid(g.slice(0, i) + swap + g.slice(i + 1)), `position ${i}`).toBe(false);
    }
  });

  it("explains length, format and state code problems, and is quiet when empty", () => {
    expect(checkGstin("")).toEqual({ ok: false, gstin: "", problem: "" });
    expect(checkGstin("33BOAPS0323")).toMatchObject({ ok: false, stateCode: "33", state: "Tamil Nadu", problem: expect.stringContaining("15 characters") });
    expect(checkGstin("33BOAP50323D1ZM")).toMatchObject({ ok: false, problem: expect.stringContaining("does not look like a GSTIN") });
    expect(checkGstin("99BOAPS0323D1ZM")).toMatchObject({ ok: false, problem: expect.stringContaining("not a GST state code") });
  });

  it("ignores case, spaces and separators", () => {
    expect(normalizeGstin(" 33 boaps-0323d.1zm ")).toBe("33BOAPS0323D1ZM");
    expect(checkGstin("33boaps0323d1zm").ok).toBe(true);
  });

  it("the example shown on the forms is itself valid", () => {
    expect(isGstinChecksumValid("33ABCDE1234F1Z7")).toBe(true);
    expect(isGstinChecksumValid("33AABCS1234F1ZY")).toBe(true);
  });
});

describe("HSN on lines", () => {
  it("normalises and checks the code", () => {
    expect(normalizeHsn("8424 90.00")).toBe("84249000");
    expect(hsnProblem("")).toBeNull();
    expect(hsnProblem("8424")).toBeNull();
    expect(hsnProblem("998719")).toBeNull();
    expect(hsnProblem("84A4")).toMatch(/digits only/);
    expect(hsnProblem("842")).toMatch(/4 to 8 digits/);
    expect(hsnProblem("842490001")).toMatch(/4 to 8 digits/);
    expect(isSac("998719")).toBe(true);
    expect(isSac("8424")).toBe(false);
  });

  it("the line's own HSN wins over the item's", () => {
    expect(lineHsn("84249000", "8424")).toBe("84249000");
    expect(lineHsn(null, "8424")).toBe("8424");
    expect(lineHsn("", null)).toBe("");
  });

  it("keywords give the usual code for this business", () => {
    expect(hsnFromKeywords("ABC 6 kg fire extinguisher refilling")?.hsn).toBe("998719");
    expect(hsnFromKeywords("CO2 4.5 kg fire extinguisher")?.hsn).toBe("8424");
    expect(hsnFromKeywords("AMC charges for the year")?.hsn).toBe("998719");
    expect(hsnFromKeywords("Installation and testing of hydrant system")?.hsn).toBe("995463");
    expect(hsnFromKeywords("GI pipe 50 NB heavy")?.hsn).toBe("7306");
    expect(hsnFromKeywords("MS elbow 50 NB")?.hsn).toBe("7307");
    expect(hsnFromKeywords("Landing valve SS")?.hsn).toBe("8481");
    expect(hsnFromKeywords("RRL hose 63 mm x 15 m")?.hsn).toBe("5909");
    expect(hsnFromKeywords("Smoke detector")?.hsn).toBe("8531");
    expect(hsnFromKeywords("Transport")).toBeNull();
    expect(hsnFromKeywords("")).toBeNull();
  });

  it("history: the same description first, else a very similar one, newest first on a tie", () => {
    const pool = [
      { description: "Fire hose reel drum 30 m", hsn: "8424", ref: "LBE/INV/2026-27/0009" },
      { description: "Fire hose reel drum with 30 m hose", hsn: "84249000", ref: "LBE/INV/2026-27/0003" },
      { description: "Bad code line", hsn: "84A", ref: "x" },
    ];
    expect(bestHistoryMatch("fire hose reel drum, 30 m", pool)).toMatchObject({ hsn: "8424", exact: true, ref: "LBE/INV/2026-27/0009" });
    expect(descriptionSimilarity("Fire hose reel drum 30 m hose", "Fire hose reel drum with 30 m hose")).toBeGreaterThanOrEqual(0.8);
    expect(bestHistoryMatch("Fire hose reel drum 30 m hose", pool.slice(1))).toMatchObject({ hsn: "84249000", exact: false });
    expect(bestHistoryMatch("Bad code line", pool)).toBeNull();
    expect(bestHistoryMatch("Something else entirely", pool)).toBeNull();
    expect(bestHistoryMatch("ab", pool)).toBeNull();
  });

  it("suggests from history before keywords, and says where it came from", () => {
    const pool = [{ description: "Refilling of ABC 6 kg", hsn: "998713", ref: "LBE/INV/2026-27/0001" }];
    expect(suggestFrom("Refilling of ABC 6 kg", pool)).toEqual({ hsn: "998713", source: "history", note: "Same as LBE/INV/2026-27/0001" });
    expect(suggestFrom("Refilling of CO2 4.5 kg", [])).toEqual({ hsn: "998719", source: "keyword", note: "Usual code for refilling service" });
    expect(suggestFrom("Transport", [])).toBeNull();
  });

  it("the item master tick: on when the item has no HSN, off when it has another, none when the same", () => {
    expect(saveToItemDefault("8424", null)).toBe(true);
    expect(saveToItemDefault("84249000", "8424")).toBe(false);
    expect(saveToItemDefault("8424", "8424")).toBeNull();
    expect(saveToItemDefault("", "8424")).toBeNull();
    expect(saveToItemDefault("84", null)).toBeNull();
  });
});

describe("GST lookup adapters", () => {
  const gstin = "33BOAPS0323D1ZM";
  const gstinapiBody = {
    success: true, gstin,
    data: {
      legal_name: "SAMPLE TRADERS PRIVATE LIMITED", trade_name: "Sample Fire Safety", status: "Active", taxpayer_type: "Regular",
      business_constitution: "Private Limited Company", registration_date: "17/12/2019",
      address_details: { building_number: "12", building_name: "Lakshmi Complex", street: "Bagalur Road", locality: "Hosur", city: "Hosur", district: "Krishnagiri", state: "Tamil Nadu", pincode: "635109" },
    },
  };

  it("gstinapi.in: asks with the key in a header and reads the details", () => {
    const { url, init } = GST_ADAPTERS.gstinapi.request(gstin, "gak_test");
    expect(url).toBe(`https://www.gstinapi.in/v1/gstin/${gstin}`);
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("gak_test");
    const o = GST_ADAPTERS.gstinapi.parse(200, gstinapiBody, gstin);
    expect(o).toEqual({
      kind: "found",
      data: {
        gstin, legalName: "SAMPLE TRADERS PRIVATE LIMITED", tradeName: "Sample Fire Safety", status: "Active", active: true, registrationType: "Regular",
        constitution: "Private Limited Company", registeredOn: "2019-12-17", address: "12, Lakshmi Complex, Bagalur Road, Hosur", city: "Hosur",
        district: "Krishnagiri", state: "Tamil Nadu", pincode: "635109",
      },
    });
    if (o.kind !== "found") throw new Error("expected found");
    expect(taxpayerName(o.data)).toBe("Sample Fire Safety");
    expect(taxpayerAddress(o.data)).toBe("12, Lakshmi Complex, Bagalur Road, Hosur\nHosur, Krishnagiri - 635109");
    expect(taxpayerName({ legalName: "Only Legal", tradeName: "" })).toBe("Only Legal");
  });

  it("gstinapi.in: errors become codes with a message for the user", () => {
    const p = (status: number, body: unknown = {}) => GST_ADAPTERS.gstinapi.parse(status, body, gstin);
    expect(p(401)).toMatchObject({ kind: "error", code: "bad_key" });
    expect(p(402)).toMatchObject({ kind: "error", code: "no_credit" });
    expect(p(429)).toMatchObject({ kind: "error", code: "rate" });
    expect(p(404)).toEqual({ kind: "not_found" });
    expect(p(400)).toMatchObject({ kind: "error", code: "invalid" });
    expect(p(503)).toMatchObject({ kind: "error", code: "down" });
    expect(p(200, { success: false, error: "GSTIN not found" })).toEqual({ kind: "not_found" });
    expect(p(200, { success: true, data: {} })).toEqual({ kind: "not_found" });
  });

  it("AppyFlow: posts the GSTIN and key, reads the portal's field names and its errors", () => {
    const { url, init } = GST_ADAPTERS.appyflow.request(gstin, "secret1");
    expect(url).toBe("https://appyflow.in/api/verifyGST");
    expect(init.method).toBe("POST");
    expect(String(init.body)).toBe(`gstNo=${gstin}&key_secret=secret1`);
    const body = {
      taxpayerInfo: {
        gstin, lgnm: "SAMPLE TRADERS", tradeNam: "", sts: "Cancelled", dty: "Regular", ctb: "Proprietorship", rgdt: "01/07/2017",
        pradr: { addr: { bno: "5", st: "Main Road", loc: "Hosur", dst: "Krishnagiri", stcd: "Tamil Nadu", pncd: "635109" } },
      },
    };
    const o = GST_ADAPTERS.appyflow.parse(200, body, gstin);
    expect(o).toMatchObject({ kind: "found", data: { legalName: "SAMPLE TRADERS", status: "Cancelled", active: false, address: "5, Main Road", city: "Hosur", district: "Krishnagiri", pincode: "635109", registeredOn: "2017-07-01" } });
    expect(GST_ADAPTERS.appyflow.parse(200, { error: true, message: "Invalid key_secret" }, gstin)).toMatchObject({ kind: "error", code: "bad_key" });
    expect(GST_ADAPTERS.appyflow.parse(200, { error: true, message: "Insufficient balance" }, gstin)).toMatchObject({ kind: "error", code: "no_credit" });
    expect(GST_ADAPTERS.appyflow.parse(200, { error: "true", message: "No records found" }, gstin)).toEqual({ kind: "not_found" });
  });

  it("dates: day first to ISO, ISO kept", () => {
    expect(isoDateOf("17/12/2019")).toBe("2019-12-17");
    expect(isoDateOf("2019-12-17T00:00:00Z")).toBe("2019-12-17");
    expect(isoDateOf("")).toBe("");
  });

  it("callProvider sends the request with a mocked fetch and never throws", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(gstinapiBody), { status: 200, headers: { "content-type": "application/json" } }));
    const o = await callProvider("gstinapi", "gak_test", gstin, fetchImpl);
    expect(o.kind).toBe("found");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain(gstin);
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("gak_test");
    expect(init.cache).toBe("no-store");

    const down = await callProvider("gstinapi", "k", gstin, async () => { throw new Error("ECONNRESET"); });
    expect(down).toMatchObject({ kind: "error", code: "failed" });
    const slow = await callProvider("gstinapi", "k", gstin, async () => { throw Object.assign(new Error("timeout"), { name: "TimeoutError" }); });
    expect(slow).toMatchObject({ kind: "error", code: "down" });
    const html = await callProvider("gstinapi", "k", gstin, async () => new Response("<html>", { status: 502 }));
    expect(html).toMatchObject({ kind: "error", code: "down" });
  });

  it("Test key uses the free check on gstinapi.in, and one lookup of the company GSTIN on AppyFlow", async () => {
    const ok = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await testGstLookupKey("gstinapi", "gak_x", null, ok)).toMatchObject({ ok: true, message: expect.stringContaining("No lookup was charged") });
    expect(String((ok.mock.calls[0] as unknown as [string])[0])).toBe("https://www.gstinapi.in/v1/gstin/stats/me");
    expect(await testGstLookupKey("gstinapi", "bad", null, async () => new Response("{}", { status: 401 }))).toMatchObject({ ok: false, message: expect.stringContaining("refused") });
    expect(await testGstLookupKey("appyflow", "k", null, ok)).toMatchObject({ ok: false, message: expect.stringContaining("company GSTIN") });
    const found = async () => new Response(JSON.stringify({ taxpayerInfo: { gstin, lgnm: "OUR COMPANY" } }), { status: 200 });
    expect(await testGstLookupKey("appyflow", "k", gstin, found)).toMatchObject({ ok: true, message: expect.stringContaining("OUR COMPANY") });
  });
});

describe("Mode/Terms of payment", () => {
  it("credit days become the default choice", () => {
    expect(termsFromDays(30)).toBe("30 days");
    expect(termsFromDays(0)).toBe("Immediate");
    expect(termsFromDays(null)).toBe("Immediate");
    expect(isListedTerms("30 days")).toBe(true);
    expect(isListedTerms("21 days")).toBe(false);
  });

  it("reads N days, keeps other text tidy", () => {
    expect(daysFromTerms("45 days")).toBe(45);
    expect(daysFromTerms(" 15 Days ")).toBe(15);
    expect(daysFromTerms("1 day")).toBe(1);
    expect(daysFromTerms("100% advance")).toBeNull();
    expect(daysFromTerms("50% advance, balance in 30 days")).toBeNull();
    expect(cleanTerms("  50%  advance  ")).toBe("50% advance");
    expect(cleanTerms("   ")).toBeNull();
    expect(cleanTerms("x".repeat(200))).toHaveLength(120);
  });

  it("due date: typed first, then N days from the invoice date, else the credit days", () => {
    expect(dueDateFor({ invoiceDate: "2026-12-23", typedDue: "2027-01-05", terms: "45 days", creditDays: 30 })).toBe("2027-01-05");
    expect(dueDateFor({ invoiceDate: "2026-12-23", terms: "45 days", creditDays: 30 })).toBe("2027-02-06");
    expect(dueDateFor({ invoiceDate: "2026-12-23", terms: "UPI", creditDays: 30 })).toBe("2027-01-22");
    expect(dueDateFor({ invoiceDate: "2026-12-23", terms: null, creditDays: 0 })).toBe("2026-12-23");
  });

  it("the print shows the saved text, else the old credit-days text", () => {
    expect(printedTerms("Against delivery", 30)).toBe("Against delivery");
    expect(printedTerms(null, 30)).toBe("30 Days");
    expect(printedTerms("", 0)).toBe("Immediate");
  });
});

describe("GST report HSN summary", () => {
  it("groups by HSN and rate, splits IGST from CGST and SGST, and puts lines with no HSN last", () => {
    const s = hsnSummary([
      { invoiceId: 1, hsn: "8424", qty: 2, amount: 1000, gstRate: 18, interState: false },
      { invoiceId: 2, hsn: "8424", qty: 1, amount: 500, gstRate: 18, interState: true },
      { invoiceId: 2, hsn: "998719", qty: 3, amount: 300, gstRate: 18, interState: true },
      { invoiceId: 3, hsn: null, qty: 1, amount: 200, gstRate: 12, interState: false },
      { invoiceId: 3, hsn: "8424", qty: 1, amount: 100, gstRate: 12, interState: false },
    ]);
    expect(s.rows.map((r) => [r.hsn, r.gstRate])).toEqual([["8424", 12], ["8424", 18], ["998719", 18], ["", 12]]);
    const r = s.rows[1];
    expect(r).toMatchObject({ invoices: 2, lines: 2, qty: 3, taxable: 1500, cgst: 90, sgst: 90, igst: 90, tax: 270, total: 1770 });
    expect(s.rows[2]).toMatchObject({ igst: 54, cgst: 0, sgst: 0 });
    expect(s.noHsn).toEqual({ lines: 1, invoices: 1, taxable: 200 });
    expect(s.totals).toMatchObject({ invoices: 3, lines: 5, taxable: 2100 });
    expect(s.totals.tax).toBe(round(270 + 54 + 24 + 12));
  });
});

describe("Tally narration", () => {
  it("lists the line HSN when the line has one", () => {
    const n = itemsNarration([
      { description: "ABC 6 kg refilling", qty: 2, uom: "Nos", rate: 500, amount: 1000, gstRate: 18, hsn: "998719" },
      { description: "Transport", qty: 1, uom: "Nos", rate: 300, amount: 300, gstRate: 18 },
    ] as Parameters<typeof itemsNarration>[0]);
    expect(n).toContain("ABC 6 kg refilling (HSN 998719) @");
    expect(n).toContain("Transport @");
    expect(n).not.toContain("Transport (HSN");
  });
});

function round(n: number) { return Math.round(n * 100) / 100; }
