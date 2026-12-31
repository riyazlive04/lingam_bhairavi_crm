/**
 * v10 vendor checks (meeting 31 Dec 2026, "the same case applies to Vendor as well"): a CRM purchase bill with the
 * supplier invoice number of a Tally purchase voucher but on another vendor is reported as "Vendor name differs from
 * Tally"; a Tally supplier with no exact match that looks like a hand-typed CRM vendor is reported as a possible
 * duplicate vendor. Flag only: nothing in the CRM is renamed, merged or re-pointed, and nothing is written to Tally.
 * All names and GSTINs are made up.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import * as schema from "@/db/schema";
import { addDays, todayIST } from "@/lib/format";
import { loadTallyConfig, saveTallyConfig } from "@/lib/tally/config";
import { simulateTally } from "@/lib/tally/simulator";
import { checksText, runTallySync } from "@/lib/tally/sync";
import { requestKind, tallyAmount, tallyDate, xmlEscape } from "@/lib/tally/xml";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CustomerChecks, customerCheckCount } from "@/app/(app)/integrations/tally/_components/customer-checks";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
const sent: string[] = [];
const day = addDays(todayIST(), -3);
const ids = { tubewrks: 0, vasanth: 0, other: 0 };
const bill = { bh: 0, ss: 0, ot: 0 };

const LEDGERS: { name: string; parent: string; gstin?: string }[] = [
  { name: "Kovai Tubeworks Pvt Ltd", parent: "Sundry Creditors", gstin: "33AABCB1111C1Z5" },
  { name: "VASANTH STEELS PRIVATE LIMITED", parent: "Sundry Creditors" },
  { name: "Purchase Account", parent: "Purchase Accounts" }, { name: "Input CGST", parent: "Duties & Taxes" }, { name: "Input SGST", parent: "Duties & Taxes" },
];
/** purchase vouchers: the supplier's bill number (REFERENCE) is the one typed on the CRM bill */
const VOUCHERS: { guid: string; ref: string; party: string }[] = [
  { guid: "vc-pur-1", ref: "BH-101", party: "Kovai Tubeworks Pvt Ltd" },
  { guid: "vc-pur-2", ref: "SS-7", party: "VASANTH STEELS PRIVATE LIMITED" },
];

const wrap = (inner: string) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC></DESC><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;
const le = (ledger: string, amount: number, party = false) =>
  `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xmlEscape(ledger)}</LEDGERNAME><ISPARTYLEDGER>${party ? "Yes" : "No"}</ISPARTYLEDGER><AMOUNT>${tallyAmount(amount)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;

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
    return wrap(VOUCHERS.map((v, i) => `<VOUCHER VCHTYPE="Purchase"><GUID>${v.guid}</GUID><ALTERID>${31 + i}</ALTERID><DATE>${d}</DATE><VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME><VOUCHERNUMBER>${i + 1}</VOUCHERNUMBER><REFERENCE>${v.ref}</REFERENCE><PARTYLEDGERNAME>${xmlEscape(v.party)}</PARTYLEDGERNAME><ISCANCELLED>No</ISCANCELLED>`
      + le(v.party, 1180, true) + le("Purchase Account", -1000) + le("Input CGST", -90) + le("Input SGST", -90) + `</VOUCHER>`).join(""));
  }
  return simulateTally(t.db, xml);
}

const vendorRows = async () => (await t.db.select({ id: schema.vendors.id, name: schema.vendors.name, gstin: schema.vendors.gstin }).from(schema.vendors)
  .where(inArray(schema.vendors.id, Object.values(ids)))).sort((a, b) => a.id - b.id);
const billRows = async () => (await t.db.select({ id: schema.purchaseInvoices.id, invoiceNo: schema.purchaseInvoices.invoiceNo, vendorId: schema.purchaseInvoices.vendorId, status: schema.purchaseInvoices.status })
  .from(schema.purchaseInvoices).where(inArray(schema.purchaseInvoices.id, Object.values(bill)))).sort((a, b) => a.id - b.id);

beforeAll(async () => {
  t = await freshSeededDb();
  const cfg = { ...(await loadTallyConfig(t.db)), enabled: true, mode: "demo" as const, direction: "pull" as const };
  await saveTallyConfig(t.db, cfg);
  const add = async (name: string, gstin: string | null) => (await t.db.insert(schema.vendors).values({ name, gstin }).returning({ id: schema.vendors.id }))[0].id;
  // typed by hand in the CRM: a misspelt short name without GSTIN, punctuation only, and an unrelated supplier
  ids.tubewrks = await add("kovai tubewrks", null);
  ids.vasanth = await add("Vasanth Steels Pvt. Ltd.", null);
  ids.other = await add("Kaveri Valves", null);
  const add_bill = async (invoiceNo: string, vendorId: number) =>
    (await t.db.insert(schema.purchaseInvoices).values({ company: "lbe", vendorId, invoiceNo, invoiceDate: day, dueDate: addDays(day, 30), subtotal: 1000, taxAmount: 180, total: 1180, status: "posted" })
      .returning({ id: schema.purchaseInvoices.id }))[0].id;
  bill.bh = await add_bill("BH-101", ids.tubewrks);
  bill.ss = await add_bill("SS-7", ids.vasanth);
  bill.ot = await add_bill("KV-55", ids.other);
}, 120_000);
afterAll(async () => { await t?.close(); });

describe("vendor checks in the Tally import", () => {
  let vendorsBefore: Awaited<ReturnType<typeof vendorRows>>;
  let billsBefore: Awaited<ReturnType<typeof billRows>>;

  it("summary text counts the vendor lists", () => {
    expect(checksText({ vendorMismatchTotal: 1, possibleVendorDuplicateTotal: 2 })).toEqual([
      "1 purchase bill with a vendor name that differs from Tally", "2 possible duplicate vendors",
    ]);
  });

  it("a preview flags the bill on a differently spelt vendor and the look-alike vendors, and writes nothing", async () => {
    vendorsBefore = await vendorRows();
    billsBefore = await billRows();
    const nVendors = (await t.db.select({ id: schema.vendors.id }).from(schema.vendors)).length;
    const p = await runTallySync(t.db, { trigger: "preview", transport: scripted });

    expect(p.counts.vendorMismatches).toEqual([{
      purchaseId: bill.bh, invoiceNo: "BH-101", company: "lbe", vendorId: ids.tubewrks, vendorName: "kovai tubewrks", vendorGstin: null,
      tallyParty: "Kovai Tubeworks Pvt Ltd", tallyGstin: "33AABCB1111C1Z5",
    }]); // SS-7 differs by punctuation only: not flagged
    const dups = p.counts.possibleVendorDuplicates ?? [];
    expect(dups.find((d) => d.tallyName === "Kovai Tubeworks Pvt Ltd")).toMatchObject({ vendorId: ids.tubewrks, reason: "name", createdId: null });
    expect(dups.some((d) => d.vendorId === ids.other)).toBe(false);
    expect(p.summary).toMatch(/1 purchase bill with a vendor name that differs from Tally/);
    expect(p.summary).toMatch(/possible duplicate vendor/);

    // the Tally page lists both, linking the bill and the vendor only for people who may open them
    expect(customerCheckCount(p.counts)).toBeGreaterThanOrEqual(2);
    const html = renderToStaticMarkup(createElement(CustomerChecks, { counts: p.counts, canOpenCustomers: true, canOpenVendors: true, canOpenPurchases: true }));
    expect(html).toContain("Vendor name differs from Tally: 1 purchase bill");
    expect(html).toContain(`href="/purchases/${bill.bh}"`);
    expect(html).toContain(`href="/vendors/${ids.tubewrks}"`);
    expect(html).toContain("Tally party: <span class=\"text-ink\">Kovai Tubeworks Pvt Ltd</span>");
    expect(html).toMatch(/Possible duplicate vendors: \d/);
    const plain = renderToStaticMarkup(createElement(CustomerChecks, { counts: p.counts, canOpenCustomers: false }));
    expect(plain).not.toContain("/vendors/");
    expect(plain).not.toContain("/purchases/");
    // no customer noise from a purchase-only Tally
    expect(p.counts.customerMismatches ?? []).toEqual([]);

    expect((await t.db.select({ id: schema.vendors.id }).from(schema.vendors)).length).toBe(nVendors);
    expect(await vendorRows()).toEqual(vendorsBefore);
    expect(await billRows()).toEqual(billsBefore);
  }, 300_000);

  it("a real run flags the same, never renames, merges or re-points anything, and never writes to Tally", async () => {
    sent.length = 0;
    const r = await runTallySync(t.db, { trigger: "manual", transport: scripted });
    expect(sent.some((x) => requestKind(x).kind === "import")).toBe(false);
    expect(r.errors.filter((e) => e.level === "error")).toEqual([]);
    expect((r.counts.vendorMismatches ?? []).map((m) => m.invoiceNo)).toEqual(["BH-101"]);
    const [created] = await t.db.select().from(schema.vendors).where(eq(schema.vendors.name, "Kovai Tubeworks Pvt Ltd"));
    expect(created).toBeTruthy();
    expect((r.counts.possibleVendorDuplicates ?? []).find((d) => d.vendorId === ids.tubewrks)).toMatchObject({ createdId: created.id });

    expect((await vendorRows()).map((v) => [v.id, v.name, v.gstin])).toEqual(vendorsBefore.map((v) => [v.id, v.name, v.gstin]));
    expect(await billRows()).toEqual(billsBefore);
  }, 300_000);

  it("the next run still reports the hand-typed bill until it is fixed, then stops", async () => {
    const r = await runTallySync(t.db, { trigger: "manual", transport: scripted });
    expect((r.counts.vendorMismatches ?? []).map((m) => [m.invoiceNo, m.purchaseId])).toEqual([["BH-101", bill.bh]]);
    expect(r.counts.possibleVendorDuplicates ?? []).toEqual([]); // the new Tally vendor is linked now

    // the owner cancels the hand-typed bill (the copy from Tally stays)
    await t.db.update(schema.purchaseInvoices).set({ status: "cancelled" }).where(eq(schema.purchaseInvoices.id, bill.bh));
    const r2 = await runTallySync(t.db, { trigger: "manual", transport: scripted });
    expect(r2.counts.vendorMismatches ?? []).toEqual([]);
  }, 300_000);
});
