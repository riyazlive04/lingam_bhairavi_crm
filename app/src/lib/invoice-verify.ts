/**
 * Public check for a printed tax invoice or bill (the QR on the bill when no UPI ID is set). No schema change: the
 * token is the invoice id plus an HMAC of it under AUTH_SECRET, so it cannot be guessed or walked. The page
 * /verify/invoice/<token> shows only number, date, masked customer, total and status. Maintainer: Sirah Digital.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, salesInvoices } from "@/db/schema";
import { parseCompany, type CompanyKey } from "./companies";
import { isLiveDeployment } from "./deploy-env";
import { maskName, publicBaseUrl } from "./verify-token";

function key(): string | null {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return s;
  return isLiveDeployment() ? null : "dev-only-insecure-secret-change-me-0123456789";
}

const sig = (k: string, id: number) => createHmac("sha256", k).update(`invoice-verify:${id}`).digest("base64url").slice(0, 22);

/** "1a.<22 chars>", or "" when no secret is configured on a live deployment (then no QR is printed). */
export function invoiceVerifyToken(id: number): string {
  const k = key();
  return k && Number.isInteger(id) && id > 0 ? `${id.toString(36)}.${sig(k, id)}` : "";
}

/** The invoice id inside a genuine token, else null (same answer for every bad token). */
export function invoiceIdFromToken(token: unknown): number | null {
  if (typeof token !== "string" || !/^[0-9a-z]{1,10}\.[A-Za-z0-9_-]{22}$/.test(token)) return null;
  const k = key();
  if (!k) return null;
  const [a, b] = token.split(".");
  const id = parseInt(a, 36);
  if (!Number.isInteger(id) || id <= 0) return null;
  const want = Buffer.from(sig(k, id)), got = Buffer.from(b);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

/** Full link for the QR: APP_URL (else the request's origin) + /verify/invoice/<token>; "" when it cannot be built. */
export function invoiceVerifyUrl(h: { get(name: string): string | null } | null | undefined, id: number): string {
  const token = invoiceVerifyToken(id), base = publicBaseUrl(h);
  return token && base ? `${base}/verify/invoice/${token}` : "";
}

/** The QR link for a printed invoice, from inside a page render (no request, no link). */
export async function invoiceVerifyLink(id: number): Promise<string> {
  let h: Awaited<ReturnType<typeof headers>> | null = null;
  try { h = await headers(); } catch { h = null; }
  return invoiceVerifyUrl(h, id);
}

export type InvoiceVerifyView = { companyKey: CompanyKey; number: string; date: string; customer: string; total: number; status: "cancelled" | "paid" | "issued"; billOfSupply: boolean };

export async function getInvoiceVerifyView(db: DB, token: string): Promise<InvoiceVerifyView | null> {
  const id = invoiceIdFromToken(token);
  if (!id) return null;
  const [r] = await db.select({
    number: salesInvoices.number, date: salesInvoices.invoiceDate, total: salesInvoices.total, paid: salesInvoices.paidAmount, status: salesInvoices.status,
    docType: salesInvoices.docType, company: salesInvoices.company, customer: customers.name,
  }).from(salesInvoices).leftJoin(customers, eq(customers.id, salesInvoices.customerId)).where(eq(salesInvoices.id, id));
  if (!r || r.status === "draft") return null;
  const total = Number(r.total) || 0;
  return {
    companyKey: parseCompany(r.company), number: r.number, date: r.date, customer: maskName(r.customer), total,
    status: r.status === "cancelled" ? "cancelled" : Number(r.paid) >= total - 0.5 ? "paid" : "issued",
    billOfSupply: r.docType === "bill_of_supply",
  };
}
