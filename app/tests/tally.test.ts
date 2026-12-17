/**
 * Tally XML builders, parser and receipt matching. Maintainer: Sirah Digital.
 * Run: npx vitest run tests/tally.test.ts
 */
import { describe, expect, it } from "vitest";
import {
  buildCashVoucher, buildTradeVoucher, childText, companyListRequest, DEFAULT_LEDGERS, DEFAULT_VOUCHER_TYPES, exportError, findAll,
  fromTallyDate, importEnvelope, isInterState, isValidGstin, ledgerBalancesExportRequest, ledgerMasterXml, matchReceipt,
  parseCompanies, parseImportResponse, parseLedgerBalances, parseReceipts, parseTallyAmount, parseXml, placeOfSupply,
  receiptsExportRequest, requestKind, splitGst, stockItemXml, tallyAmount, tallyDate, validateImport, voucherBalance, voucherXml,
  xmlEscape, type BuildOptions, type TradeDoc, type VoucherModel,
} from "@/lib/tally/xml";
import { normalizeConfig, DEFAULT_TALLY_CONFIG, tallyConfigSchema, blockedHost } from "@/lib/tally/config";

const opts: BuildOptions = { companyState: "Tamil Nadu", ledgers: DEFAULT_LEDGERS, voucherTypes: DEFAULT_VOUCHER_TYPES, invoiceMode: "accounting" };
const TN_GSTIN = "33AABCS1234F1Z5";
const KA_GSTIN = "29AABCK5678M1Z2";

const sale = (extra: Partial<TradeDoc> = {}): TradeDoc => ({
  kind: "sales", remoteId: "LBE-CRM-sales_invoice-1", number: "LBE/INV/2026-27/0001", date: "2026-11-15",
  partyLedger: "Sri Balaji Hospitals & Research", partyGstin: TN_GSTIN, partyState: "Tamil Nadu",
  subtotal: 10000, taxAmount: 1800, total: 11800,
  lines: [
    { item: "ABC Extinguisher 6 Kg", description: "ABC Extinguisher 6 Kg", qty: 2, uom: "Nos", rate: 2500, amount: 5000, gstRate: 18 },
    { item: "Hose Reel Drum", description: "Hose Reel Drum", qty: 1, uom: "Nos", rate: 5000, amount: 5000, gstRate: 18 },
  ],
  ...extra,
});

const amountOf = (v: VoucherModel, ledger: string) => v.ledgerEntries.find((e) => e.ledger === ledger)?.amount;

describe("escaping and formats", () => {
  it("escapes the five XML characters", () => {
    expect(xmlEscape(`A & B <C> "D" 'E'`)).toBe("A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;");
    expect(xmlEscape(null)).toBe("");
    expect(xmlEscape(12.5)).toBe("12.5");
  });
  it("drops control characters XML cannot carry, keeps tabs and new lines", () => {
    expect(xmlEscape("a\u0004b\u0000c\td\ne")).toBe("abc\td\ne");
  });
  it("escapes party names inside the generated XML and round-trips through the parser", () => {
    const xml = ledgerMasterXml({ kind: "customer", name: `Tom & Jerry "Fire" <Safety>` }, "Tamil Nadu");
    expect(xml).toContain(`NAME="Tom &amp; Jerry &quot;Fire&quot; &lt;Safety&gt;"`);
    expect(xml).not.toMatch(/& /);
    const led = findAll(parseXml(xml), "LEDGER")[0];
    expect(led.attrs.NAME).toBe(`Tom & Jerry "Fire" <Safety>`);
    expect(childText(findAll(led, "NAME.LIST")[0], "NAME")).toBe(`Tom & Jerry "Fire" <Safety>`);
  });
  it("dates are YYYYMMDD and invalid dates are refused", () => {
    expect(tallyDate("2026-04-01")).toBe("20260401");
    expect(() => tallyDate("2026-02-30")).toThrow();
    expect(() => tallyDate("01-04-2026")).toThrow();
    expect(fromTallyDate("20261115")).toBe("2026-11-15");
    expect(fromTallyDate("5-Nov-2026")).toBe("2026-11-05");
    expect(fromTallyDate("15-Nov-26")).toBe("2026-11-15");
    expect(fromTallyDate("20260231")).toBeNull();
    expect(fromTallyDate("")).toBeNull();
  });
  it("amounts have 2 decimals and never -0.00", () => {
    expect(tallyAmount(1180)).toBe("1180.00");
    expect(tallyAmount(-0.001)).toBe("0.00");
    expect(tallyAmount(-12.345)).toBe("-12.35");
    expect(tallyAmount(0.1 + 0.2)).toBe("0.30");
  });
  it("parses Tally amounts tolerantly", () => {
    expect(parseTallyAmount("-1,180.00")).toBe(-1180);
    expect(parseTallyAmount("1180.00 Dr")).toBe(-1180);
    expect(parseTallyAmount("1180.00 Cr")).toBe(1180);
    expect(parseTallyAmount("(250.50)")).toBe(-250.5);
    expect(parseTallyAmount("2500.00/Nos")).toBe(2500);
    expect(parseTallyAmount("abc")).toBe(0);
    expect(parseTallyAmount(undefined)).toBe(0);
  });
});

describe("GST", () => {
  it("validates GSTIN format and state code", () => {
    expect(isValidGstin(TN_GSTIN)).toBe(true);
    expect(isValidGstin(KA_GSTIN.toLowerCase())).toBe(true);
    expect(isValidGstin("33AABCS1234F1Z")).toBe(false);
    expect(isValidGstin("99AABCS1234F1Z5")).toBe(false);
    expect(isValidGstin("")).toBe(false);
  });
  it("place of supply: GSTIN state wins over the typed state, blank means local", () => {
    expect(placeOfSupply({ gstin: KA_GSTIN, state: "Tamil Nadu" }, "Tamil Nadu")).toBe("Karnataka");
    expect(placeOfSupply({ state: "Kerala" }, "Tamil Nadu")).toBe("Kerala");
    expect(placeOfSupply({}, "Tamil Nadu")).toBe("Tamil Nadu");
    expect(isInterState("Tamil Nadu", { gstin: KA_GSTIN })).toBe(true);
    expect(isInterState("Tamil Nadu", { state: " tamil  nadu " })).toBe(false);
    expect(isInterState("Tamil Nadu", { state: null })).toBe(false);
  });
  it("splits intra-state tax into halves that add up, inter-state into IGST", () => {
    expect(splitGst(1800, false)).toEqual({ cgst: 900, sgst: 900, igst: 0 });
    const odd = splitGst(100.01, false);
    expect(odd.cgst + odd.sgst).toBeCloseTo(100.01, 6);
    expect(Math.abs(odd.cgst - odd.sgst)).toBeLessThanOrEqual(0.01);
    expect(splitGst(1800, true)).toEqual({ cgst: 0, sgst: 0, igst: 1800 });
  });
  it("a sales voucher uses CGST and SGST in Tamil Nadu and IGST for Karnataka", () => {
    const tn = buildTradeVoucher(sale(), opts);
    expect(amountOf(tn, "Output CGST")).toBe(900);
    expect(amountOf(tn, "Output SGST")).toBe(900);
    expect(amountOf(tn, "Output IGST")).toBeUndefined();
    const ka = buildTradeVoucher(sale({ partyGstin: KA_GSTIN, partyState: "Karnataka" }), opts);
    expect(amountOf(ka, "Output IGST")).toBe(1800);
    expect(amountOf(ka, "Output CGST")).toBeUndefined();
    expect(ka.placeOfSupply).toBe("Karnataka");
  });
  it("purchases use the input ledgers", () => {
    const v = buildTradeVoucher(sale({ kind: "purchase", reference: "VB-77", partyGstin: KA_GSTIN }), opts);
    expect(amountOf(v, "Input IGST")).toBe(-1800);
    expect(amountOf(v, "Purchase Account")).toBe(-10000);
  });
});

describe("sign conventions and balance", () => {
  it("sales: party debit (negative, deemed positive), sales and tax credit", () => {
    const v = buildTradeVoucher(sale(), opts);
    expect(amountOf(v, "Sri Balaji Hospitals & Research")).toBe(-11800);
    expect(amountOf(v, "Sales Account")).toBe(10000);
    expect(voucherBalance(v)).toBe(0);
    const xml = voucherXml(v);
    const entries = findAll(parseXml(xml), "LEDGERENTRIES.LIST");
    for (const e of entries) {
      const amt = parseTallyAmount(childText(e, "AMOUNT"));
      expect(childText(e, "ISDEEMEDPOSITIVE")).toBe(amt < 0 ? "Yes" : "No");
    }
    expect(childText(entries[0], "ISPARTYLEDGER")).toBe("Yes");
  });
  it("purchase, credit note and debit note flip the sides correctly", () => {
    const p = buildTradeVoucher(sale({ kind: "purchase", reference: "VB-77" }), opts);
    expect(p.ledgerEntries[0].amount).toBe(11800);
    const cn = buildTradeVoucher(sale({ kind: "credit_note", reference: "LBE/INV/2026-27/0001" }), opts);
    expect(cn.ledgerEntries[0].amount).toBe(11800);
    expect(amountOf(cn, "Sales Account")).toBe(-10000);
    expect(amountOf(cn, "Output CGST")).toBe(-900);
    expect(cn.ledgerEntries[0].bills).toEqual([{ name: "LBE/INV/2026-27/0001", type: "Agst Ref", amount: 11800 }]);
    const dn = buildTradeVoucher(sale({ kind: "debit_note", reference: "VB-77" }), opts);
    expect(dn.ledgerEntries[0].amount).toBe(-11800);
    expect(amountOf(dn, "Purchase Account")).toBe(10000);
    expect(amountOf(dn, "Input SGST")).toBe(900);
    for (const v of [p, cn, dn]) expect(voucherBalance(v)).toBe(0);
  });
  it("inter-state documents use the IGST sales / purchase ledger when one is set", () => {
    const L = { ...DEFAULT_LEDGERS, sales: "Local Sales @18%", salesInterstate: "Igst Sales @18%", purchase: "Local Purchase@18%", purchaseInterstate: "Igst Purchase @18%" };
    const o = { ...opts, ledgers: L };
    const local = buildTradeVoucher(sale({ partyGstin: TN_GSTIN }), o);
    expect(amountOf(local, "Local Sales @18%")).toBe(10000);
    expect(amountOf(local, "Igst Sales @18%")).toBeUndefined();
    const inter = buildTradeVoucher(sale({ partyGstin: KA_GSTIN }), o);
    expect(amountOf(inter, "Igst Sales @18%")).toBe(10000);
    expect(amountOf(inter, "Local Sales @18%")).toBeUndefined();
    expect(amountOf(inter, "Output IGST")).toBe(1800);
    const cn = buildTradeVoucher(sale({ kind: "credit_note", partyGstin: KA_GSTIN, reference: "LBE/INV/2026-27/0001" }), o);
    expect(amountOf(cn, "Igst Sales @18%")).toBe(-10000);
    const pur = buildTradeVoucher(sale({ kind: "purchase", partyGstin: KA_GSTIN, reference: "VB-1" }), o);
    expect(amountOf(pur, "Igst Purchase @18%")).toBe(-10000);
    // blank inter-state ledger falls back to the main ledger
    const fallback = buildTradeVoucher(sale({ partyGstin: KA_GSTIN }), { ...opts, ledgers: { ...L, salesInterstate: "" } });
    expect(amountOf(fallback, "Local Sales @18%")).toBe(10000);
    for (const v of [local, inter, cn, pur, fallback]) expect(voucherBalance(v)).toBe(0);
  });
  it("a bill of supply (without GST) has no GST lines and uses the 'sales without GST' ledger when one is set", () => {
    const bos = { subtotal: 10000, taxAmount: 0, total: 10000, noGst: true, number: "LBE/BOS/2026-27/0001" };
    const plain = buildTradeVoucher(sale(bos), opts);
    expect(amountOf(plain, "Sales Account")).toBe(10000);
    for (const l of ["Output CGST", "Output SGST", "Output IGST"]) expect(amountOf(plain, l)).toBeUndefined();
    expect(plain.narration).toMatch(/^Bill of supply LBE\/BOS/);
    const L = { ...DEFAULT_LEDGERS, salesInterstate: "Igst Sales @18%", salesNoGst: "Exempt Sales" };
    const own = buildTradeVoucher(sale({ ...bos, partyGstin: KA_GSTIN }), { ...opts, ledgers: L });
    expect(amountOf(own, "Exempt Sales")).toBe(10000);
    expect(amountOf(own, "Igst Sales @18%")).toBeUndefined();
    const cn = buildTradeVoucher(sale({ ...bos, kind: "credit_note", reference: "LBE/BOS/2026-27/0001" }), { ...opts, ledgers: L });
    expect(amountOf(cn, "Exempt Sales")).toBe(-10000);
    // a normal tax invoice is untouched by the setting
    expect(amountOf(buildTradeVoucher(sale(), { ...opts, ledgers: L }), "Sales Account")).toBe(10000);
    for (const v of [plain, own, cn]) expect(voucherBalance(v)).toBe(0);
  });
  it("round off takes the paise so every voucher balances", () => {
    const v = buildTradeVoucher(sale({ subtotal: 10000.4, taxAmount: 1800.07, total: 11800 }), opts);
    expect(amountOf(v, "Round Off")).toBe(-0.47);
    expect(voucherBalance(v)).toBe(0);
    const up = buildTradeVoucher(sale({ kind: "purchase", subtotal: 999.6, taxAmount: 179.93, total: 1180 }), opts);
    expect(amountOf(up, "Round Off")).toBe(-0.47);
    expect(voucherBalance(up)).toBe(0);
    expect(amountOf(buildTradeVoucher(sale(), opts), "Round Off")).toBeUndefined();
  });
  it("balances for many random documents of every kind and both GST cases", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const kind = (["sales", "purchase", "credit_note", "debit_note"] as const)[i % 4];
      const lines = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, k) => {
        const qty = Math.round(rnd() * 50 * 100) / 100, rate = Math.round(rnd() * 9000 * 100) / 100;
        return { item: k % 2 ? `Item ${k}` : null, description: `Line ${k}`, qty, uom: "Nos", rate, amount: Math.round(qty * rate * 100) / 100, gstRate: [5, 12, 18, 28][k % 4] };
      });
      const subtotal = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
      const tax = Math.round(lines.reduce((s, l) => s + (l.amount * l.gstRate) / 100, 0) * 100) / 100;
      const total = rnd() > 0.5 ? Math.round(subtotal + tax) : Math.round((subtotal + tax) * 100) / 100;
      for (const mode of ["accounting", "item"] as const) {
        const v = buildTradeVoucher(sale({ kind, lines, subtotal, taxAmount: tax, total, partyGstin: i % 3 ? TN_GSTIN : KA_GSTIN }), { ...opts, invoiceMode: mode });
        expect(voucherBalance(v)).toBe(0);
        expect(validateImport(importEnvelope("Vouchers", "LBE", voucherXml(v)))[0].errors).toEqual([]);
      }
    }
  });
  it("item invoice mode puts stock items in inventory entries and free text lines on the sales ledger", () => {
    const doc = sale({
      lines: [
        { item: "ABC Extinguisher 6 Kg", description: "x", qty: 2, uom: "Nos", rate: 2500, amount: 5000, gstRate: 18 },
        { item: null, description: "Installation labour", qty: 1, uom: "Job", rate: 5000, amount: 5000, gstRate: 18 },
      ],
    });
    const v = buildTradeVoucher(doc, { ...opts, invoiceMode: "item" });
    expect(v.inventory).toHaveLength(1);
    expect(v.inventory[0]).toMatchObject({ item: "ABC Extinguisher 6 Kg", amount: 5000, ledger: "Sales Account" });
    expect(amountOf(v, "Sales Account")).toBe(5000);
    expect(voucherBalance(v)).toBe(0);
    const xml = voucherXml(v);
    expect(xml).toContain("<ACTUALQTY> 2 Nos</ACTUALQTY>");
    expect(xml).toContain("<RATE>2500.00/Nos</RATE>");
    expect(xml).toContain("<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>Sales Account</LEDGERNAME>");
  });
  it("accounting invoice mode lists the items in the narration", () => {
    const v = buildTradeVoucher(sale(), opts);
    expect(v.inventory).toHaveLength(0);
    expect(v.narration).toContain("Sales invoice LBE/INV/2026-27/0001");
    expect(v.narration).toContain("2 Nos ABC Extinguisher 6 Kg @ 2500.00 = 5000.00");
    expect(v.narration.length).toBeLessThanOrEqual(1000);
  });
  it("sales bill-wise: New Ref with the invoice number for the full amount", () => {
    const v = buildTradeVoucher(sale(), opts);
    expect(v.ledgerEntries[0].bills).toEqual([{ name: "LBE/INV/2026-27/0001", type: "New Ref", amount: -11800 }]);
    const p = buildTradeVoucher(sale({ kind: "purchase", reference: "VB-77" }), opts);
    expect(p.ledgerEntries[0].bills?.[0]).toEqual({ name: "VB-77", type: "New Ref", amount: 11800 });
  });
});

describe("receipts and payments", () => {
  it("receipt: party credit against the invoice, bank debit", () => {
    const v = buildCashVoucher({ kind: "receipt", remoteId: "r1", number: "LBE/RCPT/2026-27/0004", date: "2026-11-20", partyLedger: "ACME", amount: 5000, mode: "upi", bills: [{ name: "LBE/INV/2026-27/0001", type: "Agst Ref", amount: 5000 }] }, opts);
    expect(v.ledgerEntries).toEqual([
      { ledger: "ACME", amount: 5000, isParty: true, bills: [{ name: "LBE/INV/2026-27/0001", type: "Agst Ref", amount: 5000 }] },
      { ledger: "Bank Account", amount: -5000 },
    ]);
    expect(voucherBalance(v)).toBe(0);
    expect(v.isInvoice).toBe(false);
    expect(voucherXml(v)).toContain("<ALLLEDGERENTRIES.LIST>");
  });
  it("cash receipts use the cash ledger, advances use an Advance bill, leftovers go On Account", () => {
    const adv = buildCashVoucher({ kind: "receipt", remoteId: "r2", number: "LBE/RCPT/2026-27/0005", date: "2026-11-20", partyLedger: "ACME", amount: 20000, mode: "cash", bills: [{ name: "LBE/RCPT/2026-27/0005", type: "Advance", amount: 20000 }] }, opts);
    expect(adv.ledgerEntries[1].ledger).toBe("Cash");
    expect(adv.ledgerEntries[0].bills?.[0].type).toBe("Advance");
    const part = buildCashVoucher({ kind: "receipt", remoteId: "r3", number: "R3", date: "2026-11-20", partyLedger: "ACME", amount: 1000, mode: "bank", bills: [{ name: "INV-1", type: "Agst Ref", amount: 600 }] }, opts);
    expect(part.ledgerEntries[0].bills).toEqual([{ name: "INV-1", type: "Agst Ref", amount: 600 }, { name: "R3", type: "On Account", amount: 400 }]);
    expect(validateImport(importEnvelope("Vouchers", "LBE", voucherXml(part)))[0].errors).toEqual([]);
  });
  it("payment: party debit (negative), bank credit", () => {
    const v = buildCashVoucher({ kind: "payment", remoteId: "p1", number: "LBE/PAY/2026-27/0009", date: "2026-11-20", partyLedger: "Vendor A", amount: 3000, mode: "bank", bills: [{ name: "VB-77", type: "Agst Ref", amount: 3000 }] }, opts);
    expect(v.ledgerEntries[0].amount).toBe(-3000);
    expect(v.ledgerEntries[0].bills?.[0].amount).toBe(-3000);
    expect(v.ledgerEntries[1]).toEqual({ ledger: "Bank Account", amount: 3000 });
    expect(v.typeName).toBe("Payment");
    expect(voucherBalance(v)).toBe(0);
  });
});

describe("masters and envelopes", () => {
  it("customer ledger: Sundry Debtors, bill-wise, GST details", () => {
    const xml = ledgerMasterXml({ kind: "customer", name: "ACME", gstin: TN_GSTIN, address: "12 Main Rd\nGuindy", city: "Chennai", creditDays: 30 }, "Tamil Nadu");
    expect(xml).toContain("<PARENT>Sundry Debtors</PARENT>");
    expect(xml).toContain("<ISBILLWISEON>Yes</ISBILLWISEON>");
    expect(xml).toContain(`<PARTYGSTIN>${TN_GSTIN}</PARTYGSTIN>`);
    expect(xml).toContain("<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>");
    expect(xml).toContain("<LEDSTATENAME>Tamil Nadu</LEDSTATENAME>");
    expect(xml).toContain("<ADDRESS>12 Main Rd</ADDRESS><ADDRESS>Guindy</ADDRESS><ADDRESS>Chennai</ADDRESS>");
    expect(xml).toContain("<BILLCREDITPERIOD>30 Days</BILLCREDITPERIOD>");
  });
  it("vendor ledger: Sundry Creditors, unregistered without GSTIN, state from GSTIN", () => {
    expect(ledgerMasterXml({ kind: "vendor", name: "V" }, "Tamil Nadu")).toContain("<GSTREGISTRATIONTYPE>Unregistered</GSTREGISTRATIONTYPE>");
    const ka = ledgerMasterXml({ kind: "vendor", name: "V", gstin: KA_GSTIN }, "Tamil Nadu");
    expect(ka).toContain("<PARENT>Sundry Creditors</PARENT>");
    expect(ka).toContain("<LEDSTATENAME>Karnataka</LEDSTATENAME>");
  });
  it("alter targets the old name and sets the new one", () => {
    const xml = ledgerMasterXml({ kind: "customer", name: "New Name", previousName: "Old Name" }, "Tamil Nadu", "Alter");
    expect(xml).toContain(`<LEDGER NAME="Old Name" ACTION="Alter">`);
    expect(xml).toContain("<NAME>New Name</NAME>");
  });
  it("stock item with HSN, unit and GST rate split", () => {
    const xml = stockItemXml({ name: "Pipe GI 150NB", uom: "Mtr", hsn: "7306", gstRate: 18 });
    expect(xml).toContain("<BASEUNITS>Mtr</BASEUNITS>");
    expect(xml).toContain("<HSNCODE>7306</HSNCODE>");
    expect(xml).toContain("<GSTRATEDUTYHEAD>Integrated Tax</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE>18</GSTRATE>");
    expect(xml).toContain("<GSTRATEDUTYHEAD>Central Tax</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE>9</GSTRATE>");
  });
  it("import envelope carries the company and the message; vouchers alter by voucher number", () => {
    const v = buildTradeVoucher(sale(), opts);
    const xml = importEnvelope("Vouchers", "Linga Bhairavi & Co", voucherXml(v, "Alter"));
    expect(requestKind(xml).kind).toBe("import");
    expect(xml).toContain("<TALLYREQUEST>Import Data</TALLYREQUEST>");
    expect(xml).toContain("<REPORTNAME>Vouchers</REPORTNAME>");
    expect(xml).toContain("<SVCURRENTCOMPANY>Linga Bhairavi &amp; Co</SVCURRENTCOMPANY>");
    expect(xml).toContain(`ACTION="Alter" OBJVIEW="Invoice Voucher View" DATE="20261115" TAGNAME="Voucher Number" TAGVALUE="LBE/INV/2026-27/0001"`);
    expect(xml).toContain(`REMOTEID="LBE-CRM-sales_invoice-1"`);
    const checks = validateImport(xml);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ kind: "VOUCHER", action: "Alter", errors: [] });
  });
  it("export requests: company list, receipts in a date range, debtor balances", () => {
    expect(requestKind(companyListRequest()).kind).toBe("export");
    expect(companyListRequest()).toContain("<TYPE>Company</TYPE>");
    const r = receiptsExportRequest("LBE", "2026-11-01", "2026-11-30");
    expect(r).toContain("<SVFROMDATE>20261101</SVFROMDATE><SVTODATE>20261130</SVTODATE>");
    expect(r).toContain("<TYPE>Voucher</TYPE>");
    expect(r).toContain("$$IsReceipt:$VoucherTypeName");
    // Tally may ignore SVFROMDATE/SVTODATE on a Voucher collection, so the range is also in the filter (as yyyymmdd numbers)
    expect(r).toContain("$$DayOfDate:$Date) &gt;= 20261101 AND");
    expect(r).toContain("&lt;= 20261130");
    expect(r).toContain("BILLALLOCATIONS".slice(0, 0) + "ALLLEDGERENTRIES.LIST");
    const b = ledgerBalancesExportRequest("LBE");
    expect(b).toContain("<CHILDOF>Sundry Debtors</CHILDOF>");
    expect(b).toContain("CLOSINGBALANCE");
  });
});

describe("validator (what the simulator checks)", () => {
  it("rejects an unbalanced voucher, a wrong sign flag, bad bills and a bad GSTIN", () => {
    const v = buildTradeVoucher(sale(), opts);
    const bad = voucherXml({ ...v, ledgerEntries: v.ledgerEntries.map((e, i) => (i === 1 ? { ...e, amount: e.amount + 1 } : e)) });
    const errs = validateImport(importEnvelope("Vouchers", "LBE", bad))[0].errors;
    expect(errs.some((e) => e.includes("does not balance"))).toBe(true);
    const flipped = voucherXml(v).replace("<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>", "<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>");
    expect(validateImport(importEnvelope("Vouchers", "LBE", flipped))[0].errors.some((e) => e.includes("ISDEEMEDPOSITIVE"))).toBe(true);
    const bills = voucherXml({ ...v, ledgerEntries: v.ledgerEntries.map((e, i) => (i === 0 ? { ...e, bills: [{ name: "X", type: "New Ref" as const, amount: -1 }] } : e)) });
    expect(validateImport(importEnvelope("Vouchers", "LBE", bills))[0].errors.some((e) => e.includes("Bill-wise"))).toBe(true);
    const led = ledgerMasterXml({ kind: "customer", name: "X", gstin: "33ABC" }, "Tamil Nadu");
    expect(validateImport(importEnvelope("All Masters", "LBE", led))[0].errors[0]).toContain("GSTIN");
  });
  it("accepts good masters", () => {
    const xml = importEnvelope("All Masters", "LBE", ledgerMasterXml({ kind: "customer", name: "A", gstin: TN_GSTIN }, "Tamil Nadu") + stockItemXml({ name: "B", uom: "Nos", gstRate: 18 }));
    expect(validateImport(xml).map((c) => [c.kind, c.errors.length])).toEqual([["LEDGER", 0], ["STOCKITEM", 0]]);
  });
});

describe("parser and responses", () => {
  it("is tolerant: comments, CDATA, processing instructions, self closing tags, unclosed tags, lower case", () => {
    const root = parseXml(`﻿<?xml version="1.0"?><!-- hi --><envelope><a x='1' y="2 &amp; 3"/><b><![CDATA[<raw & text>]]></b><c>&#65;&#x42;&#4;</c><d>open`);
    expect(findAll(root, "A")[0].attrs).toEqual({ X: "1", Y: "2 & 3" });
    expect(findAll(root, "B")[0].text).toBe("<raw & text>");
    expect(findAll(root, "C")[0].text).toBe("AB");
    expect(findAll(root, "D")[0].text).toBe("open");
    expect(parseXml("</x><y>1</z></y>").children[0].text).toBe("1");
    expect(() => parseXml(undefined as unknown as string)).not.toThrow();
  });
  it("reads a successful Tally import reply", () => {
    const r = parseImportResponse(`<RESPONSE><CREATED>1</CREATED><ALTERED>0</ALTERED><DELETED>0</DELETED><LASTVCHID>412</LASTVCHID><LASTMID>0</LASTMID><COMBINED>0</COMBINED><IGNORED>0</IGNORED><ERRORS>0</ERRORS><CANCELLED>0</CANCELLED><EXCEPTIONS>0</EXCEPTIONS></RESPONSE>`);
    expect(r).toMatchObject({ created: 1, altered: 0, errors: 0, lastVchId: "412", ok: true, messages: [] });
  });
  it("reads the Tally Prime wrapped reply", () => {
    const r = parseImportResponse(`<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DATA><IMPORTRESULT><CREATED>0</CREATED><ALTERED>2</ALTERED><ERRORS>0</ERRORS><EXCEPTIONS>0</EXCEPTIONS></IMPORTRESULT></DATA></BODY></ENVELOPE>`);
    expect(r).toMatchObject({ altered: 2, ok: true });
  });
  it("reads errors and line errors", () => {
    const r = parseImportResponse(`<RESPONSE><CREATED>0</CREATED><ALTERED>0</ALTERED><ERRORS>1</ERRORS><EXCEPTIONS>0</EXCEPTIONS><LINEERROR>Ledger 'Output CGST' does not exist!</LINEERROR></RESPONSE>`);
    expect(r.ok).toBe(false);
    expect(r.errors).toBe(1);
    expect(r.messages).toEqual(["Ledger 'Output CGST' does not exist!"]);
    const ex = parseImportResponse(`<RESPONSE><CREATED>0</CREATED><ERRORS>0</ERRORS><EXCEPTIONS>1</EXCEPTIONS></RESPONSE>`);
    expect(ex.ok).toBe(false);
    expect(ex.messages[0]).toContain("exception");
  });
  it("treats plain text, empty and STATUS 0 replies as failures", () => {
    expect(parseImportResponse("<RESPONSE>Unknown Request, cannot be processed</RESPONSE>")).toMatchObject({ ok: false, messages: ["Unknown Request, cannot be processed"] });
    expect(parseImportResponse("").ok).toBe(false);
    expect(parseImportResponse("<ENVELOPE><HEADER><STATUS>0</STATUS></HEADER><BODY><DATA><LINEERROR>Could not set 'SVCurrentCompany' to 'X'</LINEERROR></DATA></BODY></ENVELOPE>").messages[0]).toContain("SVCurrentCompany");
    expect(exportError("<RESPONSE>Unknown Request, cannot be processed</RESPONSE>")).toBe("Unknown Request, cannot be processed");
    expect(exportError("<ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>")).toBeNull();
  });
  const receiptsXml = `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DATA><COLLECTION>
    <VOUCHER REMOTEID="g-1" VCHTYPE="Receipt"><GUID>g-1</GUID><DATE>20261120</DATE><VOUCHERNUMBER>12</VOUCHERNUMBER>
      <PARTYLEDGERNAME>ACME &amp; Co</PARTYLEDGERNAME><NARRATION>NEFT</NARRATION>
      <ALLLEDGERENTRIES.LIST><LEDGERNAME>ACME &amp; Co</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>5000.00</AMOUNT>
        <BILLALLOCATIONS.LIST><NAME>LBE/INV/2026-27/0001</NAME><BILLTYPE>Agst Ref</BILLTYPE><AMOUNT>3000.00</AMOUNT></BILLALLOCATIONS.LIST>
        <BILLALLOCATIONS.LIST><NAME>LBE/INV/2026-27/0002</NAME><BILLTYPE>Agst Ref</BILLTYPE><AMOUNT>2000.00</AMOUNT></BILLALLOCATIONS.LIST>
      </ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST><LEDGERNAME>HDFC Bank</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-5000.00</AMOUNT></ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER VCHTYPE="Receipt"><DATE>20261121</DATE><VOUCHERNUMBER>13</VOUCHERNUMBER><NARRATION>Cheque for LBE/INV/2026-27/0003</NARRATION>
      <ALLLEDGERENTRIES.LIST><LEDGERNAME>Cash</LEDGERNAME><AMOUNT>-750.00</AMOUNT></ALLLEDGERENTRIES.LIST>
      <ALLLEDGERENTRIES.LIST><LEDGERNAME>Beta Ltd</LEDGERNAME><ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>750.00</AMOUNT></ALLLEDGERENTRIES.LIST>
    </VOUCHER>
    <VOUCHER VCHTYPE="Receipt"><GUID>g-3</GUID><DATE>20261122</DATE><ISCANCELLED>Yes</ISCANCELLED></VOUCHER>
  </COLLECTION></DATA></BODY></ENVELOPE>`;
  it("parses receipt vouchers with bill-wise lines and skips cancelled ones", () => {
    const rs = parseReceipts(receiptsXml);
    expect(rs).toHaveLength(2);
    expect(rs[0]).toMatchObject({ guid: "g-1", number: "12", date: "2026-11-20", party: "ACME & Co", amount: 5000 });
    expect(rs[0].bills).toEqual([
      { name: "LBE/INV/2026-27/0001", type: "Agst Ref", amount: 3000 },
      { name: "LBE/INV/2026-27/0002", type: "Agst Ref", amount: 2000 },
    ]);
    expect(rs[1]).toMatchObject({ party: "Beta Ltd", amount: 750, guid: "13|2026-11-21|Beta Ltd" });
  });
  it("parses debtor balances and company names", () => {
    const bal = parseLedgerBalances(`<ENVELOPE><BODY><DATA><COLLECTION><LEDGER NAME="ACME &amp; Co"><PARENT>Sundry Debtors</PARENT><CLOSINGBALANCE>-11800.00</CLOSINGBALANCE></LEDGER><LEDGER NAME="Beta"><CLOSINGBALANCE></CLOSINGBALANCE></LEDGER></COLLECTION></DATA></BODY></ENVELOPE>`);
    expect(bal).toEqual([{ name: "ACME & Co", parent: "Sundry Debtors", gstin: "", closing: -11800 }, { name: "Beta", parent: "", gstin: "", closing: 0 }]);
    expect(parseCompanies(`<COLLECTION><COMPANY NAME="LBE 2026-27"/><COMPANY><NAME>Other</NAME></COMPANY><COMPANY NAME="LBE 2026-27"/></COLLECTION>`)).toEqual(["LBE 2026-27", "Other"]);
  });

  describe("matching receipts to CRM invoices", () => {
    const invs = [
      { id: 1, number: "LBE/INV/2026-27/0001", outstanding: 2500, partyNames: ["ACME & Co"] },
      { id: 2, number: "LBE/INV/2026-27/0002", outstanding: 9000, partyNames: ["ACME & Co"] },
      { id: 3, number: "LBE/INV/2026-27/0003", outstanding: 500, partyNames: ["Beta Ltd"] },
      { id: 12, number: "LBE/INV/2026-27/00031", outstanding: 9000, partyNames: ["Beta Ltd"] },
    ];
    it("uses bill-wise references, capped at the outstanding", () => {
      const [r] = parseReceipts(receiptsXml);
      const m = matchReceipt(r, invs);
      expect(m.allocations).toEqual([
        { invoiceId: 1, number: "LBE/INV/2026-27/0001", amount: 2500, via: "bill" },
        { invoiceId: 2, number: "LBE/INV/2026-27/0002", amount: 2000, via: "bill" },
      ]);
      expect(m.unallocated).toBe(500);
    });
    it("falls back to the narration with whole-number matching", () => {
      const r = parseReceipts(receiptsXml)[1];
      const m = matchReceipt(r, invs);
      expect(m.allocations).toEqual([{ invoiceId: 3, number: "LBE/INV/2026-27/0003", amount: 500, via: "narration" }]);
      expect(m.unallocated).toBe(250);
    });
    it("ignores invoices of another party and unknown numbers", () => {
      const r = { ...parseReceipts(receiptsXml)[1], party: "ACME & Co" };
      expect(matchReceipt(r, invs)).toMatchObject({ allocations: [], partyMismatch: ["LBE/INV/2026-27/0003"] });
      expect(matchReceipt({ ...r, narration: "nothing here" }, invs).allocations).toEqual([]);
    });
  });
});

describe("settings", () => {
  it("defaults are valid and partial stored values are merged", () => {
    expect(tallyConfigSchema.safeParse(DEFAULT_TALLY_CONFIG).success).toBe(true);
    const c = normalizeConfig({ enabled: true, mode: "demo", ledgers: { sales: "Sales GST 18%" }, push: { customers: false } });
    expect(c.enabled).toBe(true);
    expect(c.ledgers.sales).toBe("Sales GST 18%");
    expect(c.ledgers.bank).toBe(DEFAULT_LEDGERS.bank);
    expect(c.push.customers).toBe(false);
    expect(c.push.sales).toBe(true);
    expect(normalizeConfig("garbage").enabled).toBe(false);
  });
  it("live mode needs an address and a company; bad and internal addresses are refused", () => {
    expect(tallyConfigSchema.safeParse({ ...DEFAULT_TALLY_CONFIG, enabled: true, mode: "live" }).success).toBe(false);
    const ok = { ...DEFAULT_TALLY_CONFIG, enabled: true, mode: "live" as const, url: "https://tally.example.com:9443", company: "LBE" };
    expect(tallyConfigSchema.safeParse(ok).success).toBe(true);
    for (const url of ["ftp://x", "http://localhost:9000", "http://127.0.0.1:9000", "http://169.254.169.254/", "http://user:pw@x.com", "not a url"]) {
      expect(tallyConfigSchema.safeParse({ ...ok, url }).success).toBe(false);
    }
    expect(blockedHost("[::1]")).toBe(true);
    expect(blockedHost("203.0.113.10")).toBe(false);
  });
});

describe("sync engine against the demo Tally (seeded in-memory database)", () => {
  it("pushes, pulls receipts idempotently and skips unchanged records on the next run", async () => {
    const { freshSeededDb } = await import("./integration/helpers");
    const { runTallySync } = await import("@/lib/tally/sync");
    const { loadTallyConfig } = await import("@/lib/tally/config");
    const schema = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    const t = await freshSeededDb();
    try {
      const cfg = await loadTallyConfig(t.db);
      expect(cfg).toMatchObject({ enabled: true, mode: "demo", direction: "pull" });
      // this test checks sending, so it picks 2-way Tally sync
      const { saveTallyConfig } = await import("@/lib/tally/config");
      await saveTallyConfig(t.db, { ...cfg, direction: "both" });
      const seededRuns = await t.db.select().from(schema.tallySyncRuns);
      expect(seededRuns.length).toBe(3);
      expect(seededRuns.some((r) => r.status === "partial")).toBe(true);

      const first = await runTallySync(t.db, { trigger: "manual" });
      const sent = Object.values(first.counts.pushed).reduce((s, n) => s + n, 0);
      expect(sent).toBeGreaterThan(0);
      // every failure must be one of our own data checks, never a voucher the simulator refused
      for (const e of first.errors.filter((x) => x.level === "error")) expect(e.message).toMatch(/GSTIN|Skipped/);
      expect(first.counts.balances?.rows.length ?? 0).toBeGreaterThan(0);

      // the simulator returns 2 part payments against the oldest open invoices (one by bill reference, one by narration)
      expect(first.counts.pulled.applied).toBe(2);
      const pulled = await t.db.select().from(schema.tallyLinks).where(eq(schema.tallyLinks.hash, "pulled"));
      expect(pulled.length).toBe(2);
      for (const l of pulled) {
        const [p] = await t.db.select().from(schema.payments).where(eq(schema.payments.id, l.entityId));
        expect(p.direction).toBe("in");
        const [inv] = await t.db.select().from(schema.salesInvoices).where(eq(schema.salesInvoices.id, p.salesInvoiceId!));
        expect(Number(inv.paidAmount)).toBeGreaterThanOrEqual(Number(p.amount));
        expect(["partially_paid", "paid"]).toContain(inv.status);
      }

      const second = await runTallySync(t.db, { trigger: "manual" });
      expect(Object.values(second.counts.pushed).reduce((s, n) => s + n, 0)).toBe(0);
      expect(second.counts.pulled.applied).toBe(0);
      expect(second.counts.skipped).toBeGreaterThan(0);
      const pulledAfter = await t.db.select().from(schema.tallyLinks).where(eq(schema.tallyLinks.hash, "pulled"));
      expect(pulledAfter.length).toBe(pulled.length);
    } finally {
      await t.close();
    }
  }, 300_000);
});
