/**
 * Tally sync settings (settings key "tally.config"): zod schema, defaults, secret masking and sealing.
 * Maintainer: Sirah Digital.
 *
 * Secrets (basic-auth password, shared header value) are stored sealed with AES-256-GCM using a key derived
 * from AUTH_SECRET, and are never sent back to the browser in full (see maskSecret).
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isLiveDeployment } from "../deploy-env";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { settings } from "@/db/schema";
import { DEFAULT_LEDGERS, DEFAULT_VOUCHER_TYPES } from "./xml";

export const TALLY_CONFIG_KEY = "tally.config";

const name = (label: string) => z.string().trim().min(1, `${label} is required`).max(120, `${label} is too long`);

export const ledgersSchema = z.object({
  sales: name("Sales ledger"), purchase: name("Purchase ledger"),
  /** optional: inter-state (IGST) sales / purchase ledgers; blank = use sales / purchase */
  salesInterstate: z.string().trim().max(120, "Inter-state sales ledger is too long").default(""),
  purchaseInterstate: z.string().trim().max(120, "Inter-state purchase ledger is too long").default(""),
  /** optional (v6): sales ledger for bills of supply (without GST); blank = use the sales ledger */
  salesNoGst: z.string().trim().max(120, "Sales without GST ledger is too long").default(""),
  cgstOutput: name("Output CGST ledger"), sgstOutput: name("Output SGST ledger"), igstOutput: name("Output IGST ledger"),
  cgstInput: name("Input CGST ledger"), sgstInput: name("Input SGST ledger"), igstInput: name("Input IGST ledger"),
  roundOff: name("Round off ledger"), cash: name("Cash ledger"), bank: name("Bank ledger"),
});

export const voucherTypesSchema = z.object({
  sales: name("Sales voucher type"), purchase: name("Purchase voucher type"), receipt: name("Receipt voucher type"),
  payment: name("Payment voucher type"), creditNote: name("Credit note voucher type"), debitNote: name("Debit note voucher type"),
});

export const pushSchema = z.object({
  customers: z.boolean(), vendors: z.boolean(), stockItems: z.boolean(),
  sales: z.boolean(), purchases: z.boolean(), receipts: z.boolean(), payments: z.boolean(),
  creditNotes: z.boolean(), debitNotes: z.boolean(),
});

/** v6: what the CRM brings in from Tally (Tally to CRM import). Each kind can be switched off on its own. */
export const pullSchema = z.object({
  customers: z.boolean(), vendors: z.boolean(), items: z.boolean(),
  sales: z.boolean(), purchases: z.boolean(), receipts: z.boolean(), payments: z.boolean(),
  creditNotes: z.boolean(), debitNotes: z.boolean(), openingBalances: z.boolean(),
});
export type PullKinds = z.infer<typeof pullSchema>;

/** Hosts a live URL may never point at (this server itself, cloud metadata). */
export function blockedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h.endsWith(".localhost") || h === "0.0.0.0" || h === "::" || h === "::1"
    || /^127\./.test(h) || /^169\.254\./.test(h) || h === "metadata.google.internal";
}

export const tallyUrlSchema = z.string().trim().max(300).refine((u) => {
  if (!u) return true;
  try {
    const x = new URL(u);
    return (x.protocol === "http:" || x.protocol === "https:") && !x.username && !x.password && !blockedHost(x.hostname);
  } catch { return false; }
}, "Enter a full address such as http://203.0.113.10:9000 or https://tally.example.com");

export const authSchema = z.object({
  /** none | basic (Authorization: Basic) | header (a shared secret header added by your reverse proxy) */
  type: z.enum(["none", "basic", "header"]),
  username: z.string().trim().max(120),
  /** sealed password ("enc:v1:...") or "" */
  password: z.string().max(2000),
  headerName: z.string().trim().max(60).regex(/^[A-Za-z0-9-]*$/, "Header name may use letters, digits and dashes only"),
  /** sealed header value or "" */
  headerValue: z.string().max(2000),
});

export const tallyConfigSchema = z.object({
  enabled: z.boolean(),
  /** demo (built-in practice Tally) | agent (v6: Tally on an office PC, through the LBE Tally Connector) | live (a Tally address the CRM calls) */
  mode: z.enum(["demo", "agent", "live"]),
  url: tallyUrlSchema,
  company: z.string().trim().max(200),
  /** v7 two companies: Chakraa Fire's company name in Tally (blank = not connected). Read only: Tally to CRM. */
  chakraaCompany: z.string().trim().max(200).default(""),
  invoiceMode: z.enum(["accounting", "item"]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be a date"),
  /** v6: what comes in from Tally (replaces the older single "pullReceipts" switch, which maps to pull.receipts) */
  pull: pullSchema,
  ledgers: ledgersSchema,
  voucherTypes: voucherTypesSchema,
  push: pushSchema,
  auth: authSchema,
  /** v6, connector mode: minutes between automatic syncs (0 = only the daily 8:00 AM sync) */
  autoSyncMinutes: z.union([z.literal(0), z.literal(15), z.literal(30), z.literal(60), z.literal(120)]),
  /** v6: both (CRM sends to Tally and reads back) | pull (Tally to CRM only: nothing is ever written to Tally) */
  direction: z.enum(["both", "pull"]),
}).superRefine((c, ctx) => {
  if (c.mode === "live" && c.enabled && !c.url) ctx.addIssue({ code: "custom", path: ["url"], message: "Enter the Tally address before turning on live sync" });
  if (c.mode !== "demo" && c.enabled && !c.company) ctx.addIssue({ code: "custom", path: ["company"], message: "Enter the company name exactly as it appears in Tally" });
  if (c.auth.type === "header" && !c.auth.headerName) ctx.addIssue({ code: "custom", path: ["auth", "headerName"], message: "Enter the header name your proxy checks" });
  if (c.auth.type === "basic" && !c.auth.username) ctx.addIssue({ code: "custom", path: ["auth", "username"], message: "Enter the user name for the proxy" });
});

export type TallyConfig = z.infer<typeof tallyConfigSchema>;

export const DEFAULT_TALLY_CONFIG: TallyConfig = {
  enabled: false,
  mode: "demo",
  url: "",
  company: "",
  chakraaCompany: "",
  invoiceMode: "accounting",
  startDate: "2026-04-01",
  pull: { customers: true, vendors: true, items: true, sales: true, purchases: true, receipts: true, payments: true, creditNotes: true, debitNotes: true, openingBalances: true },
  ledgers: { ...DEFAULT_LEDGERS },
  voucherTypes: { ...DEFAULT_VOUCHER_TYPES },
  push: { customers: true, vendors: true, stockItems: false, sales: true, purchases: true, receipts: true, payments: true, creditNotes: true, debitNotes: true },
  auth: { type: "none", username: "", password: "", headerName: "", headerValue: "" },
  autoSyncMinutes: 60,
  // v6: "Tally to CRM sync" (read-only) unless the owner picks "2-way Tally sync"
  direction: "pull",
};

/** Merges a stored value over the defaults (tolerant of older or partial values). Invalid stored values fall back to defaults. */
export function normalizeConfig(raw: unknown): TallyConfig {
  const v = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof TallyConfig, unknown>>;
  const obj = (x: unknown) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
  const merged = {
    ...DEFAULT_TALLY_CONFIG, ...v,
    ledgers: { ...DEFAULT_TALLY_CONFIG.ledgers, ...obj(v.ledgers) },
    voucherTypes: { ...DEFAULT_TALLY_CONFIG.voucherTypes, ...obj(v.voucherTypes) },
    push: { ...DEFAULT_TALLY_CONFIG.push, ...obj(v.push) },
    // older settings had only "pullReceipts"
    pull: { ...DEFAULT_TALLY_CONFIG.pull, ...(v.pull ? {} : typeof (v as { pullReceipts?: unknown }).pullReceipts === "boolean" ? { receipts: (v as { pullReceipts: boolean }).pullReceipts } : {}), ...obj(v.pull) },
    auth: { ...DEFAULT_TALLY_CONFIG.auth, ...obj(v.auth) },
  };
  const r = tallyConfigSchema.safeParse(merged);
  return r.success ? r.data : { ...DEFAULT_TALLY_CONFIG, enabled: false };
}

export async function loadTallyConfig(db: Pick<DB, "select">): Promise<TallyConfig> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, TALLY_CONFIG_KEY));
  return normalizeConfig(row?.value);
}

export async function saveTallyConfig(db: DB, cfg: TallyConfig): Promise<void> {
  const value = tallyConfigSchema.parse(cfg);
  await db.insert(settings).values({ key: TALLY_CONFIG_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
}

// ---------------------------------------------------------------- secrets

function rootSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (isLiveDeployment()) throw new Error("AUTH_SECRET must be set");
  return "dev-only-insecure-secret-change-me-0123456789";
}
const key = (purpose: string) => createHash("sha256").update(`${purpose}:${rootSecret()}`).digest();

/** Seals a secret for storage. Empty stays empty. */
export function sealSecret(plain: string): string {
  if (!plain) return "";
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key("tally-config"), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `enc:v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
}

/** Opens a sealed secret. Returns "" when it cannot be opened (for example after AUTH_SECRET changed). */
export function openSecret(sealed: string): string {
  if (!sealed) return "";
  if (!sealed.startsWith("enc:v1:")) return sealed;
  try {
    const [, , iv, tagB64, data] = sealed.split(":");
    const d = createDecipheriv("aes-256-gcm", key("tally-config"), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
  } catch {
    return "";
  }
}

/** What the page shows for a stored secret: "Not set", or dots plus the last 2 characters. */
export function maskSecret(sealed: string): string {
  const p = openSecret(sealed);
  if (!sealed) return "Not set";
  if (!p) return "Saved, but cannot be read. Enter it again";
  return `${"•".repeat(6)}${p.length > 6 ? p.slice(-2) : ""}`;
}

/** Shared token for the demo simulator route, derived from AUTH_SECRET (never stored, never sent to the browser). */
export function simulatorToken(): string {
  return createHmac("sha256", key("tally-sim")).update("lbe-tally-simulator").digest("hex");
}
export function checkSimulatorToken(got: string | null | undefined): boolean {
  const a = Buffer.from(String(got ?? ""));
  const b = Buffer.from(simulatorToken());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Request headers for the live Tally server (or the reverse proxy in front of it). */
export function authHeaders(cfg: TallyConfig): Record<string, string> {
  const h: Record<string, string> = {};
  if (cfg.auth.type === "basic") {
    h.Authorization = `Basic ${Buffer.from(`${cfg.auth.username}:${openSecret(cfg.auth.password)}`).toString("base64")}`;
  } else if (cfg.auth.type === "header" && cfg.auth.headerName) {
    h[cfg.auth.headerName] = openSecret(cfg.auth.headerValue);
  }
  return h;
}
