/**
 * Customer verification link + QR (v5, Quotation Reference Pack p.7: "secure customer-specific verification links
 * or QR codes showing approved quote and central callback details; never expose costs"). Maintainer: Sirah Digital.
 *
 * Each issued quotation gets an unguessable token (144 random bits, base64url) in `quotations.verify_token`.
 * The public page /verify/<token> shows only the facts in `VerifyView`: no cost, margin, lines or salesperson.
 */
import { parseCompany, type CompanyKey } from "./companies";
import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, isNull, like, or } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, quotations } from "@/db/schema";
import { getCompanySettings } from "./quotations";

/** 18 random bytes = 144 bits, 24 base64url characters. */
const TOKEN_BYTES = 18;
const TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/;

export function generateVerifyToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** Cheap shape check before any database lookup (anything else is "not found"). */
export const isWellFormedToken = (t: unknown): t is string => typeof t === "string" && TOKEN_RE.test(t);

/**
 * The quotation's verification token, created on first use and stable afterwards.
 * Safe under concurrency: only a null token is ever set, so two callers end up with the same token.
 * Returns null when the quotation does not exist.
 */
export async function ensureVerifyToken(db: DB, quotationId: number): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const [q] = await db.select({ token: quotations.verifyToken }).from(quotations).where(eq(quotations.id, quotationId));
    if (!q) return null;
    if (q.token) return q.token;
    try {
      const [r] = await db.update(quotations).set({ verifyToken: generateVerifyToken() })
        .where(and(eq(quotations.id, quotationId), isNull(quotations.verifyToken)))
        .returning({ token: quotations.verifyToken });
      if (r?.token) return r.token;
    } catch {
      // a unique-index clash (practically impossible at 144 bits): try again with a new token
    }
  }
  throw new Error("Could not create a verification token");
}

/** Public base URL: APP_URL (same variable the alert emails use), else the request's own origin. */
export function publicBaseUrl(h: { get(name: string): string | null } | null | undefined, env: string | undefined = process.env.APP_URL): string {
  if (env && /^https?:\/\//i.test(env.trim())) return env.trim().replace(/\/+$/, "");
  const host = h?.get("x-forwarded-host")?.split(",")[0]?.trim() || h?.get("host")?.trim();
  if (!host) return "";
  const proto = h?.get("x-forwarded-proto")?.split(",")[0]?.trim() || (/^(localhost|127\.|\[::1\])/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

export const verifyPath = (token: string) => `/verify/${encodeURIComponent(token)}`;
export const verifyUrl = (base: string, token: string) => `${base.replace(/\/+$/, "")}${verifyPath(token)}`;

/** A QR goes on the customer copy once the quote has left draft (or was marked issued). */
export const shouldShowVerifyQr = (q: { status: string; issuedAt?: Date | string | null }) => q.status !== "draft" || q.issuedAt != null;

// ---------------------------------------------------------------- public view
export type VerifyStatus = "valid" | "accepted" | "superseded" | "cancelled" | "expired" | "not_issued";

export const VERIFY_STATUS_LABEL: Record<VerifyStatus, string> = {
  valid: "Valid",
  accepted: "Accepted (order placed)",
  superseded: "Superseded by a newer revision",
  cancelled: "Cancelled / closed",
  expired: "Expired",
  not_issued: "Not issued",
};

/** Exactly what the public page may show. Nothing else leaves the server. */
export type VerifyView = {
  /** v7: which company issued the quotation (its logo on the check page) */
  companyKey: CompanyKey;
  brand: string;
  companyName: string;
  number: string;
  revision: number;
  /** YYYY-MM-DD */
  issueDate: string;
  validUntil: string | null;
  /** first letters of each word of the customer name, e.g. "Ac** In********" */
  customer: string;
  grandTotal: number;
  status: VerifyStatus;
  /** number of the newer revision when superseded and that revision has been issued */
  supersededBy: string | null;
  /** official central contact (company settings), never the salesperson */
  contact: { centralContact: string; phone: string; email: string; website: string };
};

/** Keep the first two characters of each word, mask the rest. */
export function maskName(name: string | null | undefined): string {
  if (!name) return "-";
  return name.trim().split(/\s+/).map((w) => {
    const chars = [...w];
    if (chars.length <= 2) return w;
    return chars.slice(0, 2).join("") + chars.slice(2).map((c) => (/[\p{L}\p{N}]/u.test(c) ? "*" : c)).join("");
  }).join(" ");
}

const isoDate = (d: Date | string | null | undefined): string | null => {
  if (!d) return null;
  const x = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(x.getTime())) return null;
  return new Date(x.getTime() + 330 * 60_000).toISOString().slice(0, 10); // IST
};

/** Pure: the status shown to the customer. Order: not issued, superseded, accepted, closed, expired, valid. */
export function verifyStatus(q: { status: string; issuedAt?: Date | string | null; validUntil: string | null }, newerRevisionExists: boolean, today: string): VerifyStatus {
  if (q.status === "draft" && !q.issuedAt) return "not_issued";
  if (newerRevisionExists) return "superseded";
  if (q.status === "won") return "accepted";
  if (q.status === "lost") return "cancelled";
  if (q.status === "expired") return "expired";
  if (q.validUntil && q.validUntil < today) return "expired";
  return "valid";
}

/** Loads the public view for a token, or null for anything unknown (no hint why). */
export async function getVerifyView(db: DB, token: string, today: string): Promise<VerifyView | null> {
  if (!isWellFormedToken(token)) return null;
  const [row] = await db.select({
    id: quotations.id, number: quotations.number, revision: quotations.revision, status: quotations.status,
    quoteDate: quotations.quoteDate, validUntil: quotations.validUntil, issuedAt: quotations.issuedAt, sentAt: quotations.sentAt,
    grandTotal: quotations.grandTotal, brand: quotations.brand, customerName: customers.name, company: quotations.company,
  }).from(quotations).leftJoin(customers, eq(customers.id, quotations.customerId)).where(eq(quotations.verifyToken, token));
  if (!row) return null;

  const base = row.number.replace(/-R\d+$/, "");
  const family = await db.select({ number: quotations.number, revision: quotations.revision, status: quotations.status })
    .from(quotations).where(or(eq(quotations.number, base), like(quotations.number, `${base}-R%`)));
  const newer = family.filter((f) => f.revision > row.revision && f.number.replace(/-R\d+$/, "") === base);
  const newestIssued = newer.filter((f) => f.status !== "draft").sort((a, b) => b.revision - a.revision)[0];

  const company = await getCompanySettings(db, parseCompany(row.company));
  const status = verifyStatus(row, newer.length > 0, today);
  return {
    companyKey: parseCompany(row.company),
    brand: row.brand || company.brand,
    companyName: company.name,
    number: row.number,
    revision: row.revision,
    issueDate: isoDate(row.issuedAt) ?? isoDate(row.sentAt) ?? row.quoteDate,
    validUntil: row.validUntil,
    customer: maskName(row.customerName),
    grandTotal: Number(row.grandTotal) || 0,
    status,
    supersededBy: status === "superseded" ? newestIssued?.number ?? null : null,
    contact: { centralContact: company.centralContact, phone: company.phone, email: company.email, website: company.website },
  };
}
