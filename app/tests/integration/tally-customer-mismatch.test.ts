/**
 * v10 customer checks (meeting 31 Dec 2026): a CRM invoice matched to a Tally voucher by number but on another customer
 * is reported as "Customer name differs from Tally"; a Tally customer with no exact match that looks like a hand-typed
 * CRM customer is reported as a possible duplicate. Flag only: nothing in the CRM is renamed, merged or re-pointed, and
 * nothing is ever written to Tally. All names and GSTINs are made up.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import * as schema from "@/db/schema";
import { addDays, todayIST } from "@/lib/format";
import { loadTallyConfig, saveTallyConfig } from "@/lib/tally/config";
import { simulateTally } from "@/lib/tally/simulator";
import { runTallySync } from "@/lib/tally/sync";
import { requestKind, tallyAmount, tallyDate, xmlEscape } from "@/lib/tally/xml";
import {
  makeDuplicateFinder, normaliseGstin, normalisePartyName, partiesDiffer, partyNameSimilarity, samePartyName,
} from "@/lib/tally-duplicates";
import { freshSeededDb, type TestDb } from "./helpers";

describe("party name helpers", () => {
  it("normalises case, punctuation and company noise words", () => {
    expect(normalisePartyName("M/s. Marigold Meadows (P) Ltd.")).toBe("marigold meadows");
    expect(normalisePartyName("MARIGOLD MEADOWS PRIVATE LIMITED")).toBe("marigold meadows");
    expect(normalisePartyName("Rao & Sons Pvt. Ltd")).toBe("rao and sons");
    expect(normaliseGstin(" 33aaacc1234f1z5 ")).toBe("33AAACC1234F1Z5");
    expect(samePartyName("A.B.C. Traders", "ABC Traders")).toBe(true);
    expect(samePartyName("marigold medaow", "Marigold Meadows Club and Resort Pvt Ltd")).toBe(false);
  });

  it("decides when the CRM customer is not the Tally party", () => {
    const crm = { id: 7, name: "marigold medaow", gstin: null };
    expect(partiesDiffer(crm, { name: "Marigold Meadows Club and Resort Pvt Ltd", gstin: "33AAACC1234F1Z5" })).toBe(true);
    // same record (resolved through its Tally link) is never a difference
    expect(partiesDiffer(crm, { name: "Marigold Meadows Club and Resort Pvt Ltd", gstin: null, crmId: 7 })).toBe(false);
    // punctuation and case only
    expect(partiesDiffer({ id: 1, name: "Bluewater Marine Services Pvt. Ltd.", gstin: null }, { name: "BLUEWATER MARINE SERVICES PRIVATE LIMITED", gstin: null })).toBe(false);
    // same GSTIN, different spelling
    expect(partiesDiffer({ id: 2, name: "Kestrel Logistics", gstin: "33AAKCK5678L1Z2" }, { name: "Kestral Logistix India", gstin: "33aakck5678l1z2" })).toBe(false);
    // same name, different GSTIN
    expect(partiesDiffer({ id: 3, name: "Kestrel Logistics", gstin: "33AAKCK5678L1Z2" }, { name: "Kestrel Logistics", gstin: "29AAKCK5678L1Z9" })).toBe(true);
  });

  it("scores look-alike names and ignores different parties that share common words", () => {
    expect(partyNameSimilarity("marigold medaow", "Marigold Meadows Club and Resort Pvt Ltd")).toBeGreaterThanOrEqual(0.8);
    expect(partyNameSimilarity("Marigold Maedows", "MARIGOLD MEADOWS")).toBeGreaterThanOrEqual(0.8);
    expect(partyNameSimilarity("Sri Murugan Traders", "Sri Balaji Traders")).toBeLessThan(0.8);
    expect(partyNameSimilarity("Chennai Silks", "Chennai Fire Works")).toBeLessThan(0.8);
    expect(partyNameSimilarity("Ace", "Ace Hotels and Resorts")).toBeLessThan(0.8);
  });

  it("finds a hand-typed customer without GSTIN, or one with the same GSTIN, and skips linked ones", () => {
    const find = makeDuplicateFinder([
      { id: 1, name: "marigold medaow", gstin: null },
      { id: 2, name: "Marigold Meadows (old)", gstin: null, linked: true },
      { id: 3, name: "Marigold Meadows Club", gstin: "33AAACC1234F1Z5" },
      { id: 4, name: "Sri Balaji Traders", gstin: null },
    ]);
    const hits = find({ name: "Marigold Meadows Club and Resort Pvt Ltd", gstin: "33AAACC1234F1Z5" });
    expect(hits.map((h) => [h.id, h.reason])).toEqual([[3, "gstin"], [1, "name"]]);
    expect(find({ name: "Sri Murugan Traders", gstin: null })).toEqual([]);
  });
});

// ------------------------------------------------------------------ against a scripted Tally

let t: TestDb;
const sent: string[] = [];
const day = addDays(todayIST(), -3);
const ids = { medaow: 0, bluewater: 0, kestrel: 0, other: 0 };
const inv = { cm1: 0, cm2: 0, cm3: 0 };

/** Tally ledgers of this scenario (Sundry Debtors plus the few the vouchers use). */
const LEDGERS: { name: string; parent: string; gstin?: string }[] = [
  { name: "Marigold Meadows Club and Resort Pvt Ltd", parent: "Sundry Debtors", gstin: "33AAACC1234F1Z5" },
  { name: "BLUEWATER MARINE SERVICES PRIVATE LIMITED", parent: "Sundry Debtors" },
  { name: "Kestral Logistix India Pvt Ltd", parent: "Sundry Debtors", gstin: "33AAKCK5678L1Z2" },
  { name: "Sales Account", parent: "Sales Accounts" }, { name: "Output CGST", parent: "Duties & Taxes" }, { name: "Output SGST", parent: "Duties & Taxes" },
];
/** sales vouchers: same numbers as the CRM invoices typed by hand */
const VOUCHERS: { guid: string; number: string; party: string }[] = [
  { guid: "cm-sale-1", number: "INV-CM-1", party: "Marigold Meadows Club and Resort Pvt Ltd" },
  { guid: "cm-sale-2", number: "INV-CM-2", party: "BLUEWATER MARINE SERVICES PRIVATE LIMITED" },
  { guid: "cm-sale-3", number: "INV-CM-3", party: "Kestral Logistix India Pvt Ltd" },
];

const wrap = (inner: string) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC></DESC><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;
const le = (ledger: string, amount: number, party = false) =>
  `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xmlEscape(ledger)}</LEDGERNAME><ISPARTYLEDGER>${party ? "Yes" : "No"}</ISPARTYLEDGER><AMOUNT>${tallyAmount(amount)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;

/** The demo Tally, except for the ledgers and vouchers of this scenario. */
async function scripted(xml: string): Promise<string> {
  sent.push(xml);
  if (xml.includes("<ID>LBE Import Ledgers</ID>")) {
    return wrap(LEDGERS.map((l) => `<LEDGER NAME="${xmlEscape(l.name)}"><PARENT>${xmlEscape(l.parent)}</PARENT>${l.gstin ? `<PARTYGSTIN>${l.gstin}</PARTYGSTIN>` : ""}</LEDGER>`).join(""));
  }
  if (xml.includes("<ID>LBE Import Vouchers</ID>")) {
    const from = /<SVFROMDATE>(\d{8})<\/SVFROMDATE>/.exec(xml)?.[1] ?? "";
    const to = /<SVTODATE>(\d{8})<\/SVTODATE>/.exec(xml)?.[1] ?? "";
    const d = tallyDate(day);
    if (!(d >= from && d <= to)) return wrap("");
    return wrap(VOUCHERS.map((v) => `<VOUCHER VCHTYPE="Sales"><GUID>${v.guid}</GUID><ALTERID>21</ALTERID><DATE>${d}</DATE><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><VOUCHERNUMBER>${v.number}</VOUCHERNUMBER><PARTYLEDGERNAME>${xmlEscape(v.party)}</PARTYLEDGERNAME><ISCANCELLED>No</ISCANCELLED>`
      + le(v.party, -1180, true) + le("Sales Account", 1000) + le("Output CGST", 90) + le("Output SGST", 90) + `</VOUCHER>`).join(""));
  }
  return simulateTally(t.db, xml);
}

const customerRows = async () => (await t.db.select({ id: schema.customers.id, name: schema.customers.name, gstin: schema.customers.gstin }).from(schema.customers)
  .where(inArray(schema.customers.id, Object.values(ids)))).sort((a, b) => a.id - b.id);
const invoiceRows = async () => (await t.db.select({ id: schema.salesInvoices.id, number: schema.salesInvoices.number, customerId: schema.salesInvoices.customerId })
  .from(schema.salesInvoices).where(inArray(schema.salesInvoices.id, Object.values(inv)))).sort((a, b) => a.id - b.id);

beforeAll(async () => {
  t = await freshSeededDb();
  const cfg = { ...(await loadTallyConfig(t.db)), enabled: true, mode: "demo" as const, direction: "pull" as const };
  await saveTallyConfig(t.db, cfg);
  const add = async (name: string, gstin: string | null) =>
    (await t.db.insert(schema.customers).values({ name, gstin, state: "Tamil Nadu" }).returning({ id: schema.customers.id }))[0].id;
  // typed by hand in the CRM: a misspelt short name without GSTIN, punctuation only, a spelling that differs but the same GSTIN
  ids.medaow = await add("marigold medaow", null);
  ids.bluewater = await add("Bluewater Marine Services Pvt. Ltd.", null);
  ids.kestrel = await add("Kestrel Logistics", "33AAKCK5678L1Z2");
  ids.other = await add("Sri Balaji Traders", null);
  const bill = async (number: string, customerId: number) =>
    (await t.db.insert(schema.salesInvoices).values({ company: "lbe", number, customerId, invoiceDate: day, dueDate: addDays(day, 30), subtotal: 1000, taxAmount: 180, total: 1180, status: "issued", docType: "tax_invoice" })
      .returning({ id: schema.salesInvoices.id }))[0].id;
  inv.cm1 = await bill("INV-CM-1", ids.medaow);
  inv.cm2 = await bill("INV-CM-2", ids.bluewater);
  inv.cm3 = await bill("INV-CM-3", ids.kestrel);
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("customer checks in the Tally import", () => {
  let customersBefore: Awaited<ReturnType<typeof customerRows>>;
  let invoicesBefore: Awaited<ReturnType<typeof invoiceRows>>;

  it("a preview flags the invoice on a different customer and the look-alike customer, and writes nothing", async () => {
    customersBefore = await customerRows();
    invoicesBefore = await invoiceRows();
    const nCustomers = (await t.db.select({ id: schema.customers.id }).from(schema.customers)).length;
    const p = await runTallySync(t.db, { trigger: "preview", transport: scripted });

    expect(p.counts.customerMismatches).toEqual([{
      invoiceId: inv.cm1, invoiceNo: "INV-CM-1", company: "lbe", customerId: ids.medaow, customerName: "marigold medaow", customerGstin: null,
      tallyParty: "Marigold Meadows Club and Resort Pvt Ltd", tallyGstin: "33AAACC1234F1Z5",
    }]);
    expect(p.counts.customerMismatchTotal).toBe(1);
    const dup = (p.counts.possibleDuplicates ?? []).find((d) => d.tallyName === "Marigold Meadows Club and Resort Pvt Ltd");
    expect(dup).toMatchObject({ customerId: ids.medaow, customerName: "marigold medaow", reason: "name", createdId: null });
    expect((p.counts.possibleDuplicates ?? []).some((d) => d.customerId === ids.other)).toBe(false);
    expect(p.summary).toMatch(/1 invoice with a customer name that differs from Tally/);
    expect(p.summary).toMatch(/possible duplicate customer/);

    expect((await t.db.select({ id: schema.customers.id }).from(schema.customers)).length).toBe(nCustomers);
    expect(await customerRows()).toEqual(customersBefore);
    expect(await invoiceRows()).toEqual(invoicesBefore);
  }, 300_000);

  it("a real run flags the same, never renames or re-points anything, and never writes to Tally", async () => {
    sent.length = 0;
    const r = await runTallySync(t.db, { trigger: "manual", transport: scripted });
    expect(sent.some((x) => requestKind(x).kind === "import")).toBe(false);
    expect(r.errors.filter((e) => e.level === "error")).toEqual([]);

    // matched by number: no second copy of any of the three invoices
    expect(r.counts.imported?.sales ?? 0).toBe(0);
    expect(r.counts.imported?.matched ?? 0).toBeGreaterThanOrEqual(3);

    const flagged = (r.counts.customerMismatches ?? []).map((m) => m.invoiceNo);
    expect(flagged).toEqual(["INV-CM-1"]); // INV-CM-2 (punctuation only) and INV-CM-3 (same GSTIN) are not flagged

    // existing behaviour kept: the Tally ledger with no exact match is still created, and reported as a possible duplicate
    const [created] = await t.db.select().from(schema.customers).where(eq(schema.customers.name, "Marigold Meadows Club and Resort Pvt Ltd"));
    expect(created).toBeTruthy();
    const dup = (r.counts.possibleDuplicates ?? []).find((d) => d.tallyName === "Marigold Meadows Club and Resort Pvt Ltd" && d.customerId === ids.medaow);
    expect(dup).toMatchObject({ reason: "name", createdId: created.id });

    // nothing renamed, merged or re-pointed
    expect((await customerRows()).map((c) => [c.id, c.name])).toEqual(customersBefore.map((c) => [c.id, c.name]));
    const medaow = (await customerRows()).find((c) => c.id === ids.medaow)!;
    expect(medaow.gstin).toBeNull();
    expect(await invoiceRows()).toEqual(invoicesBefore);
  }, 300_000);

  it("the next run still reports the invoice until the customer is fixed, then stops", async () => {
    const r = await runTallySync(t.db, { trigger: "manual", transport: scripted });
    expect((r.counts.customerMismatches ?? []).map((m) => m.invoiceNo)).toEqual(["INV-CM-1"]);
    // the new Tally customer is linked now, so it is not reported as a duplicate again
    expect(r.counts.possibleDuplicates ?? []).toEqual([]);

    // the owner corrects the hand-typed customer in the CRM to match Tally
    await t.db.update(schema.customers).set({ name: "Marigold Meadows Club & Resort Pvt. Ltd.", gstin: "33AAACC1234F1Z5" }).where(eq(schema.customers.id, ids.medaow));
    const r2 = await runTallySync(t.db, { trigger: "manual", transport: scripted });
    expect(r2.counts.customerMismatches ?? []).toEqual([]);
    expect((await invoiceRows()).find((i) => i.id === inv.cm1)?.customerId).toBe(ids.medaow);
  }, 300_000);
});
