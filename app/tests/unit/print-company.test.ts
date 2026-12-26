import { describe, expect, it } from "vitest";
import {
  compactAddress, DEFAULT_DC_TERMS, DEFAULT_DECLARATION, gstState, inrWords, panFromGstin, parsePrintCompany, paymentTerm, rupeesWordsAfter, stateLabel, upiPayUrl,
} from "@/lib/print-company";
import { printLogos, parseDocBranding } from "@/lib/document-settings";

describe("client-format print helpers", () => {
  it("derives PAN from GSTIN characters 3 to 12", () => {
    expect(panFromGstin("33BOAPS0323D1ZM")).toBe("BOAPS0323D");
    expect(panFromGstin("29AACCN1599G1Z5")).toBe("AACCN1599G");
    expect(panFromGstin("")).toBe("");
    expect(panFromGstin("junk")).toBe("");
  });

  it("reads the GST state from the GSTIN first, else the typed state", () => {
    expect(gstState("29AACCN1599G1Z5", "Tamil Nadu")).toEqual({ code: "29", name: "Karnataka" });
    expect(gstState(null, "tamil nadu")).toEqual({ code: "33", name: "Tamil Nadu" });
    expect(gstState(null, "Atlantis")).toEqual({ code: "", name: "Atlantis" });
    expect(stateLabel({ code: "33", name: "Tamil Nadu" })).toBe("33-Tamil Nadu");
  });

  it("parses the company profile with the structured bank and safe defaults", () => {
    const c = parsePrintCompany({
      name: "Linga Bhairavi Enterprise", gstin: "33boaps0323d1zm", phone: "+91 9894 910 094", phone2: "+91 7200 661 980",
      bank: { accountName: "LBE", bankName: "ICICI BANK LIMITED", accountNo: "660805601985", ifsc: "icic0006608", branch: "Hosur Commercial Street" },
    });
    expect(c.gstin).toBe("33BOAPS0323D1ZM");
    expect(c.pan).toBe("BOAPS0323D");
    expect(c.stateCode).toBe("33");
    expect(c.bank.ifsc).toBe("ICIC0006608");
    expect(c.declaration).toBe(DEFAULT_DECLARATION);
    expect(c.dcTerms).toBe(DEFAULT_DC_TERMS);
    expect(c.upiId).toBe("");
    expect(parsePrintCompany(null, "chakraa").name).toBe("Chakraa Fire");
  });

  it("builds a UPI link only for a valid UPI ID", () => {
    expect(upiPayUrl("lbe@icici", "Linga Bhairavi Enterprise", 6561)).toBe("upi://pay?pa=lbe%40icici&pn=Linga%20Bhairavi%20Enterprise&am=6561.00&cu=INR");
    expect(upiPayUrl("", "X", 10)).toBeNull();
    expect(upiPayUrl("not a vpa", "X", 10)).toBeNull();
  });

  it("words in the Tally and purchase order styles; payment term from the terms list", () => {
    expect(inrWords("Rupees Six Thousand Five Hundred Sixty One Only")).toBe("INR Six Thousand Five Hundred Sixty One Only");
    expect(rupeesWordsAfter("Rupees Sixteen Thousand Five Hundred Twenty Only")).toBe("Sixteen Thousand Five Hundred Twenty Rupees only");
    expect(rupeesWordsAfter("Rupees Ten and Five Paise Only")).toBe("Ten Rupees and Five Paise only");
    expect(paymentTerm(["1. Validity: 30 days", "3. Payment: 100% advance"])).toBe("100% advance");
    expect(paymentTerm(["Delivery: 2 weeks"])).toBe("");
  });

  it("print logos: the letterhead and the PO / challan wordmark fall back to the bundled brand files", () => {
    const none = parseDocBranding({});
    expect(printLogos(none, "lbe")).toEqual({ letterhead: "/brand/lbe-logo.png", wordmark: "/brand/chakraa-fire.png", partners: "/brand/lbe-partners.png" });
    expect(printLogos(none, "chakraa").partners).toBeNull();
    expect(printLogos(none, "chakraa").letterhead).toBe("/brand/chakraa-fire.png");
  });
});

describe("compactAddress", () => {
  it("joins typed lines into one paragraph and adds the city once", () => {
    expect(compactAddress("Glrsno 325\nDoorno 11/3q\n\nRailway Station Road ,Alandur", "Kancheepuram")).toBe("Glrsno 325, Doorno 11/3q, Railway Station Road, Alandur, Kancheepuram");
    expect(compactAddress("B-17, SIPCOT\r\nHosur 635126", "hosur")).toBe("B-17, SIPCOT, Hosur 635126");
    expect(compactAddress("Hosur\nHosur", null)).toBe("Hosur");
    expect(compactAddress(null, "Hosur")).toBe("Hosur");
    expect(compactAddress("", "")).toBe("");
  });
});
