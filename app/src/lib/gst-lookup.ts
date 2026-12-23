/**
 * GST lookup service, server side: the admin's key (Settings, System), the 30-day cache, the per-user rate limit and
 * the call itself. The providers are in lib/gst-lookup-core.ts. Maintainer: Sirah Digital.
 *
 * SETTINGS  settings key "gstlookup.config" = { enabled, provider, apiKey (sealed with AES-256-GCM, tally/config
 *           sealSecret), updatedAt }. The key never leaves the server: pages see the last 4 characters only.
 * CACHE     gst_lookups rows with result "found" are reused for 30 days, so a GSTIN is paid for once a month at most.
 *           A "not found" answer is reused for a day.
 * LIMIT     every live call is a gst_lookups row with the user: 10 a minute and 200 a day per user.
 * FAILURE   never throws for the user: forms keep working and save without the details.
 */
import "server-only";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { gstLookups, settings } from "@/db/schema";
import { openSecret, sealSecret } from "@/lib/tally/config";
import { keyHint } from "@/lib/doc-reader-core";
import { checkGstin } from "@/lib/gstin";
import {
  DEFAULT_GST_PROVIDER, GST_ADAPTERS, GST_PROVIDERS, isGstProvider, lookupMessage,
  type GstProviderKey, type GstTaxpayer, type LookupErrorCode, type ProviderOutcome,
} from "./gst-lookup-core";

export const GST_LOOKUP_KEY = "gstlookup.config";
export const CACHE_DAYS = 30;
const NOT_FOUND_HOURS = 24;
export const RATE_PER_MINUTE = 10;
export const RATE_PER_DAY = 200;
const TIMEOUT_MS = 12_000;

export const NO_KEY_MESSAGE = "Add a GST lookup key in Settings to fill the name and address automatically";

type Stored = { enabled?: unknown; provider?: unknown; apiKey?: unknown; updatedAt?: unknown };
export type GstLookupStatus = {
  enabled: boolean; provider: GstProviderKey; hasKey: boolean; keyReadable: boolean; hint: string; updatedAt: string | null;
  /** switched on with a usable key: lookups will be made */
  ready: boolean;
};

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

async function loadStored(db: DB): Promise<Stored> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, GST_LOOKUP_KEY)).limit(1);
  return row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? (row.value as Stored) : {};
}

export async function gstLookupStatus(db: DB): Promise<GstLookupStatus> {
  const s = await loadStored(db);
  const sealed = typeof s.apiKey === "string" ? s.apiKey : "";
  const key = openSecret(sealed);
  const enabled = s.enabled !== false;
  return {
    enabled, provider: isGstProvider(s.provider) ? s.provider : DEFAULT_GST_PROVIDER,
    hasKey: !!sealed, keyReadable: !!key, hint: keyHint(key), updatedAt: typeof s.updatedAt === "string" ? s.updatedAt : null,
    ready: enabled && !!key,
  };
}

/** True when lookups are switched on and a usable key is saved (the forms show the lookup only then). */
export async function gstLookupReady(db: DB): Promise<boolean> {
  return (await gstLookupStatus(db)).ready;
}

async function activeConfig(db: DB): Promise<{ provider: GstProviderKey; key: string } | null> {
  const s = await loadStored(db);
  if (s.enabled === false) return null;
  const key = openSecret(typeof s.apiKey === "string" ? s.apiKey : "");
  return key ? { provider: isGstProvider(s.provider) ? s.provider : DEFAULT_GST_PROVIDER, key } : null;
}

/** The stored key (server only), for the Test key button when no new key was typed. */
export async function storedGstLookupKey(db: DB): Promise<string> {
  const s = await loadStored(db);
  return openSecret(typeof s.apiKey === "string" ? s.apiKey : "");
}

/**
 * Saves the settings. `apiKey` undefined keeps the stored key, "" removes it. Returns what changed (no secrets) for
 * the audit entry. Callers check permissions first (requireWrite("settings")).
 */
export async function saveGstLookupConfig(db: DB, input: { enabled: boolean; provider: GstProviderKey; apiKey?: string }) {
  const before = await loadStored(db);
  const sealedBefore = typeof before.apiKey === "string" ? before.apiKey : "";
  const apiKey = input.apiKey === undefined ? sealedBefore : input.apiKey ? sealSecret(input.apiKey) : "";
  const value = { enabled: input.enabled, provider: input.provider, apiKey, updatedAt: new Date().toISOString() };
  await db.insert(settings).values({ key: GST_LOOKUP_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  return {
    enabled: [before.enabled !== false, value.enabled] as [boolean, boolean],
    provider: [isGstProvider(before.provider) ? before.provider : DEFAULT_GST_PROVIDER, value.provider] as [string, string],
    key: input.apiKey === undefined ? "kept" : input.apiKey ? (sealedBefore ? "replaced" : "added") : "removed",
  };
}

const isTimeout = (e: unknown) => e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");

/** One call to the provider. Never throws: network trouble is an error outcome. */
export async function callProvider(provider: GstProviderKey, key: string, gstin: string, fetchImpl: FetchLike = fetch): Promise<ProviderOutcome> {
  const a = GST_ADAPTERS[provider];
  const { url, init } = a.request(gstin, key);
  try {
    const res = await fetchImpl(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await res.json().catch(() => null);
    return a.parse(res.status, body, gstin);
  } catch (e) {
    return { kind: "error", code: isTimeout(e) ? "down" : "failed", message: lookupMessage(isTimeout(e) ? "down" : "failed") };
  }
}

/**
 * Checks a key: with the provider's free check when it has one, else one lookup of `sampleGstin` (the company's own
 * GSTIN, one paid call). Never throws.
 */
export async function testGstLookupKey(provider: GstProviderKey, key: string, sampleGstin: string | null, fetchImpl: FetchLike = fetch): Promise<{ ok: boolean; message: string }> {
  const a = GST_ADAPTERS[provider];
  const label = GST_PROVIDERS[provider].label;
  if (a.testRequest) {
    const { url, init } = a.testRequest(key);
    try {
      const res = await fetchImpl(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.ok) return { ok: true, message: `The key works with ${label}. No lookup was charged` };
      const o = a.parse(res.status, await res.json().catch(() => null), "");
      return { ok: false, message: o.kind === "error" ? o.message : `${label} did not accept the key` };
    } catch (e) {
      return { ok: false, message: isTimeout(e) ? `${label} did not answer in time. Check the server's internet connection` : `Could not reach ${label} from the server` };
    }
  }
  const g = checkGstin(sampleGstin);
  if (!g.ok) return { ok: false, message: "Add the company GSTIN in Settings first, so the key can be checked with one lookup of it" };
  const o = await callProvider(provider, key, g.gstin, fetchImpl);
  if (o.kind === "found") return { ok: true, message: `The key works with ${label}: ${o.data.legalName || g.gstin}. This check used one lookup` };
  if (o.kind === "not_found") return { ok: true, message: `The key works with ${label}. This check used one lookup` };
  return { ok: false, message: o.message };
}

export type LookupResult =
  | { ok: true; data: GstTaxpayer; cached: boolean; at: string; provider: GstProviderKey }
  | { ok: false; code: LookupErrorCode | "no_key" | "not_found" | "rate_limited"; message: string };

/**
 * Public taxpayer details of a GSTIN for this user: cache first, then the provider. Never throws.
 * @example const r = await lookupGstin(db, user.id, "33BOAPS0323D1ZM"); if (r.ok) use(r.data.legalName);
 */
export async function lookupGstin(db: DB, userId: number | null, raw: string, opts: { fetchImpl?: FetchLike; now?: Date } = {}): Promise<LookupResult> {
  try {
    const g = checkGstin(raw);
    if (!g.ok) return { ok: false, code: "invalid", message: g.problem || "Type the GSTIN first" };
    const now = opts.now ?? new Date();
    const cfg = await activeConfig(db);
    // cached details are free, so they are shown even when the key was removed later
    const since = new Date(now.getTime() - CACHE_DAYS * 86_400_000);
    const [hit] = await db.select().from(gstLookups)
      .where(and(eq(gstLookups.gstin, g.gstin), eq(gstLookups.result, "found"), gte(gstLookups.at, since))).orderBy(desc(gstLookups.at)).limit(1);
    if (hit?.data) return { ok: true, data: hit.data as GstTaxpayer, cached: true, at: new Date(hit.at).toISOString(), provider: isGstProvider(hit.provider) ? hit.provider : DEFAULT_GST_PROVIDER };
    if (!cfg) return { ok: false, code: "no_key", message: NO_KEY_MESSAGE };
    const [miss] = await db.select({ at: gstLookups.at }).from(gstLookups)
      .where(and(eq(gstLookups.gstin, g.gstin), eq(gstLookups.result, "not_found"), gte(gstLookups.at, new Date(now.getTime() - NOT_FOUND_HOURS * 3_600_000)))).limit(1);
    if (miss) return { ok: false, code: "not_found", message: "No taxpayer was found for this GSTIN. Check it with the party." };
    if (userId != null) {
      const count = sql<number>`count(*)`.mapWith(Number);
      const [[m], [d]] = await Promise.all([
        db.select({ n: count }).from(gstLookups).where(and(eq(gstLookups.userId, userId), gte(gstLookups.at, new Date(now.getTime() - 60_000)))),
        db.select({ n: count }).from(gstLookups).where(and(eq(gstLookups.userId, userId), gte(gstLookups.at, new Date(now.getTime() - 86_400_000)))),
      ]);
      if ((m?.n ?? 0) >= RATE_PER_MINUTE) return { ok: false, code: "rate_limited", message: "Many GSTINs were looked up in the last minute. Wait a minute and try again." };
      if ((d?.n ?? 0) >= RATE_PER_DAY) return { ok: false, code: "rate_limited", message: `You have looked up ${RATE_PER_DAY} GSTINs today, the daily limit. Type the details by hand or try again tomorrow.` };
    }
    const o = await callProvider(cfg.provider, cfg.key, g.gstin, opts.fetchImpl);
    const result = o.kind === "found" ? "found" : o.kind === "not_found" ? "not_found" : "error";
    await db.insert(gstLookups).values({
      gstin: g.gstin, userId, provider: cfg.provider, result, data: o.kind === "found" ? o.data : o.kind === "error" ? { code: o.code } : null, at: now,
    });
    if (o.kind === "found") return { ok: true, data: o.data, cached: false, at: now.toISOString(), provider: cfg.provider };
    if (o.kind === "not_found") return { ok: false, code: "not_found", message: "No taxpayer was found for this GSTIN. Check it with the party." };
    return { ok: false, code: o.code, message: o.message };
  } catch (e) {
    console.error("[gst-lookup]", e);
    return { ok: false, code: "failed", message: lookupMessage("failed") };
  }
}
