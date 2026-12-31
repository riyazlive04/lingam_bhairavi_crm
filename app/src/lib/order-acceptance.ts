/**
 * v10 (client meeting 31 Dec 2026): after the customer approves the quotation, Sales makes the sales order, checks the
 * customer's PO against it and sends the order acceptance to the customer; only then do the order's lines go to What to
 * buy. A PO value that differs from the order needs the owner's approval before the order acceptance can go.
 * Orders made before this (acceptanceRequired = false) keep counting in What to buy as before. Maintainer: Sirah Digital.
 */
import { eq, isNotNull, or, type SQL } from "drizzle-orm";
import { salesOrders } from "@/db/schema";
import type { Role } from "@/lib/constants";
import { canCreateOrders } from "@/lib/rbac";

/** Who checks the customer's PO and uploads its copy: the Owner, Sales or Accounts (meeting 31 Dec 2026). Sending the
 * order acceptance stays with Sales and the Owner (canCreateOrders). */
export const canCheckCustomerPo = (role: Role) => canCreateOrders(role) || role === "accounts";

/** Rupees of difference allowed between the PO value and the order value (rounding on the customer's PO). */
export const PO_TOLERANCE = 1;

/** What Sales ticks when checking the customer's PO against the sales order. */
export const PO_CHECKS = [
  { key: "chkItems", label: "Items match the PO" },
  { key: "chkQty", label: "Quantities match" },
  { key: "chkRates", label: "Rates match" },
  { key: "chkGst", label: "GST and HSN match" },
  { key: "chkTerms", label: "Delivery and payment terms match" },
] as const;

export const ACCEPTANCE_VIA = { email: "Email", whatsapp: "WhatsApp", hand: "By hand / courier" } as const;
export type AcceptanceVia = keyof typeof ACCEPTANCE_VIA;
export const isAcceptanceVia = (v: unknown): v is AcceptanceVia => typeof v === "string" && v in ACCEPTANCE_VIA;

type OrderPoFields = {
  total: number | string; poValue: number | string | null; poCheckedAt: Date | string | null; poApprovedAt: Date | string | null;
  acceptanceRequired: boolean; acceptanceSentAt: Date | string | null; status: string;
};

export const poDiffers = (poValue: number, orderTotal: number) => Math.abs(Number(poValue) - Number(orderTotal)) > PO_TOLERANCE;

/** not_checked → (checked | waiting_owner) → checked */
export type PoState = "not_checked" | "waiting_owner" | "checked";
export function poState(o: OrderPoFields): PoState {
  if (!o.poCheckedAt || o.poValue == null) return "not_checked";
  if (poDiffers(Number(o.poValue), Number(o.total)) && !o.poApprovedAt) return "waiting_owner";
  return "checked";
}

/** not_required: an order from before this step. blocked: the PO is not checked (or waits for the owner). */
export type AcceptanceState = "not_required" | "blocked" | "ready" | "sent";
export function acceptanceState(o: OrderPoFields): AcceptanceState {
  if (o.acceptanceSentAt) return "sent";
  if (!o.acceptanceRequired) return "not_required";
  return poState(o) === "checked" ? "ready" : "blocked";
}

/** What to buy counts an order once its order acceptance is sent (orders from before this step always count). */
export const buyReady = (): SQL => or(eq(salesOrders.acceptanceRequired, false), isNotNull(salesOrders.acceptanceSentAt))!;

export const POSTATE_LABEL: Record<PoState, string> = {
  not_checked: "PO not checked yet",
  waiting_owner: "PO value differs: waiting for the owner",
  checked: "PO checked",
};
