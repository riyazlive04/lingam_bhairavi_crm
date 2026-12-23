/**
 * GST lookup service: fetch the public taxpayer details of a GSTIN (legal name, trade name, principal place of
 * business, status, registration type), the way Tally fills the party when a GSTIN is typed. Pure module: each
 * provider is a small adapter (how to ask, how to read the answer), so another provider is one more entry here.
 * The server side (key, cache, rate limit) is lib/gst-lookup.ts. Maintainer: Sirah Digital.
 *
 * PROVIDERS (checked against their own docs, 23 Dec 2026)
 *   gstinapi.in (default): GET https://www.gstinapi.in/v1/gstin/{GSTIN} with header x-api-key. Pay per lookup from
 *     prepaid credits (Rs 199 for 250 = Rs 0.80, Rs 999 for 2,000 = Rs 0.50, Rs 2,499 for 6,250 = Rs 0.40, plus GST;
 *     credits do not expire), 75 free lookups on signup; an invalid GSTIN (400) is not charged. 60 requests a minute.
 *     Free key check: GET /v1/gstin/stats/me.
 *   AppyFlow: POST https://appyflow.in/api/verifyGST with gstNo and key_secret. Rs 0.50 a lookup (Rs 0.40 on a
 *     recharge above Rs 1,000, plus GST), 50 free. Answers in the GST portal's own field names (lgnm, tradeNam, pradr).
 *     Errors come back as { error: true, message } even with HTTP 200.
 */

export const GST_PROVIDERS = {
  gstinapi: {
    label: "gstinapi.in",
    signupUrl: "https://www.gstinapi.in/register",
    pricingUrl: "https://www.gstinapi.in/pricing",
    docsUrl: "https://www.gstinapi.in/docs",
    price: "From Rs 0.80 down to Rs 0.40 a lookup (prepaid credits, plus GST). 75 free lookups after signing up. A GSTIN in the wrong format is not charged.",
    keyHint: "The key starts with gak_",
    freeTest: true,
  },
  appyflow: {
    label: "AppyFlow",
    signupUrl: "https://appyflow.in/verify-gst/#getKey",
    pricingUrl: "https://appyflow.in/verify-gst/",
    docsUrl: "https://appyflow.in/verify-gst/",
    price: "Rs 0.50 a lookup (Rs 0.40 on a recharge above Rs 1,000, plus GST). 50 free lookups.",
    keyHint: "The key secret from the AppyFlow dashboard",
    freeTest: false,
  },
} as const;

export type GstProviderKey = keyof typeof GST_PROVIDERS;
export const GST_PROVIDER_KEYS = Object.keys(GST_PROVIDERS) as GstProviderKey[];
export const DEFAULT_GST_PROVIDER: GstProviderKey = "gstinapi";
export const isGstProvider = (v: unknown): v is GstProviderKey => typeof v === "string" && v in GST_PROVIDERS;

/** The details shown to the user and kept in the cache. Strings are "" when the provider did not give them. */
export type GstTaxpayer = {
  gstin: string;
  legalName: string;
  tradeName: string;
  /** as the GST portal says it: Active, Cancelled, Suspended, Inactive */
  status: string;
  active: boolean;
  /** Regular, Composition, Input Service Distributor, SEZ ... */
  registrationType: string;
  /** Proprietorship, Private Limited Company, Partnership ... */
  constitution: string;
  /** registration date, ISO when it could be read */
  registeredOn: string;
  /** principal place of business without city, district, state and pincode */
  address: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
};

export type LookupErrorCode = "bad_key" | "no_credit" | "rate" | "down" | "invalid" | "failed";
export type ProviderOutcome =
  | { kind: "found"; data: GstTaxpayer }
  | { kind: "not_found" }
  | { kind: "error"; code: LookupErrorCode; message: string };

export type GstAdapter = {
  key: GstProviderKey;
  /** the HTTP request for one GSTIN (server only: it carries the key) */
  request(gstin: string, apiKey: string): { url: string; init: RequestInit };
  /** reads the provider's answer */
  parse(status: number, body: unknown, gstin: string): ProviderOutcome;
  /** a request that checks the key without a paid lookup, when the provider has one */
  testRequest?(apiKey: string): { url: string; init: RequestInit };
};

// ---------------------------------------------------------------- helpers

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : typeof v === "number" ? String(v) : "");
const join = (parts: unknown[], sep = ", ") => parts.map(str).filter(Boolean).filter((p, i, a) => a.indexOf(p) === i).join(sep);

/** "17/12/2019" or "2019-12-17" to ISO; anything else kept as it came. */
export function isoDateOf(v: unknown): string {
  const s = str(v);
  const dmy = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(s);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return iso ? iso[1] : s;
}

const isActive = (status: string) => /^active$/i.test(status.trim());

/** Turns a provider's error text into one of our codes, for providers that answer errors in the body. */
function codeFromMessage(message: string): LookupErrorCode | "not_found" {
  const m = message.toLowerCase();
  if (/key|secret|unauthori[sz]ed|auth/.test(m)) return "bad_key";
  if (/credit|balance|recharge|wallet|insufficient/.test(m)) return "no_credit";
  if (/limit|too many/.test(m)) return "rate";
  if (/not found|no record|does not exist|not registered/.test(m)) return "not_found";
  if (/invalid gst|gstin.*invalid|invalid.*gstin/.test(m)) return "invalid";
  return "failed";
}

const MESSAGES: Record<LookupErrorCode, string> = {
  bad_key: "The GST lookup key was refused. Ask the owner to check it in Settings, System.",
  no_credit: "The GST lookup account has no credits left. Ask the owner to recharge it.",
  rate: "The GST lookup service is busy. Try again in a minute.",
  down: "The GST lookup service is not answering right now. Try again later. You can still type the details and save.",
  invalid: "The GST lookup service says this GSTIN is not valid. Check it with the party.",
  failed: "The details could not be fetched. You can still type them and save.",
};
export const lookupMessage = (code: LookupErrorCode) => MESSAGES[code];
const err = (code: LookupErrorCode): ProviderOutcome => ({ kind: "error", code, message: MESSAGES[code] });

function httpError(status: number): ProviderOutcome {
  if (status === 401 || status === 403) return err("bad_key");
  if (status === 402) return err("no_credit");
  if (status === 429) return err("rate");
  if (status === 404) return { kind: "not_found" };
  if (status === 400 || status === 422) return err("invalid");
  if (status >= 500) return err("down");
  return err("failed");
}

// ---------------------------------------------------------------- gstinapi.in

const GSTINAPI_BASE = "https://www.gstinapi.in/v1/gstin";

const gstinapi: GstAdapter = {
  key: "gstinapi",
  request: (gstin, apiKey) => ({
    url: `${GSTINAPI_BASE}/${encodeURIComponent(gstin)}`,
    init: { method: "GET", headers: { "x-api-key": apiKey, Accept: "application/json" } },
  }),
  testRequest: (apiKey) => ({ url: `${GSTINAPI_BASE}/stats/me`, init: { method: "GET", headers: { "x-api-key": apiKey, Accept: "application/json" } } }),
  parse(status, body, gstin) {
    const b = obj(body);
    if (status !== 200 || b.success === false) {
      if (status === 200) {
        const c = codeFromMessage(str(b.error));
        return c === "not_found" ? { kind: "not_found" } : err(c);
      }
      return httpError(status);
    }
    const d = obj(b.data);
    if (!Object.keys(d).length) return { kind: "not_found" };
    const a = obj(d.address_details);
    const street = join([a.building_number, a.building_name, a.floor, a.street, a.locality, a.landmark]);
    const status_ = str(d.status);
    return {
      kind: "found",
      data: {
        gstin: str(b.gstin || d.gstin).toUpperCase() || gstin,
        legalName: str(d.legal_name),
        tradeName: str(d.trade_name),
        status: status_,
        active: isActive(status_),
        registrationType: str(d.taxpayer_type),
        constitution: str(d.business_constitution),
        registeredOn: isoDateOf(d.registration_date),
        address: street || str(d.address),
        city: str(a.city || d.city || a.locality),
        district: str(a.district),
        state: str(a.state),
        pincode: str(a.pincode || d.pincode),
      },
    };
  },
};

// ---------------------------------------------------------------- AppyFlow

const appyflow: GstAdapter = {
  key: "appyflow",
  request: (gstin, apiKey) => ({
    url: "https://appyflow.in/api/verifyGST",
    init: {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ gstNo: gstin, key_secret: apiKey }).toString(),
    },
  }),
  parse(status, body, gstin) {
    const b = obj(body);
    if (b.error === true || b.error === "true") {
      const c = codeFromMessage(str(b.message));
      return c === "not_found" ? { kind: "not_found" } : err(c);
    }
    if (status !== 200) return httpError(status);
    const t = obj(b.taxpayerInfo);
    if (!Object.keys(t).length) return { kind: "not_found" };
    const a = obj(obj(t.pradr).addr);
    const status_ = str(t.sts);
    // the portal has no city field: the locality is the town (Hosur), the district is wider (Krishnagiri)
    const city = str(a.city || a.loc || a.dst);
    return {
      kind: "found",
      data: {
        gstin: str(t.gstin).toUpperCase() || gstin,
        legalName: str(t.lgnm),
        tradeName: str(t.tradeNam),
        status: status_,
        active: isActive(status_),
        registrationType: str(t.dty),
        constitution: str(t.ctb),
        registeredOn: isoDateOf(t.rgdt),
        address: join([a.bno, a.bnm, a.flno, a.st, str(a.loc) !== city ? a.loc : ""]),
        city,
        district: str(a.dst),
        state: str(a.stcd),
        pincode: str(a.pncd),
      },
    };
  },
};

export const GST_ADAPTERS: Record<GstProviderKey, GstAdapter> = { gstinapi, appyflow };

/** The address as one block for the party's Address field: street, then city and pincode. */
export function taxpayerAddress(t: Pick<GstTaxpayer, "address" | "city" | "district" | "pincode">): string {
  const place = join([t.city, t.district && t.district !== t.city ? t.district : ""]);
  return [t.address, [place, t.pincode].filter(Boolean).join(" - ")].filter(Boolean).join("\n");
}

/** Name to put on the party: the trade name when it has one (what is printed on bills), else the legal name. */
export const taxpayerName = (t: Pick<GstTaxpayer, "legalName" | "tradeName">) => t.tradeName || t.legalName;
