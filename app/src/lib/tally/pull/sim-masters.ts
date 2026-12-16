/**
 * Demo-mode Tally answers for the masters pull, keyed by collection id. Maintainer: Sirah Digital.
 *
 * Built from the CRM database so the demo looks like a Tally that was kept in step with the CRM:
 *   - every CRM customer as a Sundry Debtors ledger and every CRM vendor as a Sundry Creditors ledger (Tally name = the
 *     linked Tally name, else the CRM name), plus ONE Tally-only ledger of each kind (added to the CRM on the first pull);
 *   - ONE deliberate difference each: the first customer has another phone number, the first vendor an accounts@ email;
 *   - the first few CRM stock items, the second one with an 8-digit HSN code, plus ONE Tally-only item.
 * GUIDs and ALTERIDs are derived from CRM ids (fixed for the samples) and the deliberate differences are fixed values,
 * so pulling twice adds nothing and flags nothing new, and "Use Tally" / "Keep CRM" settle a difference for good.
 * The "$AlterID > n" filter of a "changes" run is honoured.
 */
import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, items, tallyLinks, vendors } from "@/db/schema";
import { findAll, stateFromGstin, xmlEscape, type XNode } from "../xml";
import { CUSTOMERS_COLLECTION, ITEMS_COLLECTION, VENDORS_COLLECTION } from "./masters";
import type { SimHandler } from "./sim-registry";

// Same as simWrap in sim-registry.ts; kept local so this module does not import sim-registry at runtime (circular import).
const wrap = (inner: string) => `<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DESC></DESC><DATA><COLLECTION>${inner}</COLLECTION></DATA></BODY></ENVELOPE>`;

type SimLedger = {
  guid: string; alterId: number; name: string; parent: string; gstin: string; address: string[]; pincode: string;
  state: string; phone: string; mobile: string; email: string; contact: string;
};

type SimItem = { guid: string; alterId: number; name: string; parent: string; uom: string; hsn: string; gstRate: number };

/** Tally-only customer: brought into the CRM by the first pull. */
export const SIM_SAMPLE_CUSTOMER: SimLedger = {
  guid: "sim-led-c-sample-1", alterId: 9001, name: "Sri Murugan Traders", parent: "Sundry Debtors", gstin: "33ABBFS7788Q1Z2",
  address: ["12, Gandhi Road, Old Pet", "Krishnagiri"], pincode: "635001", state: "Tamil Nadu", phone: "", mobile: "+91 9443055667",
  email: "accounts@srimurugantraders.example.com", contact: "S. Murugan",
};

/** Tally-only vendor. */
export const SIM_SAMPLE_VENDOR: SimLedger = {
  guid: "sim-led-v-sample-1", alterId: 9001, name: "Hosur Fire Spares & Hardware", parent: "Sundry Creditors", gstin: "33AAXFH1234K1Z5",
  address: ["14, Rayakottai Road", "Hosur"], pincode: "635109", state: "Tamil Nadu", phone: "", mobile: "+91 9443077889",
  email: "sales@hosurfirespares.example.com", contact: "K. Arumugam",
};

/** Tally-only stock item. */
export const SIM_SAMPLE_ITEM: SimItem = {
  guid: "sim-item-sample-1", alterId: 9001, name: "Fire Bucket Stand (4 Buckets)", parent: "Fire Safety Accessories", uom: "Nos", hsn: "73269099", gstRate: 18,
};

/** The phone number Tally holds for the first customer (a fixed value, so choosing either side settles it). */
export const SIM_DIFF_PHONE = "+91 9443099911";

/** How many CRM stock items the demo Tally lists. */
export const SIM_ITEM_COUNT = 6;

const lc = (s: string | null | undefined) => String(s ?? "").trim().toLowerCase();

/** The ALTERID a "changes" run asks to be above (0 = everything). */
function alterIdAbove(root: XNode): number {
  for (const s of findAll(root, "SYSTEM")) {
    const m = /\$alterid\s*>\s*(\d+)/i.exec(s.text);
    if (m) return Number(m[1]);
  }
  return 0;
}

async function linksOf(db: DB, entityType: string, ids: number[]): Promise<Map<number, { tallyName: string | null; tallyGuid: string | null }>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ entityId: tallyLinks.entityId, tallyName: tallyLinks.tallyName, tallyGuid: tallyLinks.tallyGuid }).from(tallyLinks)
    .where(and(eq(tallyLinks.entityType, entityType), inArray(tallyLinks.entityId, ids)));
  return new Map(rows.map((r) => [r.entityId, r]));
}

const tag = (name: string, v: string) => (v ? `<${name}>${xmlEscape(v)}</${name}>` : "");

function ledgerXml(l: SimLedger): string {
  return [
    `<LEDGER NAME="${xmlEscape(l.name)}" RESERVEDNAME="">`,
    tag("GUID", l.guid), `<ALTERID> ${l.alterId}</ALTERID>`, tag("PARENT", l.parent),
    l.address.length ? `<ADDRESS.LIST TYPE="String">${l.address.map((a) => tag("ADDRESS", a)).join("")}</ADDRESS.LIST>` : "",
    tag("LEDSTATENAME", l.state), tag("PINCODE", l.pincode), tag("PARTYGSTIN", l.gstin),
    tag("LEDGERPHONE", l.phone), tag("LEDGERMOBILE", l.mobile), tag("EMAIL", l.email), tag("LEDGERCONTACT", l.contact),
    `<LANGUAGENAME.LIST><NAME.LIST TYPE="String">${tag("NAME", l.name)}</NAME.LIST></LANGUAGENAME.LIST>`,
    `</LEDGER>`,
  ].join("");
}

function itemXml(i: SimItem): string {
  const half = Math.round((i.gstRate / 2) * 100) / 100;
  const rate = (head: string, v: number) => `<RATEDETAILS.LIST><GSTRATEDUTYHEAD>${head}</GSTRATEDUTYHEAD><GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> ${v}</GSTRATE></RATEDETAILS.LIST>`;
  return [
    `<STOCKITEM NAME="${xmlEscape(i.name)}" RESERVEDNAME="">`,
    tag("GUID", i.guid), `<ALTERID> ${i.alterId}</ALTERID>`, tag("PARENT", i.parent || "Primary"), tag("BASEUNITS", i.uom),
    `<GSTDETAILS.LIST><APPLICABLEFROM>20170701</APPLICABLEFROM><CALCULATIONTYPE>On Value</CALCULATIONTYPE>${tag("HSNCODE", i.hsn)}`,
    `<TAXABILITY>${i.gstRate > 0 ? "Taxable" : "Exempt"}</TAXABILITY>`,
    `<STATEWISEDETAILS.LIST><STATENAME>Any</STATENAME>${rate("Central Tax", half)}${rate("State Tax", half)}${rate("Integrated Tax", i.gstRate)}</STATEWISEDETAILS.LIST>`,
    `</GSTDETAILS.LIST>`,
    `<LANGUAGENAME.LIST><NAME.LIST TYPE="String">${tag("NAME", i.name)}</NAME.LIST></LANGUAGENAME.LIST>`,
    `</STOCKITEM>`,
  ].join("");
}

type PartyRow = { id: number; name: string; gstin: string | null; address: string | null; city: string | null; state: string | null; phone: string | null; email: string | null; contactPerson: string | null };

/** A CRM customer / vendor as Tally would hold it (address lines + town line, like the old push wrote them). */
function asLedger(r: PartyRow, kind: "c" | "v", tallyName: string | null): SimLedger {
  const address = String(r.address ?? "").split(/\r?\n/).map((a) => a.trim()).filter(Boolean);
  if (address.length && r.city?.trim()) address.push(r.city.trim());
  return {
    guid: `sim-led-${kind}-${r.id}`, alterId: 10000 + r.id, name: tallyName || r.name,
    parent: kind === "c" ? "Sundry Debtors" : "Sundry Creditors", gstin: String(r.gstin ?? "").trim().toUpperCase(), address, pincode: "",
    state: (kind === "c" ? r.state?.trim() : "") || stateFromGstin(r.gstin) || "",
    phone: "", mobile: String(r.phone ?? "").trim(), email: String(r.email ?? "").trim(), contact: String(r.contactPerson ?? "").trim(),
  };
}

async function partyReply(db: DB, root: XNode, kind: "c" | "v"): Promise<string> {
  const above = alterIdAbove(root);
  const sample = kind === "c" ? SIM_SAMPLE_CUSTOMER : SIM_SAMPLE_VENDOR;
  const entityType = kind === "c" ? "customer" : "vendor";
  const rows: PartyRow[] = kind === "c"
    ? await db.select({ id: customers.id, name: customers.name, gstin: customers.gstin, address: customers.address, city: customers.city, state: customers.state, phone: customers.phone, email: customers.email, contactPerson: customers.contactPerson })
      .from(customers).orderBy(asc(customers.id))
    : (await db.select({ id: vendors.id, name: vendors.name, gstin: vendors.gstin, address: vendors.address, city: vendors.city, phone: vendors.phone, email: vendors.email, contactPerson: vendors.contactPerson })
      .from(vendors).orderBy(asc(vendors.id))).map((r) => ({ ...r, state: null }));
  const links = await linksOf(db, entityType, rows.map((r) => r.id));
  // the CRM copy of the Tally-only sample is the sample itself, not a second ledger
  const crm = rows.filter((r) => links.get(r.id)?.tallyGuid !== sample.guid && lc(r.name) !== lc(sample.name));
  const ledgers = crm.map((r, k) => {
    const l = asLedger(r, kind, links.get(r.id)?.tallyName ?? null);
    if (k === 0 && kind === "c" && l.mobile) l.mobile = SIM_DIFF_PHONE;
    if (k === 0 && kind === "v" && l.email.includes("@")) l.email = `accounts@${l.email.split("@")[1]}`;
    return l;
  });
  ledgers.push(sample);
  return wrap(ledgers.filter((l) => l.alterId > above).sort((a, b) => a.alterId - b.alterId).map(ledgerXml).join(""));
}

/** 4-digit HSN codes as Tally often holds them (8 digits); already-long codes stay as they are, so this is stable. */
const hsn8 = (hsn: string) => (hsn.length >= 8 ? hsn : `${hsn}3090`.slice(0, 8));

async function itemsReply(db: DB, root: XNode): Promise<string> {
  const above = alterIdAbove(root);
  const rows = await db.select({ id: items.id, name: items.name, hsn: items.hsn, gstRate: items.gstRate, uom: items.uom, groupName: items.groupName })
    .from(items).where(eq(items.active, true)).orderBy(asc(items.id)).limit(SIM_ITEM_COUNT + 1);
  const links = await linksOf(db, "item", rows.map((r) => r.id));
  const list: SimItem[] = rows
    .filter((r) => links.get(r.id)?.tallyGuid !== SIM_SAMPLE_ITEM.guid && lc(r.name) !== lc(SIM_SAMPLE_ITEM.name))
    .slice(0, SIM_ITEM_COUNT)
    .map((r, k) => {
      const hsn = String(r.hsn ?? "").trim();
      return {
        guid: `sim-item-${r.id}`, alterId: 10000 + r.id, name: links.get(r.id)?.tallyName || r.name, parent: r.groupName, uom: r.uom,
        hsn: k === 1 && hsn ? hsn8(hsn) : hsn, gstRate: Number(r.gstRate),
      };
    });
  list.push(SIM_SAMPLE_ITEM);
  return wrap(list.filter((i) => i.alterId > above).sort((a, b) => a.alterId - b.alterId).map(itemXml).join(""));
}

export const mastersSimHandlers: Record<string, SimHandler> = {
  [CUSTOMERS_COLLECTION]: (db, root) => partyReply(db, root, "c"),
  [VENDORS_COLLECTION]: (db, root) => partyReply(db, root, "v"),
  [ITEMS_COLLECTION]: (db, root) => itemsReply(db, root),
};
