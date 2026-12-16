/**
 * Finding the CRM record for a Tally party ledger or stock item named on a voucher. Maintainer: Sirah Digital.
 *
 * Used by the document pulls (sales, purchases, notes, payments) so a voucher can be brought in even when the
 * masters pull has not seen that ledger yet. Order: an existing Tally link by name, then GSTIN, then the CRM name
 * (case-insensitive). When nothing matches, a minimal CRM record is created (real runs only) and linked; the masters
 * pull fills in the details and flags differences later. The masters module (masters.ts) owns the full comparison.
 */
import "server-only";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { customers, items, vendors } from "@/db/schema";
import { audit } from "@/lib/audit";
import { isValidGstin, stateFromGstin } from "../xml";
import { bump, lc, linkByName, planned, savePulledLink, type PullCtx } from "./types";

export type PartyKind = "customer" | "vendor";

export type Resolved = { id: number | null; created: boolean };

/**
 * CRM customer / vendor id for a Tally party ledger. In a dry run a missing party returns { id: null, created: true }
 * (a real run would create it). Returns { id: null, created: false } only for a blank name.
 */
export async function resolveParty(ctx: PullCtx, kind: PartyKind, p: { name: string; gstin?: string | null; state?: string | null }, opts: { create?: boolean } = {}): Promise<Resolved> {
  const name = p.name.trim();
  if (!name) return { id: null, created: false };
  const key = `${kind}:${lc(name)}`;
  const hit = ctx.cache.get(key);
  if (hit) return { id: hit, created: false };
  const table = kind === "customer" ? customers : vendors;

  let id: number | null = (await linkByName(ctx.db, kind, name))?.entityId ?? null;
  const gstin = p.gstin && isValidGstin(p.gstin) ? p.gstin.trim().toUpperCase() : null;
  if (!id && gstin) {
    const [r] = await ctx.db.select({ id: table.id }).from(table).where(sql`upper(${table.gstin}) = ${gstin}`).limit(1);
    id = r?.id ?? null;
  }
  if (!id) {
    const [r] = await ctx.db.select({ id: table.id }).from(table).where(sql`lower(${table.name}) = ${lc(name)}`).limit(1);
    id = r?.id ?? null;
  }
  if (id) {
    if (!ctx.dryRun) await savePulledLink(ctx.db, { entityType: kind, entityId: id, tallyName: name });
    ctx.cache.set(key, id);
    return { id, created: false };
  }
  if (opts.create === false) return { id: null, created: false };
  const countKey = kind === "customer" ? "customers" : "vendors";
  if (ctx.dryRun) {
    planned(ctx, { entityType: kind, entityId: null, label: name, action: "pull_create", detail: "New in Tally" });
    bump(ctx, countKey, "created");
    return { id: null, created: true };
  }
  const state = stateFromGstin(gstin) ?? (p.state?.trim() || null);
  const [row] = kind === "customer"
    ? await ctx.db.insert(customers).values({ name: name.slice(0, 200), gstin, ...(state ? { state: state.slice(0, 60) } : {}), notes: "Added from Tally" }).returning({ id: customers.id })
    : await ctx.db.insert(vendors).values({ name: name.slice(0, 200), gstin, notes: "Added from Tally" }).returning({ id: vendors.id });
  await savePulledLink(ctx.db, { entityType: kind, entityId: row.id, tallyName: name });
  await audit(ctx.db, null, "create", kind, row.id, { source: "tally", name });
  bump(ctx, countKey, "created");
  ctx.cache.set(key, row.id);
  return { id: row.id, created: true };
}

/** A unique item code for an item first seen in Tally (items.code is unique). */
async function freeItemCode(ctx: PullCtx, name: string): Promise<string> {
  const base = `T-${createHash("sha1").update(lc(name)).digest("hex").slice(0, 8).toUpperCase()}`;
  for (let k = 0; k < 20; k++) {
    const code = k ? `${base}-${k}` : base;
    const [taken] = await ctx.db.select({ id: items.id }).from(items).where(eq(items.code, code)).limit(1);
    if (!taken) return code;
  }
  return `${base}-${Date.now() % 100000}`;
}

/** CRM item id for a Tally stock item name (link, then item name, then item code). Same dry-run rules as resolveParty. */
export async function resolveItem(ctx: PullCtx, p: { name: string; hsn?: string | null; gstRate?: number | null; uom?: string | null }, opts: { create?: boolean } = {}): Promise<Resolved> {
  const name = p.name.trim();
  if (!name) return { id: null, created: false };
  const key = `item:${lc(name)}`;
  const hit = ctx.cache.get(key);
  if (hit) return { id: hit, created: false };
  let id: number | null = (await linkByName(ctx.db, "item", name))?.entityId ?? null;
  if (!id) {
    const [r] = await ctx.db.select({ id: items.id }).from(items).where(sql`lower(${items.name}) = ${lc(name)} or lower(${items.code}) = ${lc(name)}`).limit(1);
    id = r?.id ?? null;
  }
  if (id) {
    if (!ctx.dryRun) await savePulledLink(ctx.db, { entityType: "item", entityId: id, tallyName: name });
    ctx.cache.set(key, id);
    return { id, created: false };
  }
  if (opts.create === false) return { id: null, created: false };
  if (ctx.dryRun) {
    planned(ctx, { entityType: "item", entityId: null, label: name, action: "pull_create", detail: "New stock item in Tally" });
    bump(ctx, "items", "created");
    return { id: null, created: true };
  }
  const [row] = await ctx.db.insert(items).values({
    code: await freeItemCode(ctx, name), name: name.slice(0, 200), system: "general", groupName: "From Tally",
    uom: (p.uom?.trim() || "Nos").slice(0, 20), hsn: p.hsn?.trim().slice(0, 20) || null,
    ...(p.gstRate != null && Number.isFinite(p.gstRate) ? { gstRate: p.gstRate } : {}),
    description: "Added from Tally",
  }).returning({ id: items.id });
  await savePulledLink(ctx.db, { entityType: "item", entityId: row.id, tallyName: name });
  await audit(ctx.db, null, "create", "item", row.id, { source: "tally", name });
  bump(ctx, "items", "created");
  ctx.cache.set(key, row.id);
  return { id: row.id, created: true };
}
