"use server";
/**
 * Called from forms without leaving them (no redirect): the "+ New customer" and "+ New supplier" panels on invoices,
 * cash bills, orders, purchase orders and supplier bills, and the GSTIN lookup on party forms.
 * Each returns a plain result and never throws, so a failure never loses what the user typed. Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { getSession, requireWrite } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { publicError } from "@/lib/errors";
import { PartyError, SimilarPartyError, createCustomerRecord, createVendorRecord, type NewParty, type SimilarParty } from "@/lib/parties";
import { lookupGstin, type LookupResult } from "@/lib/gst-lookup";

export type InlinePartyInput = {
  name: string; gstin?: string; contactPerson?: string; phone?: string; email?: string; address?: string; city?: string; state?: string;
  paymentTermsDays?: number | string;
  /** where it was added from, kept in the audit entry */
  via?: string;
  /** customers: "Create anyway" was clicked after the similar-name warning */
  confirmSimilar?: boolean;
};
export type InlinePartyResult =
  | { ok: true; party: NewParty }
  | { ok: false; error: string; field?: string; /** customers with a similar name: offer them, or "Create anyway" */ similar?: SimilarParty[] };

const VIA = ["invoice", "cash_bill", "order", "quotation", "purchase_order", "purchase_invoice"] as const;
const via = (v: unknown) => (VIA as readonly string[]).includes(String(v)) ? String(v) : "form";

const fieldNames: Record<string, string> = {
  name: "Name", gstin: "GSTIN", phone: "Phone", email: "Email", paymentTermsDays: "Payment terms", contactPerson: "Contact person", address: "Address", city: "City", state: "State",
};
function failure(e: unknown, fallback: string): InlinePartyResult {
  if (e instanceof z.ZodError) {
    const i = e.issues[0];
    const field = typeof i?.path[0] === "string" ? i.path[0] : undefined;
    const msg = i?.message ?? "Check the details";
    return { ok: false, error: field && fieldNames[field] && !/^(enter|invalid|a gstin|this)/i.test(msg) ? `${fieldNames[field]}: ${msg}` : msg, field };
  }
  if (e instanceof SimilarPartyError) return { ok: false, error: e.message, field: e.field, similar: e.matches };
  if (e instanceof PartyError) return { ok: false, error: e.message, field: e.field };
  return { ok: false, error: publicError(e, fallback) };
}

const plain = (i: InlinePartyInput) => ({
  name: String(i.name ?? ""), gstin: String(i.gstin ?? ""), contactPerson: String(i.contactPerson ?? ""), phone: String(i.phone ?? ""),
  email: String(i.email ?? ""), address: String(i.address ?? ""), city: String(i.city ?? ""), state: String(i.state ?? ""),
  paymentTermsDays: i.paymentTermsDays === "" || i.paymentTermsDays == null ? "30" : String(i.paymentTermsDays),
});

/** "+ New customer": same rules as the Customers screen (lib/parties). Only for people who may write customers. */
export async function createCustomerInline(input: InlinePartyInput): Promise<InlinePartyResult> {
  let user;
  try { user = await requireWrite("customers"); } catch { return { ok: false, error: "You cannot add customers. Pick one from the list, or ask someone who can add customers." }; }
  try {
    const db = await getDb();
    const c = await createCustomerRecord(db, user, { ...plain(input), type: "customer", creditLimit: "" }, { via: via(input.via), confirmSimilar: input.confirmSimilar === true });
    revalidatePath("/customers");
    return { ok: true, party: c };
  } catch (e) {
    return failure(e, "Could not add the customer. Please try again.");
  }
}

/** "+ New supplier": same rules as the Vendors screen (lib/parties). Only for people who may write vendors. */
export async function createVendorInline(input: InlinePartyInput): Promise<InlinePartyResult> {
  let user;
  try { user = await requireWrite("vendors"); } catch { return { ok: false, error: "You cannot add suppliers. Pick one from the list, or ask someone who can add vendors." }; }
  try {
    const db = await getDb();
    const { state: _state, ...rest } = plain(input); // a vendor's state comes from its GSTIN
    void _state;
    const v = await createVendorRecord(db, user, rest, [], { via: via(input.via) });
    revalidatePath("/vendors");
    return { ok: true, party: v };
  } catch (e) {
    return failure(e, "Could not add the supplier. Please try again.");
  }
}

/**
 * Public details of a GSTIN through the GST lookup service (Settings, System): cache first, rate limited per user.
 * For people who may add or edit customers or vendors. The key never reaches the browser.
 */
export async function lookupGstinDetails(gstin: string): Promise<LookupResult> {
  const user = await getSession().catch(() => null);
  if (!user || user.mustChangePassword) return { ok: false, code: "failed", message: "Sign in again to look up the GSTIN" };
  if (!canWrite(user, "customers") && !canWrite(user, "vendors")) return { ok: false, code: "failed", message: "You cannot look up GSTIN details" };
  return lookupGstin(await getDb(), user.id, String(gstin ?? "").slice(0, 30));
}
