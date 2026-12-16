/**
 * One-way pull of Tally masters into the CRM (v6): customer ledgers (Sundry Debtors), vendor ledgers (Sundry Creditors)
 * and stock items. Maintainer: Sirah Digital.
 *
 * For every Tally master (sorted by ALTERID; in "changes" scope only those edited in Tally since the last run):
 *   1. Find the CRM record: Tally GUID link, then Tally name link, then GSTIN (ledgers), then the CRM name (case-insensitive).
 *   2. Not found: create it with the Tally details ("Added from Tally") and link it.
 *   3. Found: CRM fields that are EMPTY are filled from Tally. A field where both sides have a value and they differ is
 *      never overwritten: it is recorded in tally_diffs for review (diffs.ts, /integrations/tally/differences).
 *   4. The link (Tally name, GUID, ALTERID) is refreshed.
 * Preview (ctx.dryRun) reads and compares the same way and writes nothing.
 *
 * Links, CRM rows and recorded differences are loaded once per collection, so an unchanged master costs no query
 * (the daily full run reads every ledger). Tally field names follow Tally Prime's XML export: GSTIN, state, address and
 * HSN are read from the flat fields and from the dated lists Tally Prime 3+ uses, whichever is present.
 */
import "server-only";
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, items, tallyLinks, vendors } from "@/db/schema";
import { audit } from "@/lib/audit";
import type { AuditChanges } from "@/lib/audit-diff";
import {
  PARTY_GROUP, childText, childrenNamed, collectionEnvelope, findAll, isValidGstin, parseXml, stateFromGstin, xmlEscape, type XNode,
} from "../xml";
import {
  DIFF_FIELD_LABEL, applyDiffAction, diffKey, isBlankValue, loadDiffIndex, normValue, planDiff, sameValue,
  type DiffAction, type DiffEntity, type DiffField, type DiffRow, type DiffState, type FieldCompare,
} from "./diffs";
import {
  TallyConnectionError, bump, exportOrWarn, lc, planned, pullFail, raiseWatermark, savePulledLink, timeUp, watermark,
  type PullCtx, type PullDocKey,
} from "./types";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Link = typeof tallyLinks.$inferSelect;
type PartyKind = "customer" | "vendor";

/** Collection ids of the export requests (the simulator answers on them, see sim-masters.ts). */
export const CUSTOMERS_COLLECTION = "LBE Pull Customers";
export const VENDORS_COLLECTION = "LBE Pull Vendors";
export const ITEMS_COLLECTION = "LBE Pull Stock Items";

// ================================================================ requests

const LEDGER_FETCH = [
  "GUID", "ALTERID", "NAME", "PARENT", "PARTYGSTIN", "LEDGSTREGDETAILS.LIST", "ADDRESS.LIST", "LEDMAILINGDETAILS.LIST",
  "LEDSTATENAME", "PINCODE", "LEDGERPHONE", "LEDGERMOBILE", "EMAIL", "LEDGERCONTACT",
].join(", ");
const ITEM_FETCH = ["GUID", "ALTERID", "NAME", "PARENT", "BASEUNITS", "GSTDETAILS.LIST", "HSNDETAILS.LIST", "HSNCODE"].join(", ");

/** FILTER + formula that keeps only masters edited after a given ALTERID (nothing when 0). */
function changedSince(collectionId: string, alterIdAbove: number): { filter: string; tdl: string } {
  if (!(alterIdAbove > 0)) return { filter: "", tdl: "" };
  const name = `${collectionId.replace(/[^A-Za-z]/g, "")}Changed`;
  return {
    filter: `<FILTER>${name}</FILTER>`,
    tdl: `<SYSTEM TYPE="Formulae" NAME="${name}">${xmlEscape(`$AlterID > ${Math.floor(alterIdAbove)}`)}</SYSTEM>`,
  };
}

/** Ledgers under a group and its sub-groups (Sundry Debtors / Sundry Creditors) with address, GST and contact details. */
export function ledgerMastersRequest(o: { company: string; collectionId: string; group: string; alterIdAbove?: number }): string {
  const f = changedSince(o.collectionId, o.alterIdAbove ?? 0);
  return collectionEnvelope(
    o.collectionId,
    { SVCURRENTCOMPANY: o.company },
    `<TYPE>Ledger</TYPE><CHILDOF>${xmlEscape(o.group)}</CHILDOF><BELONGSTO>Yes</BELONGSTO><FETCH>${LEDGER_FETCH}</FETCH>${f.filter}`,
    f.tdl,
  );
}

/** Stock items with unit, HSN and GST rate. */
export function stockItemsRequest(o: { company: string; alterIdAbove?: number }): string {
  const f = changedSince(ITEMS_COLLECTION, o.alterIdAbove ?? 0);
  return collectionEnvelope(ITEMS_COLLECTION, { SVCURRENTCOMPANY: o.company }, `<TYPE>StockItem</TYPE><FETCH>${ITEM_FETCH}</FETCH>${f.filter}`, f.tdl);
}

// ================================================================ parsing

export type TallyLedgerMaster = {
  guid: string;
  /** 0 when Tally did not send it */
  alterId: number;
  name: string;
  parent: string;
  /** upper-case, may be invalid (checked by the caller) */
  gstin: string;
  addressLines: string[];
  state: string;
  pincode: string;
  phone: string;
  mobile: string;
  email: string;
  contact: string;
};

export type TallyStockItem = {
  guid: string; alterId: number; name: string;
  /** stock group ("" for Primary) */
  parent: string;
  uom: string; hsn: string;
  /** total GST rate (IGST, or CGST + SGST); null when Tally holds none */
  gstRate: number | null;
};

const squash = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
const numOrNull = (s: string): number | null => {
  const t = String(s ?? "").replace(/[,%]/g, "").trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** The entry of a dated Tally list (LEDGSTREGDETAILS, GSTDETAILS...) with the latest APPLICABLEFROM. */
function latest(nodes: XNode[]): XNode | undefined {
  let best: XNode | undefined;
  let bestDate = "";
  for (const n of nodes) {
    const d = childText(n, "APPLICABLEFROM");
    if (!best || d >= bestDate) { best = n; bestDate = d; }
  }
  return best;
}

const nameOf = (n: XNode) => {
  const list = findAll(n, "NAME.LIST")[0];
  return squash(n.attrs.NAME || childText(n, "NAME") || (list ? childText(list, "NAME") : ""));
};

const addressLinesOf = (list: XNode | undefined) => (list ? childrenNamed(list, "ADDRESS").map((a) => squash(a.text)).filter(Boolean) : []);

/** Ledgers from a collection export. Tolerant: missing fields come back as "". */
export function parseLedgerMasters(xml: string | XNode): TallyLedgerMaster[] {
  const root = typeof xml === "string" ? parseXml(xml) : xml;
  return findAll(root, "LEDGER").map((l) => {
    const reg = latest(childrenNamed(l, "LEDGSTREGDETAILS.LIST"));
    const mail = latest(childrenNamed(l, "LEDMAILINGDETAILS.LIST"));
    let addressLines = addressLinesOf(childrenNamed(l, "ADDRESS.LIST")[0]);
    if (!addressLines.length && mail) addressLines = addressLinesOf(childrenNamed(mail, "ADDRESS.LIST")[0]);
    const state = [childText(l, "LEDSTATENAME"), reg ? childText(reg, "STATE") : "", mail ? childText(mail, "STATE") : "", childText(l, "STATENAME")]
      .map(squash).find((s) => s && !/^(not applicable|any)$/i.test(s)) ?? "";
    return {
      guid: childText(l, "GUID"),
      alterId: numOrNull(childText(l, "ALTERID")) ?? 0,
      name: nameOf(l),
      parent: squash(childText(l, "PARENT")),
      gstin: (childText(l, "PARTYGSTIN") || (reg ? childText(reg, "GSTIN") : "") || childText(l, "GSTIN")).replace(/\s+/g, "").toUpperCase(),
      addressLines,
      state,
      pincode: squash(childText(l, "PINCODE") || (mail ? childText(mail, "PINCODE") : "")),
      phone: squash(childText(l, "LEDGERPHONE")),
      mobile: squash(childText(l, "LEDGERMOBILE")),
      email: squash(childText(l, "EMAIL")),
      contact: squash(childText(l, "LEDGERCONTACT")),
    };
  }).filter((l) => l.name);
}

/** Total GST rate of a stock item: Integrated Tax, else Central + State Tax, else a plain GSTRATE; 0 when exempt / nil rated. */
function gstRateOf(it: XNode): number | null {
  const g = latest(childrenNamed(it, "GSTDETAILS.LIST"));
  if (g && /exempt|nil/i.test(childText(g, "TAXABILITY"))) return 0;
  const rates = findAll(g ?? it, "RATEDETAILS.LIST").map((r) => ({ head: childText(r, "GSTRATEDUTYHEAD").toLowerCase(), rate: numOrNull(childText(r, "GSTRATE")) }));
  const igst = rates.find((r) => /integrated|igst/.test(r.head) && r.rate != null);
  if (igst) return Math.abs(igst.rate!);
  const c = rates.find((r) => /central|cgst/.test(r.head) && r.rate != null);
  const s = rates.find((r) => /state tax|sgst|utgst|union/.test(r.head) && r.rate != null);
  if (c && s) return Math.abs(c.rate!) + Math.abs(s.rate!);
  const direct = numOrNull((g ? childText(g, "GSTRATE") : "") || childText(it, "IGSTRATE") || childText(it, "GSTRATE"));
  return direct == null ? null : Math.abs(direct);
}

/** Stock items from a collection export. */
export function parseStockItemMasters(xml: string | XNode): TallyStockItem[] {
  const root = typeof xml === "string" ? parseXml(xml) : xml;
  return findAll(root, "STOCKITEM").map((it) => {
    const g = latest(childrenNamed(it, "GSTDETAILS.LIST"));
    const h = latest(childrenNamed(it, "HSNDETAILS.LIST"));
    const parent = squash(childText(it, "PARENT"));
    return {
      guid: childText(it, "GUID"),
      alterId: numOrNull(childText(it, "ALTERID")) ?? 0,
      name: nameOf(it),
      parent: /^primary$/i.test(parent) ? "" : parent,
      uom: squash(childText(it, "BASEUNITS")),
      hsn: ((h ? childText(h, "HSNCODE") : "") || (g ? childText(g, "HSNCODE") : "") || childText(it, "HSNCODE")).replace(/\s+/g, ""),
      gstRate: gstRateOf(it),
    };
  }).filter((i) => i.name);
}

// ================================================================ Tally values in CRM shape

export type TallyPartyValues = {
  name: string; gstin: string; gstinValid: boolean;
  /** address without the city line, PIN code added when not already in it */
  address: string;
  /** every address line, for tolerant comparison */
  addressFull: string;
  /** the last address line when it looks like a town name, else "" */
  city: string;
  state: string;
  phone: string; phoneAlts: string[];
  email: string; emailAlts: string[];
  contactPerson: string;
};

const STREET_WORDS = /\b(road|rd|street|st|nagar|layout|cross|main|near|opp|opposite|plot|no|door|floor|building|bldg|phase|sector|stage|block|area|estate|complex|colony|village|post|po|taluk|district|dist|industrial|sipcot|sidco|survey|lane|avenue|highway|nh|bypass|junction|circle|market)\b/i;

/** "Hosur - 635109" -> "Hosur"; "" when the line does not look like a town name. */
export function cityFromLine(line: string): string {
  const s = squash(line).replace(/[-,\s]*\b\d{3}\s?\d{3}\b\s*$/, "").replace(/[.,\s]+$/, "").trim();
  if (!s || s.length > 40 || /\d/.test(s) || STREET_WORDS.test(s)) return "";
  if (!/^[A-Za-z][A-Za-z .'&-]*$/.test(s) || s.split(/\s+/).length > 3) return "";
  return s;
}

/** A Tally ledger in the CRM's shape (one phone, one email, address + city). */
export function tallyPartyValues(l: TallyLedgerMaster, kind: PartyKind): TallyPartyValues {
  const lines = l.addressLines.map(squash).filter(Boolean);
  const city = lines.length >= 2 ? cityFromLine(lines[lines.length - 1]) : "";
  const addrLines = city ? lines.slice(0, -1) : lines;
  const pin = (l.pincode.replace(/\s+/g, "").match(/^\d{6}$/)?.[0]) ?? (lines.join(" ").match(/\b\d{3}\s?\d{3}\b/)?.[0]?.replace(/\s+/g, "") ?? "");
  let address = addrLines.join(", ");
  if (address && pin && !address.replace(/\s+/g, "").includes(pin)) address = `${address} - ${pin}`;
  const gstin = l.gstin.replace(/\s+/g, "").toUpperCase();
  const gstinValid = isValidGstin(gstin);
  const phones = [l.mobile, l.phone].flatMap((p) => p.split(/[,;/]+/)).map(squash).filter((p) => p.replace(/\D/g, "").length >= 6);
  const emails = l.email.split(/[,;\s]+/).map((e) => e.trim()).filter((e) => e.includes("@"));
  return {
    name: squash(l.name), gstin, gstinValid, address, addressFull: lines.join(", "), city,
    state: kind === "customer" ? (l.state || stateFromGstin(gstinValid ? gstin : "") || "") : "",
    phone: phones[0] ?? "", phoneAlts: phones,
    email: emails[0] ?? "", emailAlts: emails,
    contactPerson: squash(l.contact),
  };
}

// ================================================================ shared machinery

const LIMIT: Partial<Record<DiffField, number>> = { name: 200, gstin: 20, city: 80, state: 60, phone: 30, email: 160, contactPerson: 120, hsn: 20, uom: 20, address: 2000 };
const clip = (field: DiffField, v: string) => (LIMIT[field] ? v.slice(0, LIMIT[field]) : v);
const nkey = (s: string | null | undefined) => squash(s).toLowerCase();

/** A CRM master as the index sees it (customers / vendors have a GSTIN, items a code). */
type Rec = { id: number; name: string; gstin?: string | null; code?: string };

type Index<R extends Rec> = {
  entityType: DiffEntity;
  rows: Map<number, R>;
  byName: Map<string, number>;
  /** CRM ids per GSTIN (several records may share one) */
  byGstin: Map<string, number[]>;
  links: Map<number, Link>;
  byGuid: Map<string, Link>;
  byTallyName: Map<string, Link>;
  diffs: Map<string, DiffState>;
  codes: Set<string>;
};

async function loadIndex<R extends Rec>(db: DB, entityType: DiffEntity, rows: R[]): Promise<Index<R>> {
  const [links, diffs] = await Promise.all([
    db.select().from(tallyLinks).where(eq(tallyLinks.entityType, entityType)),
    loadDiffIndex(db, entityType),
  ]);
  const idx: Index<R> = {
    entityType, rows: new Map(), byName: new Map(), byGstin: new Map(), links: new Map(), byGuid: new Map(), byTallyName: new Map(), diffs, codes: new Set(),
  };
  for (const r of [...rows].sort((a, b) => a.id - b.id)) remember(idx, r);
  for (const l of [...links].sort((a, b) => a.id - b.id)) rememberLink(idx, l);
  return idx;
}

function remember<R extends Rec>(idx: Index<R>, r: R) {
  idx.rows.set(r.id, r);
  const n = nkey(r.name);
  if (n && !idx.byName.has(n)) idx.byName.set(n, r.id);
  if (r.code) {
    idx.codes.add(r.code.toUpperCase());
    const c = nkey(r.code);
    if (!idx.byName.has(c)) idx.byName.set(c, r.id);
  }
  const g = String(r.gstin ?? "").replace(/\s+/g, "").toUpperCase();
  if (g) {
    const ids = idx.byGstin.get(g) ?? [];
    if (!ids.includes(r.id)) idx.byGstin.set(g, [...ids, r.id]);
  }
}

function rememberLink<R extends Rec>(idx: Index<R>, l: Link) {
  const old = idx.links.get(l.entityId);
  if (old?.tallyGuid && idx.byGuid.get(old.tallyGuid) === old) idx.byGuid.delete(old.tallyGuid);
  if (old?.tallyName && idx.byTallyName.get(nkey(old.tallyName)) === old) idx.byTallyName.delete(nkey(old.tallyName));
  idx.links.set(l.entityId, l);
  if (l.tallyGuid) idx.byGuid.set(l.tallyGuid, l);
  if (l.tallyName && !idx.byTallyName.has(nkey(l.tallyName))) idx.byTallyName.set(nkey(l.tallyName), l);
}

/**
 * Finds the CRM record of a Tally master. A link, GSTIN or name match is not used when that CRM record is linked to a
 * different Tally master that still exists (its GUID is in this reply), e.g. a ledger renamed in Tally while a new one
 * took its old name, or two ledgers sharing one GSTIN. A record linked to a GUID that is gone, under the same name, is
 * taken over (the ledger was created again). `conflict` names the other master when the CRM record with this very
 * name belongs to another ledger.
 */
function matchRecord<R extends Rec>(idx: Index<R>, guid: string, name: string, gstin: string, replyGuids: Set<string>): { id: number | null; conflict?: string } {
  const g = guid.slice(0, 120);
  const otherMaster = (lk: Link | undefined): string | null => {
    if (!lk) return null;
    if (lk.tallyGuid && g && lk.tallyGuid !== g) {
      if (replyGuids.has(lk.tallyGuid)) return lk.tallyName || "another Tally master";
      return nkey(lk.tallyName) === nkey(name) ? null : lk.tallyName || "another Tally master";
    }
    if (!lk.tallyGuid && lk.hash === "pulled" && lk.tallyName && nkey(lk.tallyName) !== nkey(name)) return lk.tallyName;
    return null;
  };
  const live = (lk: Link | undefined) => (lk && idx.rows.has(lk.entityId) ? lk.entityId : null);
  const byGuid = g ? live(idx.byGuid.get(g)) : null;
  if (byGuid) return { id: byGuid };
  const named = idx.byTallyName.get(nkey(name));
  if (live(named) && !otherMaster(named)) return { id: named!.entityId };
  if (gstin) {
    const free = (idx.byGstin.get(gstin) ?? []).filter((c) => !otherMaster(idx.links.get(c)));
    const cand = free.find((c) => nkey(idx.rows.get(c)?.name) === nkey(name)) ?? free[0];
    if (cand) return { id: cand };
  }
  const cand = idx.byName.get(nkey(name));
  if (!cand) return { id: null };
  const other = otherMaster(idx.links.get(cand));
  return other ? { id: null, conflict: other } : { id: cand };
}

function linkStale(link: Link | undefined, tallyName: string, guid: string, alterId: number): boolean {
  return !link || (link.tallyGuid ?? "") !== guid.slice(0, 120) || (link.tallyName ?? "") !== tallyName.slice(0, 250)
    || (link.alterId ?? "") !== (alterId ? String(alterId) : "") || link.hash !== "pulled";
}

type Planned = { c: FieldCompare; a: DiffAction };

/** Blank CRM fields to fill from Tally, and the difference action of every compared field (after the fills). */
function planRecord(idx: { diffs: Map<string, DiffState> }, entityId: number, cmp: FieldCompare[]): { fills: Partial<Record<DiffField, string>>; plans: Planned[] } {
  const fills: Partial<Record<DiffField, string>> = {};
  const plans: Planned[] = [];
  for (const c of cmp) {
    let cc = c;
    if (isBlankValue(c.crm) && !isBlankValue(c.tally)) {
      fills[c.field] = clip(c.field, squash(c.tally));
      cc = { ...c, crm: fills[c.field]!, same: true };
    }
    plans.push({ c: cc, a: planDiff(idx.diffs.get(diffKey(entityId, c.field)), cc) });
  }
  return { fills, plans };
}

const shown = (v: string | null) => (v && v.length > 80 ? `${v.slice(0, 77)}...` : v ?? "");

/**
 * Counts, plans (preview) and writes (real run) the outcome of one matched master: fills, differences and the link.
 * `update` writes the fills inside the record's transaction.
 */
async function settleRecord<R extends Rec>(ctx: PullCtx, key: PullDocKey, idx: Index<R>, row: R, t: { tallyName: string; guid: string; alterId: number }, cmp: FieldCompare[],
  update: (tx: Tx, fills: Partial<Record<DiffField, string>>) => Promise<void>): Promise<void> {
  const entityType = idx.entityType;
  const { fills, plans } = planRecord(idx, row.id, cmp);
  const filled = Object.keys(fills) as DiffField[];
  const newFlags = plans.filter((p) => p.a.kind === "open");
  const writes = plans.filter((p) => p.a.kind === "close" || p.a.kind === "refresh" || p.a.kind === "open");
  const link = idx.links.get(row.id);
  const relink = linkStale(link, t.tallyName, t.guid, t.alterId);

  bump(ctx, key, filled.length ? "updated" : "unchanged");
  if (newFlags.length) bump(ctx, key, "flagged", newFlags.length);
  if (ctx.dryRun) {
    if (filled.length) {
      planned(ctx, { entityType, entityId: row.id, label: row.name, action: "pull_update", detail: `Fill from Tally: ${filled.map((f) => DIFF_FIELD_LABEL[f].toLowerCase()).join(", ")}` });
    }
    for (const p of newFlags) {
      planned(ctx, { entityType, entityId: row.id, label: row.name, action: "flag", detail: `${DIFF_FIELD_LABEL[p.c.field]}: CRM “${shown(p.c.crm)}”, Tally “${shown(p.c.tally)}”` });
    }
    return;
  }
  if (!filled.length && !writes.length && !relink) return;

  const opened: DiffRow[] = [];
  const saved = await ctx.db.transaction(async (tx) => {
    if (filled.length) {
      await update(tx, fills);
      const changes: AuditChanges = Object.fromEntries(filled.map((f) => [f, [(row as Record<string, unknown>)[f] ?? null, fills[f]]]));
      await audit(tx as unknown as DB, null, "update", entityType, row.id, { source: "tally", filled }, changes);
    }
    for (const p of writes) {
      const r = await applyDiffAction(tx, entityType, row.id, t.tallyName, p.c, p.a);
      if (r) opened.push(r);
    }
    if (relink) {
      await savePulledLink(tx as unknown as DB, { entityType, entityId: row.id, tallyName: t.tallyName, tallyGuid: t.guid || null, alterId: t.alterId || null });
      const [l] = await tx.select().from(tallyLinks).where(and(eq(tallyLinks.entityType, entityType), eq(tallyLinks.entityId, row.id))).limit(1);
      return l ?? null;
    }
    return null;
  });
  // the in-memory index follows only after the commit
  if (filled.length) remember(idx, { ...row, ...Object.fromEntries(filled.map((f) => [f, f === "gstRate" ? Number(fills[f]) : fills[f]])) } as R);
  if (saved) rememberLink(idx, saved);
  for (const p of writes) {
    const k = diffKey(row.id, p.c.field);
    const s = idx.diffs.get(k) ?? {};
    if (p.a.kind === "close") delete s.open;
    idx.diffs.set(k, s);
  }
  for (const r of opened) idx.diffs.set(diffKey(row.id, r.field), { ...(idx.diffs.get(diffKey(row.id, r.field)) ?? {}), open: r });
}

/**
 * Runs `fn` for every master in ALTERID order, counting reads, stopping when the time is up and raising the watermark
 * after each one. After a failure the watermark stays put, so the next run tries that master again.
 */
async function eachMaster<T extends { alterId: number; name: string }>(ctx: PullCtx, key: PullDocKey, entityType: string, list: T[], fn: (m: T) => Promise<void>) {
  let hold = false;
  for (const m of [...list].sort((a, b) => a.alterId - b.alterId)) {
    if (timeUp(ctx)) break;
    bump(ctx, key, "read");
    try {
      await fn(m);
      if (!hold) raiseWatermark(ctx, key, m.alterId);
    } catch (e) {
      if (e instanceof TallyConnectionError) throw e;
      console.error(`[tally] pulling ${entityType} "${m.name}" failed`, e);
      hold = true;
      pullFail(ctx, key, entityType, null, m.name, `Could not bring in “${m.name}” from Tally. It will be tried again on the next sync`);
    }
  }
}

// ================================================================ customers and vendors

type PartyRow = { id: number; name: string; gstin: string | null; address: string | null; city: string | null; state: string | null; phone: string | null; email: string | null; contactPerson: string | null };

async function loadParties(db: DB, kind: PartyKind): Promise<PartyRow[]> {
  if (kind === "customer") {
    return db.select({ id: customers.id, name: customers.name, gstin: customers.gstin, address: customers.address, city: customers.city, state: customers.state, phone: customers.phone, email: customers.email, contactPerson: customers.contactPerson }).from(customers);
  }
  const rows = await db.select({ id: vendors.id, name: vendors.name, gstin: vendors.gstin, address: vendors.address, city: vendors.city, phone: vendors.phone, email: vendors.email, contactPerson: vendors.contactPerson }).from(vendors);
  return rows.map((r) => ({ ...r, state: null }));
}

/** CRM vs Tally, field by field. */
export function compareParty(kind: PartyKind, row: Omit<PartyRow, "id">, t: TallyPartyValues): FieldCompare[] {
  const addrNorm = ` ${normValue("address", t.addressFull)} `;
  const cityNorm = normValue("city", row.city);
  const out: FieldCompare[] = [
    { field: "name", crm: row.name, tally: t.name, same: sameValue("name", row.name, t.name) },
    { field: "gstin", crm: row.gstin, tally: t.gstinValid ? t.gstin : null, same: sameValue("gstin", row.gstin, t.gstin) },
    {
      field: "address", crm: row.address, tally: t.address || null,
      same: sameValue("address", row.address, t.address) || sameValue("address", row.address, t.addressFull)
        || sameValue("address", [row.address, row.city].filter(Boolean).join(" "), t.addressFull),
    },
    { field: "city", crm: row.city, tally: t.city || null, same: sameValue("city", row.city, t.city) || (!!cityNorm && addrNorm.includes(` ${cityNorm} `)) },
  ];
  if (kind === "customer") out.push({ field: "state", crm: row.state, tally: t.state || null, same: sameValue("state", row.state, t.state) });
  out.push(
    { field: "phone", crm: row.phone, tally: t.phone || null, same: t.phoneAlts.some((p) => sameValue("phone", row.phone, p)) },
    { field: "email", crm: row.email, tally: t.email || null, same: t.emailAlts.some((e) => sameValue("email", row.email, e)) },
    { field: "contactPerson", crm: row.contactPerson, tally: t.contactPerson || null, same: sameValue("contactPerson", row.contactPerson, t.contactPerson) },
  );
  return out;
}

async function updateParty(tx: Tx, kind: PartyKind, id: number, fills: Partial<Record<DiffField, string>>) {
  if (kind === "customer") {
    await tx.update(customers).set(fills as Partial<typeof customers.$inferInsert>).where(eq(customers.id, id));
  } else {
    const { state: _state, ...rest } = fills;
    void _state;
    if (Object.keys(rest).length) await tx.update(vendors).set(rest as Partial<typeof vendors.$inferInsert>).where(eq(vendors.id, id));
  }
}

async function createParty(ctx: PullCtx, kind: PartyKind, key: PullDocKey, l: TallyLedgerMaster, t: TallyPartyValues, idx: Index<PartyRow>) {
  if (ctx.dryRun) {
    planned(ctx, { entityType: kind, entityId: null, label: t.name, action: "pull_create", detail: `New in Tally under ${l.parent || PARTY_GROUP[kind]}` });
    bump(ctx, key, "created");
    return;
  }
  const row: Omit<PartyRow, "id"> = {
    name: clip("name", t.name), gstin: t.gstinValid ? t.gstin : null, address: t.address ? clip("address", t.address) : null,
    city: t.city ? clip("city", t.city) : null, state: kind === "customer" && t.state ? clip("state", t.state) : null,
    phone: t.phone ? clip("phone", t.phone) : null, email: t.email ? clip("email", t.email) : null,
    contactPerson: t.contactPerson ? clip("contactPerson", t.contactPerson) : null,
  };
  const tallyName = l.name.trim();
  const { id, link } = await ctx.db.transaction(async (tx) => {
    const { state, ...common } = row;
    const [r] = kind === "customer"
      ? await tx.insert(customers).values({ ...common, ...(state ? { state } : {}), notes: "Added from Tally" }).returning({ id: customers.id })
      : await tx.insert(vendors).values({ ...common, notes: "Added from Tally" }).returning({ id: vendors.id });
    await savePulledLink(tx as unknown as DB, { entityType: kind, entityId: r.id, tallyName, tallyGuid: l.guid || null, alterId: l.alterId || null });
    await audit(tx as unknown as DB, null, "create", kind, r.id, { source: "tally", name: row.name, guid: l.guid || null, group: l.parent || PARTY_GROUP[kind] });
    const [lk] = await tx.select().from(tallyLinks).where(and(eq(tallyLinks.entityType, kind), eq(tallyLinks.entityId, r.id))).limit(1);
    return { id: r.id, link: lk };
  });
  bump(ctx, key, "created");
  remember(idx, { id, ...row, state: kind === "customer" ? row.state ?? "Tamil Nadu" : null });
  if (link) rememberLink(idx, link);
  ctx.cache.set(`${kind}:${lc(tallyName)}`, id);
}

async function pullPartyKind(ctx: PullCtx, kind: PartyKind) {
  const key: PullDocKey = kind === "customer" ? "customers" : "vendors";
  const group = PARTY_GROUP[kind];
  const collectionId = kind === "customer" ? CUSTOMERS_COLLECTION : VENDORS_COLLECTION;
  const reply = await exportOrWarn(ctx, key, `${group} ledgers`,
    ledgerMastersRequest({ company: ctx.cfg.company, collectionId, group, alterIdAbove: watermark(ctx, key) }));
  if (!reply) return;
  const ledgers = parseLedgerMasters(reply.root);
  if (!ledgers.length) return;
  const idx = await loadIndex(ctx.db, kind, await loadParties(ctx.db, kind));
  const replyGuids = new Set(ledgers.map((l) => l.guid.slice(0, 120)).filter(Boolean));

  await eachMaster(ctx, key, kind, ledgers, async (l) => {
    const t = tallyPartyValues(l, kind);
    if (t.gstin && !t.gstinValid) {
      pullFail(ctx, key, kind, null, t.name, `The GSTIN in Tally (${t.gstin}) does not look valid, so it was not used. Correct it in Tally`, "warning");
    }
    const m = matchRecord(idx, l.guid, t.name, t.gstinValid ? t.gstin : "", replyGuids);
    if (m.conflict) {
      pullFail(ctx, key, kind, idx.byName.get(nkey(t.name)) ?? null, t.name,
        `A CRM ${kind} with this name is already linked to the Tally ledger “${m.conflict}”. Rename one of them so the two can be told apart`, "warning");
      return;
    }
    if (!m.id) return createParty(ctx, kind, key, l, t, idx);
    const row = idx.rows.get(m.id)!;
    await settleRecord(ctx, key, idx, row, { tallyName: l.name.trim(), guid: l.guid, alterId: l.alterId }, compareParty(kind, row, t),
      (tx, fills) => updateParty(tx, kind, row.id, fills));
    ctx.cache.set(`${kind}:${lc(l.name)}`, row.id);
  });
}

/** Customer ledgers (Sundry Debtors) and vendor ledgers (Sundry Creditors). */
export async function pullParties(ctx: PullCtx): Promise<void> {
  await pullPartyKind(ctx, "customer");
  if (timeUp(ctx)) return;
  await pullPartyKind(ctx, "vendor");
}

// ================================================================ stock items

type ItemRow = { id: number; name: string; code: string; hsn: string | null; gstRate: number; uom: string };

/** CRM vs Tally for a stock item. */
export function compareItem(row: Omit<ItemRow, "id" | "code">, t: TallyStockItem): FieldCompare[] {
  return [
    { field: "name", crm: row.name, tally: t.name, same: sameValue("name", row.name, t.name) },
    { field: "hsn", crm: row.hsn, tally: t.hsn || null, same: sameValue("hsn", row.hsn, t.hsn) },
    { field: "gstRate", crm: String(row.gstRate), tally: t.gstRate == null ? null : String(t.gstRate), same: t.gstRate == null || sameValue("gstRate", row.gstRate, t.gstRate) },
    { field: "uom", crm: row.uom, tally: t.uom || null, same: sameValue("uom", row.uom, t.uom) },
  ];
}

/** A unique item code for an item first seen in Tally (same scheme as resolve.ts). */
function freeItemCode(idx: Index<ItemRow>, name: string): string {
  const base = `T-${createHash("sha1").update(lc(name)).digest("hex").slice(0, 8).toUpperCase()}`;
  for (let k = 0; k < 50; k++) {
    const code = k ? `${base}-${k}` : base;
    if (!idx.codes.has(code)) return code;
  }
  return `${base}-${Date.now() % 100000}`;
}

async function createItem(ctx: PullCtx, t: TallyStockItem, idx: Index<ItemRow>) {
  if (ctx.dryRun) {
    planned(ctx, { entityType: "item", entityId: null, label: t.name, action: "pull_create", detail: `New stock item in Tally${t.parent ? ` (${t.parent})` : ""}` });
    bump(ctx, "items", "created");
    return;
  }
  const row: Omit<ItemRow, "id"> = {
    name: clip("name", t.name), code: freeItemCode(idx, t.name), hsn: t.hsn ? clip("hsn", t.hsn) : null,
    gstRate: t.gstRate != null && Number.isFinite(t.gstRate) ? t.gstRate : 18, uom: clip("uom", t.uom || "Nos"),
  };
  const { id, link } = await ctx.db.transaction(async (tx) => {
    const [r] = await tx.insert(items).values({
      ...row, system: "general", groupName: (t.parent || "From Tally").slice(0, 120), description: "Added from Tally",
    }).returning({ id: items.id });
    await savePulledLink(tx as unknown as DB, { entityType: "item", entityId: r.id, tallyName: t.name, tallyGuid: t.guid || null, alterId: t.alterId || null });
    await audit(tx as unknown as DB, null, "create", "item", r.id, { source: "tally", name: row.name, code: row.code, guid: t.guid || null });
    const [lk] = await tx.select().from(tallyLinks).where(and(eq(tallyLinks.entityType, "item"), eq(tallyLinks.entityId, r.id))).limit(1);
    return { id: r.id, link: lk };
  });
  bump(ctx, "items", "created");
  remember(idx, { id, ...row });
  if (link) rememberLink(idx, link);
  ctx.cache.set(`item:${lc(t.name)}`, id);
}

/** Stock items with HSN, unit and GST rate. */
export async function pullItems(ctx: PullCtx): Promise<void> {
  const reply = await exportOrWarn(ctx, "items", "Stock items", stockItemsRequest({ company: ctx.cfg.company, alterIdAbove: watermark(ctx, "items") }));
  if (!reply) return;
  const list = parseStockItemMasters(reply.root);
  if (!list.length) return;
  const rows = await ctx.db.select({ id: items.id, name: items.name, code: items.code, hsn: items.hsn, gstRate: items.gstRate, uom: items.uom }).from(items);
  const idx = await loadIndex(ctx.db, "item", rows);
  const replyGuids = new Set(list.map((i) => i.guid.slice(0, 120)).filter(Boolean));

  await eachMaster(ctx, "items", "item", list, async (t) => {
    const m = matchRecord(idx, t.guid, t.name, "", replyGuids);
    if (m.conflict) {
      pullFail(ctx, "items", "item", idx.byName.get(nkey(t.name)) ?? null, t.name,
        `A CRM item with this name is already linked to the Tally stock item “${m.conflict}”. Rename one of them so the two can be told apart`, "warning");
      return;
    }
    if (!m.id) return createItem(ctx, t, idx);
    const row = idx.rows.get(m.id)!;
    await settleRecord(ctx, "items", idx, row, { tallyName: t.name, guid: t.guid, alterId: t.alterId }, compareItem(row, t), async (tx, fills) => {
      const set: Partial<typeof items.$inferInsert> = {};
      if (fills.name) set.name = fills.name;
      if (fills.hsn) set.hsn = fills.hsn;
      if (fills.uom) set.uom = fills.uom;
      if (fills.gstRate && Number.isFinite(Number(fills.gstRate))) set.gstRate = Number(fills.gstRate);
      if (Object.keys(set).length) await tx.update(items).set(set).where(eq(items.id, row.id));
    });
    ctx.cache.set(`item:${lc(t.name)}`, row.id);
  });
}
