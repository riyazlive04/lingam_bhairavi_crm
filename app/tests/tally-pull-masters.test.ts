/**
 * One-way Tally → CRM pull of masters (customer / vendor ledgers, stock items) and the differences to review.
 * Pure parsing and comparison first, then seeded in-memory databases with the demo Tally and with a fake Tally.
 * Maintainer: Sirah Digital.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import * as s from "@/db/schema";
import { loadTallyConfig } from "@/lib/tally/config";
import {
  CUSTOMERS_COLLECTION, ITEMS_COLLECTION, VENDORS_COLLECTION, cityFromLine, compareParty, ledgerMastersRequest, parseLedgerMasters,
  parseStockItemMasters, pullItems, pullParties, stockItemsRequest, tallyPartyValues,
} from "@/lib/tally/pull/masters";
import { DiffError, listOpenDiffs, normValue, planDiff, resolveDiff, resolveDiffs, sameValue, type DiffRow, type FieldCompare } from "@/lib/tally/pull/diffs";
import { SIM_DIFF_PHONE, SIM_SAMPLE_CUSTOMER, SIM_SAMPLE_ITEM, SIM_SAMPLE_VENDOR, mastersSimHandlers } from "@/lib/tally/pull/sim-masters";
import type { PullCounts, PullCtx, PullDocKey, SyncCounts, Transport } from "@/lib/tally/pull/types";
import type { PullState } from "@/lib/tally/pull/state";
import { childText, findFirst, requestKind, xmlEscape } from "@/lib/tally/xml";
import { freshSeededDb, scalar, type TestDb } from "./integration/helpers";

const wrap = (inner: string) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC></DESC><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;
const collectionOf = (xml: string) => {
  const { kind, root } = requestKind(xml);
  if (kind !== "export") throw new Error("the masters pull must only send export requests");
  return { id: childText(findFirst(root, "HEADER")!, "ID"), root };
};

async function makeCtx(db: DB, o: { send: Transport; dryRun?: boolean; scope?: "full" | "changes"; state?: PullState }): Promise<PullCtx> {
  const counts: SyncCounts = { pushed: {}, skipped: 0, failed: 0, pulled: { receipts: 0, applied: 0, amount: 0, alreadyIn: 0, unmatched: 0 }, pulledDocs: {}, warnings: 0, balances: null };
  return {
    db, cfg: await loadTallyConfig(db), send: o.send, companyState: "Tamil Nadu", dryRun: !!o.dryRun, scope: o.scope ?? "full",
    deadline: Date.now() + 120_000, today: "2026-12-16", counts, errors: [], plan: [],
    state: o.state ? { alterIds: { ...o.state.alterIds } } : { alterIds: {} }, cache: new Map(),
  };
}

async function pull(db: DB, o: Parameters<typeof makeCtx>[1]) {
  const ctx = await makeCtx(db, o);
  await pullParties(ctx);
  await pullItems(ctx);
  return ctx;
}

const ZERO: PullCounts = { read: 0, created: 0, updated: 0, cancelled: 0, unchanged: 0, flagged: 0, unlinked: 0, failed: 0 };
const cnt = (ctx: PullCtx, key: PullDocKey) => ({ ...ZERO, ...(ctx.counts.pulledDocs?.[key] ?? {}) });

async function tableCounts(t: TestDb) {
  const q = (sql: string) => scalar(t.client, sql);
  return {
    customers: await q("select count(*) from customers"), vendors: await q("select count(*) from vendors"), items: await q("select count(*) from items"),
    links: await q("select count(*) from tally_links"), diffs: await q("select count(*) from tally_diffs"), audit: await q("select count(*) from audit_log"),
  };
}

// ================================================================ pure

const LEDGERS = wrap([
  `<LEDGER NAME="Arul Fire Services &amp; Co" RESERVEDNAME=""><GUID>abc-1</GUID><ALTERID> 42</ALTERID><PARENT>Sundry Debtors</PARENT>`,
  `<ADDRESS.LIST TYPE="String"><ADDRESS>No 5, Bagalur Road</ADDRESS><ADDRESS>Hosur - 635109</ADDRESS></ADDRESS.LIST>`,
  `<LEDSTATENAME>Tamil Nadu</LEDSTATENAME><PINCODE>635109</PINCODE><PARTYGSTIN>33aabca1234b1z5</PARTYGSTIN>`,
  `<LEDGERPHONE>04344-222333</LEDGERPHONE><LEDGERMOBILE>+91 98400 12345</LEDGERMOBILE><EMAIL>arul@example.com, accounts@example.com</EMAIL><LEDGERCONTACT>Arul  Kumar</LEDGERCONTACT></LEDGER>`,
  `<LEDGER><NAME.LIST TYPE="String"><NAME>Kumar Traders</NAME><NAME>KT</NAME></NAME.LIST><GUID>abc-2</GUID><ALTERID>7</ALTERID><PARENT>Debtors - Bengaluru</PARENT>`,
  `<LEDGSTREGDETAILS.LIST><APPLICABLEFROM>20170701</APPLICABLEFROM><GSTIN>33AABCA1234B1Z5</GSTIN><STATE>Tamil Nadu</STATE></LEDGSTREGDETAILS.LIST>`,
  `<LEDGSTREGDETAILS.LIST><APPLICABLEFROM>20240401</APPLICABLEFROM><GSTIN>29AAKFK1156E1Z5</GSTIN><STATE>Karnataka</STATE></LEDGSTREGDETAILS.LIST>`,
  `<LEDMAILINGDETAILS.LIST><APPLICABLEFROM>20240401</APPLICABLEFROM><ADDRESS.LIST TYPE="String"><ADDRESS>12 MG Road</ADDRESS></ADDRESS.LIST><PINCODE>560001</PINCODE><STATE>Karnataka</STATE></LEDMAILINGDETAILS.LIST>`,
  `</LEDGER>`,
].join(""));

const ITEMS = wrap([
  `<STOCKITEM NAME="ABC Extinguisher 6 Kg"><GUID>s-1</GUID><ALTERID>11</ALTERID><PARENT>Extinguishers</PARENT><BASEUNITS>Nos</BASEUNITS>`,
  `<GSTDETAILS.LIST><APPLICABLEFROM>20170701</APPLICABLEFROM><HSNCODE>8424</HSNCODE><STATEWISEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>Integrated Tax</GSTRATEDUTYHEAD><GSTRATE>28</GSTRATE></RATEDETAILS.LIST></STATEWISEDETAILS.LIST></GSTDETAILS.LIST>`,
  `<GSTDETAILS.LIST><APPLICABLEFROM>20250922</APPLICABLEFROM><HSNCODE>84241000</HSNCODE><TAXABILITY>Taxable</TAXABILITY><STATEWISEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>Integrated Tax</GSTRATEDUTYHEAD><GSTRATE> 18</GSTRATE></RATEDETAILS.LIST></STATEWISEDETAILS.LIST></GSTDETAILS.LIST>`,
  `</STOCKITEM>`,
  `<STOCKITEM NAME="Hose Clamp"><GUID>s-2</GUID><ALTERID>12</ALTERID><PARENT>&#4; Primary</PARENT><BASEUNITS>Pcs</BASEUNITS>`,
  `<HSNDETAILS.LIST><APPLICABLEFROM>20240401</APPLICABLEFROM><HSNCODE>7326 90</HSNCODE></HSNDETAILS.LIST>`,
  `<GSTDETAILS.LIST><STATEWISEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>Central Tax</GSTRATEDUTYHEAD><GSTRATE>6</GSTRATE></RATEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>State Tax</GSTRATEDUTYHEAD><GSTRATE>6</GSTRATE></RATEDETAILS.LIST></STATEWISEDETAILS.LIST></GSTDETAILS.LIST>`,
  `</STOCKITEM>`,
  `<STOCKITEM NAME="Sand Bucket"><GUID>s-3</GUID><ALTERID>13</ALTERID><BASEUNITS>Nos</BASEUNITS><GSTDETAILS.LIST><TAXABILITY>Exempt</TAXABILITY></GSTDETAILS.LIST></STOCKITEM>`,
  `<STOCKITEM NAME="No GST Info"><GUID>s-4</GUID><ALTERID>14</ALTERID><BASEUNITS>Set</BASEUNITS></STOCKITEM>`,
].join(""));

describe("reading Tally masters", () => {
  it("builds read-only collection requests with the changed-since filter only when asked", () => {
    const all = ledgerMastersRequest({ company: "LBE", collectionId: CUSTOMERS_COLLECTION, group: "Sundry Debtors" });
    expect(collectionOf(all).id).toBe(CUSTOMERS_COLLECTION);
    expect(all).toContain("<CHILDOF>Sundry Debtors</CHILDOF><BELONGSTO>Yes</BELONGSTO>");
    expect(all).toContain("<SVCURRENTCOMPANY>LBE</SVCURRENTCOMPANY>");
    expect(all).not.toContain("<FILTER>");
    const changed = ledgerMastersRequest({ company: "LBE", collectionId: VENDORS_COLLECTION, group: "Sundry Creditors", alterIdAbove: 120 });
    expect(changed).toContain("<FILTER>LBEPullVendorsChanged</FILTER>");
    expect(changed).toContain("$AlterID &gt; 120");
    const its = stockItemsRequest({ company: "LBE", alterIdAbove: 5 });
    expect(collectionOf(its).id).toBe(ITEMS_COLLECTION);
    expect(its).toContain("<TYPE>StockItem</TYPE>");
    expect(its).toContain("$AlterID &gt; 5");
  });

  it("parses ledgers from flat fields and from the dated Tally Prime lists", () => {
    const [a, k] = parseLedgerMasters(LEDGERS);
    expect(a).toMatchObject({
      guid: "abc-1", alterId: 42, name: "Arul Fire Services & Co", parent: "Sundry Debtors", gstin: "33AABCA1234B1Z5",
      addressLines: ["No 5, Bagalur Road", "Hosur - 635109"], state: "Tamil Nadu", pincode: "635109",
      phone: "04344-222333", mobile: "+91 98400 12345", contact: "Arul Kumar",
    });
    // the latest GST registration wins; address and PIN from the mailing details
    expect(k).toMatchObject({ name: "Kumar Traders", guid: "abc-2", alterId: 7, gstin: "29AAKFK1156E1Z5", state: "Karnataka", addressLines: ["12 MG Road"], pincode: "560001" });

    const ta = tallyPartyValues(a, "customer");
    expect(ta).toMatchObject({ city: "Hosur", address: "No 5, Bagalur Road - 635109", phone: "+91 98400 12345", email: "arul@example.com", gstinValid: true, state: "Tamil Nadu" });
    expect(ta.phoneAlts).toContain("04344-222333");
    expect(ta.emailAlts).toEqual(["arul@example.com", "accounts@example.com"]);
    const tk = tallyPartyValues(k, "vendor");
    expect(tk).toMatchObject({ city: "", address: "12 MG Road - 560001", state: "" });
  });

  it("parses stock items: latest GST details, HSN list, CGST + SGST, exempt and missing rates", () => {
    const [x, h, sb, none] = parseStockItemMasters(ITEMS);
    expect(x).toMatchObject({ guid: "s-1", alterId: 11, name: "ABC Extinguisher 6 Kg", parent: "Extinguishers", uom: "Nos", hsn: "84241000", gstRate: 18 });
    expect(h).toMatchObject({ parent: "", uom: "Pcs", hsn: "732690", gstRate: 12 });
    expect(sb.gstRate).toBe(0);
    expect(none.gstRate).toBeNull();
  });

  it("takes the town only from a last address line that looks like one", () => {
    expect(cityFromLine("Hosur - 635109")).toBe("Hosur");
    expect(cityFromLine("Bengaluru")).toBe("Bengaluru");
    expect(cityFromLine("Near Bus Stand")).toBe("");
    expect(cityFromLine("Electronic City Phase 1")).toBe("");
    expect(cityFromLine("SIPCOT Phase II")).toBe("");
  });
});

describe("comparing values", () => {
  it("normalises before comparing", () => {
    expect(sameValue("phone", "+91 94430 12345", "9443012345")).toBe(true);
    expect(sameValue("phone", "9443012345", "9443012346")).toBe(false);
    expect(sameValue("email", " Saravanan@Example.com", "saravanan@example.com")).toBe(true);
    expect(sameValue("gstin", "33aagcs4821k1z3", "33AAGCS4821K1Z3")).toBe(true);
    expect(sameValue("name", "Hosur  Castings Pvt. Ltd.", "hosur castings pvt ltd")).toBe(true);
    expect(sameValue("name", "Hosur Castings", "Hosur Casting Works")).toBe(false);
    expect(sameValue("address", "Plot 42, SIPCOT, Hosur - 635109", "Plot 42 SIPCOT Hosur")).toBe(true);
    expect(sameValue("uom", "Kgs", "kg")).toBe(true);
    expect(sameValue("uom", "Nos.", "NOS")).toBe(true);
    expect(sameValue("gstRate", "18", "18.0%")).toBe(true);
    expect(sameValue("state", "Jammu & Kashmir", "jammu and kashmir")).toBe(true);
    expect(normValue("hsn", " 8424 10 ")).toBe("842410");
  });

  it("matches an address with or without the town line and a phone against any Tally number", () => {
    const [a] = parseLedgerMasters(LEDGERS);
    const t = tallyPartyValues(a, "customer");
    const cmp = compareParty("customer", {
      name: "Arul Fire Services and Co", gstin: "33AABCA1234B1Z5", address: "No 5, Bagalur Road", city: "Hosur", state: "Tamil Nadu",
      phone: "04344 222333", email: "ACCOUNTS@example.com", contactPerson: "arul kumar",
    }, t);
    const by = Object.fromEntries(cmp.map((c) => [c.field, c.same]));
    expect(by).toMatchObject({ gstin: true, address: true, city: true, state: true, phone: true, email: true, contactPerson: true, name: false });
  });

  it("plans open / refresh / close / keep-CRM decisions", () => {
    const row = (p: Partial<DiffRow>): DiffRow => ({
      id: 1, entityType: "customer", entityId: 5, tallyName: "X", field: "phone", crmValue: "111", tallyValue: "222", status: "open",
      firstSeenAt: new Date(), lastSeenAt: new Date(), resolvedBy: null, resolvedAt: null, ...p,
    });
    const c = (crm: string | null, tally: string | null): FieldCompare => ({ field: "phone", crm, tally, same: sameValue("phone", crm, tally) });
    expect(planDiff(undefined, c("111", "222"))).toEqual({ kind: "open" });
    expect(planDiff(undefined, c(null, "222"))).toEqual({ kind: "none" });
    expect(planDiff(undefined, c("9443012345", "+91 94430 12345"))).toEqual({ kind: "none" });
    expect(planDiff({ open: row({}) }, c("222", "222"))).toEqual({ kind: "close", id: 1 });
    expect(planDiff({ open: row({}) }, c("111", "333"))).toEqual({ kind: "refresh", id: 1, valuesChanged: true });
    expect(planDiff({ open: row({}) }, c("111", "222"))).toEqual({ kind: "refresh", id: 1, valuesChanged: false });
    const kept = row({ id: 2, status: "keep_crm", resolvedAt: new Date() });
    expect(planDiff({ lastResolved: kept }, c("111", "222"))).toEqual({ kind: "ignored" });
    expect(planDiff({ lastResolved: kept }, c("111", "333"))).toEqual({ kind: "open" });
    const used = row({ id: 3, status: "use_tally", resolvedAt: new Date() });
    expect(planDiff({ lastResolved: used }, c("111", "222"))).toEqual({ kind: "open" });
  });
});

// ================================================================ demo Tally

const simSend = (db: DB): Transport => async (xml) => {
  const { id, root } = collectionOf(xml);
  const h = mastersSimHandlers[id];
  if (!h) throw new Error(`no simulator handler for ${id}`);
  return h(db, root);
};

describe("masters pull against the demo Tally (seeded database)", () => {
  let t: TestDb;
  let firstState: PullState = { alterIds: {} };
  beforeAll(async () => { t = await freshSeededDb(); });
  afterAll(async () => { await t?.close(); });

  it("Preview reads and compares but writes nothing", async () => {
    const before = await tableCounts(t);
    const ctx = await pull(t.db, { send: simSend(t.db), dryRun: true });
    for (const k of ["customers", "vendors", "items"] as const) {
      expect(cnt(ctx, k).created).toBe(1);
      expect(cnt(ctx, k).flagged).toBe(1);
    }
    expect(ctx.plan.some((p) => p.action === "pull_create" && p.label === SIM_SAMPLE_CUSTOMER.name)).toBe(true);
    expect(ctx.plan.some((p) => p.action === "flag" && p.entityType === "customer" && p.detail?.startsWith("Phone"))).toBe(true);
    expect(await tableCounts(t)).toEqual(before);
  });

  it("first run adds Tally-only masters, links everything and flags differences without overwriting", async () => {
    const [first] = await t.db.select().from(s.customers).orderBy(asc(s.customers.id)).limit(1);
    const [firstVendor] = await t.db.select().from(s.vendors).orderBy(asc(s.vendors.id)).limit(1);
    const ctx = await pull(t.db, { send: simSend(t.db) });
    firstState = ctx.state;
    expect(ctx.errors.filter((e) => e.level === "error")).toEqual([]);
    expect(cnt(ctx, "customers")).toMatchObject({ created: 1, flagged: 1 });
    expect(cnt(ctx, "vendors")).toMatchObject({ created: 1, flagged: 1 });
    expect(cnt(ctx, "items")).toMatchObject({ created: 1, flagged: 1 });

    const [sc] = await t.db.select().from(s.customers).where(eq(s.customers.name, SIM_SAMPLE_CUSTOMER.name));
    expect(sc).toMatchObject({ gstin: SIM_SAMPLE_CUSTOMER.gstin, state: "Tamil Nadu", city: "Krishnagiri", phone: SIM_SAMPLE_CUSTOMER.mobile, contactPerson: "S. Murugan", notes: "Added from Tally" });
    expect(sc.address).toBe("12, Gandhi Road, Old Pet - 635001");
    const [sl] = await t.db.select().from(s.tallyLinks).where(and(eq(s.tallyLinks.entityType, "customer"), eq(s.tallyLinks.entityId, sc.id)));
    expect(sl).toMatchObject({ tallyGuid: SIM_SAMPLE_CUSTOMER.guid, tallyName: SIM_SAMPLE_CUSTOMER.name, alterId: "9001", hash: "pulled" });

    // the deliberate difference is listed, the CRM phone is untouched
    const [fc] = await t.db.select().from(s.customers).where(eq(s.customers.id, first.id));
    expect(fc.phone).toBe(first.phone);
    const phoneDiffs = await t.db.select().from(s.tallyDiffs).where(and(eq(s.tallyDiffs.entityType, "customer"), eq(s.tallyDiffs.entityId, first.id)));
    expect(phoneDiffs).toHaveLength(1);
    expect(phoneDiffs[0]).toMatchObject({ field: "phone", status: "open", crmValue: first.phone, tallyValue: SIM_DIFF_PHONE, tallyName: first.name });

    const [sv] = await t.db.select().from(s.vendors).where(eq(s.vendors.name, SIM_SAMPLE_VENDOR.name));
    expect(sv).toMatchObject({ gstin: SIM_SAMPLE_VENDOR.gstin, city: "Hosur", notes: "Added from Tally" });
    const [vd] = await t.db.select().from(s.tallyDiffs).where(and(eq(s.tallyDiffs.entityType, "vendor"), eq(s.tallyDiffs.entityId, firstVendor.id)));
    expect(vd).toMatchObject({ field: "email", status: "open", crmValue: firstVendor.email, tallyValue: `accounts@${firstVendor.email!.split("@")[1]}` });
    expect((await t.db.select().from(s.vendors).where(eq(s.vendors.id, firstVendor.id)))[0].email).toBe(firstVendor.email);

    const [si] = await t.db.select().from(s.items).where(eq(s.items.name, SIM_SAMPLE_ITEM.name));
    expect(si).toMatchObject({ system: "general", groupName: "Fire Safety Accessories", hsn: "73269099", gstRate: 18, uom: "Nos" });
    expect(si.code).toMatch(/^T-[0-9A-F]{8}/);
    const itemDiffs = await t.db.select().from(s.tallyDiffs).where(eq(s.tallyDiffs.entityType, "item"));
    expect(itemDiffs).toHaveLength(1);
    expect(itemDiffs[0]).toMatchObject({ field: "hsn", status: "open" });
    expect(itemDiffs[0].tallyValue).toHaveLength(8);

    // every CRM customer is linked to its Tally GUID; watermarks moved
    const custCount = await scalar(t.client, "select count(*) from customers");
    const linked = await scalar(t.client, "select count(*) from tally_links where entity_type = 'customer' and tally_guid like 'sim-led-c-%'");
    expect(linked).toBe(custCount);
    expect(firstState.alterIds.customers).toBeGreaterThan(10000);
    expect(firstState.alterIds.items).toBeGreaterThan(10000);
  });

  it("a second run adds nothing and flags nothing; a changes-only run reads nothing", async () => {
    const before = await tableCounts(t);
    const ctx = await pull(t.db, { send: simSend(t.db) });
    for (const k of ["customers", "vendors", "items"] as const) {
      expect(cnt(ctx, k)).toMatchObject({ created: 0, updated: 0, flagged: 0 });
      expect(cnt(ctx, k).unchanged).toBe(cnt(ctx, k).read);
    }
    expect(await tableCounts(t)).toEqual(before);
    const changes = await pull(t.db, { send: simSend(t.db), scope: "changes", state: firstState });
    for (const k of ["customers", "vendors", "items"] as const) expect(cnt(changes, k).read).toBe(0);
  });

  it("Use Tally and Keep CRM settle the demo differences for good", async () => {
    const [admin] = await t.db.select().from(s.users).where(eq(s.users.role, "admin")).limit(1);
    const groups = await listOpenDiffs(t.db);
    const rows = groups.flatMap((g) => g.rows.map((r) => ({ g, r })));
    expect(rows).toHaveLength(3);
    const phone = rows.find((x) => x.g.entityType === "customer" && x.r.field === "phone")!;
    expect(phone.g.href).toBe(`/customers/${phone.g.entityId}`);
    expect(phone.r).toMatchObject({ label: "Phone", tallyValue: SIM_DIFF_PHONE, matchesNow: false });

    const r = await resolveDiff(t.db, phone.r.id, "use_tally", admin.id);
    expect(r).toMatchObject({ choice: "use_tally", field: "phone", value: SIM_DIFF_PHONE });
    expect((await t.db.select().from(s.customers).where(eq(s.customers.id, phone.g.entityId)))[0].phone).toBe(SIM_DIFF_PHONE);
    const [d] = await t.db.select().from(s.tallyDiffs).where(eq(s.tallyDiffs.id, phone.r.id));
    expect(d).toMatchObject({ status: "use_tally", resolvedBy: admin.id });
    expect(d.resolvedAt).not.toBeNull();
    const [a] = await t.db.select().from(s.auditLog).where(and(eq(s.auditLog.entityType, "customer"), eq(s.auditLog.entityId, phone.g.entityId), eq(s.auditLog.userId, admin.id)));
    expect(a.changes).toMatchObject({ phone: [phone.r.crmValue, SIM_DIFF_PHONE] });

    const email = rows.find((x) => x.g.entityType === "vendor" && x.r.field === "email")!;
    const [vBefore] = await t.db.select().from(s.vendors).where(eq(s.vendors.id, email.g.entityId));
    await resolveDiff(t.db, email.r.id, "keep_crm", admin.id);
    expect((await t.db.select().from(s.vendors).where(eq(s.vendors.id, email.g.entityId)))[0].email).toBe(vBefore.email);
    await expect(resolveDiff(t.db, email.r.id, "use_tally", admin.id)).rejects.toBeInstanceOf(DiffError);

    const again = await pull(t.db, { send: simSend(t.db) });
    expect(cnt(again, "customers").flagged).toBe(0);
    expect(cnt(again, "vendors").flagged).toBe(0);
    const open = await listOpenDiffs(t.db);
    expect(open.flatMap((g) => g.rows)).toHaveLength(1); // only the item HSN is left
  });
});

// ================================================================ fake Tally

describe("masters pull with a fake Tally: fill blanks, keep CRM, reopen, close, Use Tally checks", () => {
  let t: TestDb;
  let target: typeof s.customers.$inferSelect;
  let other: typeof s.customers.$inferSelect;
  let adminId: number;
  let reply = wrap("");
  const send: Transport = async (xml) => (collectionOf(xml).id === CUSTOMERS_COLLECTION ? reply : wrap(""));
  const ledger = (o: { alterId: number; phone: string; name?: string }) => wrap(
    `<LEDGER NAME="${xmlEscape(o.name ?? target.name)}"><GUID>fake-guid-1</GUID><ALTERID>${o.alterId}</ALTERID><PARENT>Sundry Debtors</PARENT>`
    + `<PARTYGSTIN>${target.gstin}</PARTYGSTIN><LEDGERMOBILE>${o.phone}</LEDGERMOBILE>`
    + `<EMAIL>accounts@filled.example.com</EMAIL><LEDGERCONTACT>New Contact</LEDGERCONTACT></LEDGER>`,
  );
  const openPhone = async () => t.db.select().from(s.tallyDiffs)
    .where(and(eq(s.tallyDiffs.entityType, "customer"), eq(s.tallyDiffs.entityId, target.id), eq(s.tallyDiffs.field, "phone"), eq(s.tallyDiffs.status, "open")));
  const current = async () => (await t.db.select().from(s.customers).where(eq(s.customers.id, target.id)))[0];

  beforeAll(async () => {
    t = await freshSeededDb();
    const cs = await t.db.select().from(s.customers).orderBy(asc(s.customers.id)).limit(3);
    [, other, target] = cs;
    await t.db.update(s.customers).set({ email: null, contactPerson: null }).where(eq(s.customers.id, target.id));
    adminId = (await t.db.select().from(s.users).where(eq(s.users.role, "admin")).limit(1))[0].id;
  });
  afterAll(async () => { await t?.close(); });

  it("fills blank CRM fields and flags the conflicting one without overwriting it", async () => {
    reply = ledger({ alterId: 1, phone: "+91 9000000001" });
    const ctx = await pull(t.db, { send });
    expect(cnt(ctx, "customers")).toMatchObject({ read: 1, updated: 1, flagged: 1, created: 0 });
    const c = await current();
    expect(c).toMatchObject({ email: "accounts@filled.example.com", contactPerson: "New Contact", phone: target.phone });
    expect(await openPhone()).toHaveLength(1);
    const [lk] = await t.db.select().from(s.tallyLinks).where(and(eq(s.tallyLinks.entityType, "customer"), eq(s.tallyLinks.entityId, target.id)));
    expect(lk).toMatchObject({ tallyGuid: "fake-guid-1", alterId: "1" });

    const again = await pull(t.db, { send });
    expect(cnt(again, "customers")).toMatchObject({ updated: 0, flagged: 0, unchanged: 1 });
    expect(await openPhone()).toHaveLength(1);
  });

  it("Keep CRM is not reopened for the same Tally value, but is when Tally changes again", async () => {
    const [d] = await openPhone();
    await resolveDiff(t.db, d.id, "keep_crm", adminId);
    const same = await pull(t.db, { send });
    expect(cnt(same, "customers").flagged).toBe(0);
    expect(await openPhone()).toHaveLength(0);

    reply = ledger({ alterId: 2, phone: "+91 9000000002" });
    const changed = await pull(t.db, { send });
    expect(cnt(changed, "customers").flagged).toBe(1);
    const [reopened] = await openPhone();
    expect(reopened).toMatchObject({ tallyValue: "+91 9000000002", crmValue: target.phone });
  });

  it("closes an open difference once the CRM agrees with Tally", async () => {
    await t.db.update(s.customers).set({ phone: "9000000002" }).where(eq(s.customers.id, target.id));
    const ctx = await pull(t.db, { send });
    expect(cnt(ctx, "customers").flagged).toBe(0);
    expect(await openPhone()).toHaveLength(0);
  });

  it("Use Tally copies the value; a renamed ledger is found by GUID and its name is flagged, not copied", async () => {
    reply = ledger({ alterId: 3, phone: "+91 9000000003", name: `${target.name} (Hosur)` });
    const ctx = await pull(t.db, { send });
    expect(cnt(ctx, "customers")).toMatchObject({ created: 0, flagged: 2 });
    expect((await current()).name).toBe(target.name);
    const open = await t.db.select().from(s.tallyDiffs).where(and(eq(s.tallyDiffs.entityId, target.id), eq(s.tallyDiffs.status, "open")));
    expect(open.map((d) => d.field).sort()).toEqual(["name", "phone"]);

    const r = await resolveDiffs(t.db, open.map((d) => d.id), "use_tally", adminId);
    expect(r.failed).toEqual([]);
    expect(await current()).toMatchObject({ name: `${target.name} (Hosur)`, phone: "+91 9000000003" });
    const after = await pull(t.db, { send });
    expect(cnt(after, "customers")).toMatchObject({ flagged: 0, updated: 0 });
  });

  it("a ledger renamed in Tally keeps its CRM record; a new ledger taking the old name is not attached to it", async () => {
    const oldName = (await current()).name;
    reply = wrap(
      `<LEDGER NAME="${xmlEscape(oldName)}"><GUID>fake-guid-2</GUID><ALTERID>10</ALTERID><PARENT>Sundry Debtors</PARENT></LEDGER>`
      + `<LEDGER NAME="Renamed Ledger"><GUID>fake-guid-1</GUID><ALTERID>11</ALTERID><PARENT>Sundry Debtors</PARENT><PARTYGSTIN>${target.gstin}</PARTYGSTIN>`
      + `<LEDGERMOBILE>+91 9000000003</LEDGERMOBILE><EMAIL>accounts@filled.example.com</EMAIL><LEDGERCONTACT>New Contact</LEDGERCONTACT></LEDGER>`,
    );
    const before = await scalar(t.client, "select count(*) from customers");
    const ctx = await pull(t.db, { send });
    expect(cnt(ctx, "customers")).toMatchObject({ read: 2, created: 0, flagged: 1 });
    expect(await scalar(t.client, "select count(*) from customers")).toBe(before);
    expect(ctx.errors.some((e) => e.level === "warning" && e.label === oldName && /already linked/.test(e.message))).toBe(true);
    const [lk] = await t.db.select().from(s.tallyLinks).where(and(eq(s.tallyLinks.entityType, "customer"), eq(s.tallyLinks.entityId, target.id)));
    expect(lk).toMatchObject({ tallyGuid: "fake-guid-1", tallyName: "Renamed Ledger" });
    const [nameDiff] = await t.db.select().from(s.tallyDiffs)
      .where(and(eq(s.tallyDiffs.entityId, target.id), eq(s.tallyDiffs.field, "name"), eq(s.tallyDiffs.status, "open")));
    expect(nameDiff).toMatchObject({ crmValue: oldName, tallyValue: "Renamed Ledger" });
    expect((await current()).name).toBe(oldName);
    await resolveDiff(t.db, nameDiff.id, "keep_crm", adminId);
  });

  it("Use Tally refuses an invalid GSTIN, a name clash and a non-numeric GST rate", async () => {
    const [item] = await t.db.select().from(s.items).orderBy(asc(s.items.id)).limit(1);
    const [bad, clash, rate, rateOk] = await t.db.insert(s.tallyDiffs).values([
      { entityType: "customer", entityId: target.id, field: "gstin", crmValue: target.gstin, tallyValue: "33INVALID", tallyName: "x" },
      { entityType: "customer", entityId: target.id, field: "name", crmValue: "x", tallyValue: other.name.toUpperCase(), tallyName: "x" },
      { entityType: "item", entityId: item.id, field: "gstRate", crmValue: "18", tallyValue: "eighteen", tallyName: item.name },
      { entityType: "item", entityId: item.id, field: "uom", crmValue: item.uom, tallyValue: "Set", tallyName: item.name },
    ]).returning();
    await expect(resolveDiff(t.db, bad.id, "use_tally", adminId)).rejects.toThrow(/GSTIN/);
    await expect(resolveDiff(t.db, clash.id, "use_tally", adminId)).rejects.toThrow(/already called/);
    await expect(resolveDiff(t.db, rate.id, "use_tally", adminId)).rejects.toThrow(/GST rate/);
    expect((await current()).gstin).toBe(target.gstin);
    const still = await t.db.select().from(s.tallyDiffs).where(eq(s.tallyDiffs.id, bad.id));
    expect(still[0].status).toBe("open");

    const r = await resolveDiffs(t.db, [bad.id, rateOk.id], "use_tally", adminId);
    expect(r.done.map((d) => d.id)).toEqual([rateOk.id]);
    expect(r.failed.map((f) => f.id)).toEqual([bad.id]);
    expect((await t.db.select().from(s.items).where(eq(s.items.id, item.id)))[0].uom).toBe("Set");
  });
});
