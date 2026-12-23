"use server";
/**
 * v8 cash bill: a quick bill of supply for small walk-in jobs, printed in LBE's own cash bill format
 * (see lib/cash-bill.ts for how it is counted in the books and in Tally). Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { customers, items, payments, priceHistory, salesInvoiceLines, salesInvoices } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getActiveCompany } from "@/lib/active-company";
import { PAYMENT_MODES } from "@/lib/constants";
import { todayIST } from "@/lib/format";
import { nextNumber } from "@/lib/sequence";
import { invoiceStatusFor } from "@/lib/billing";
import { CASH_BILL_FORMAT, CASH_BILL_MAX_LINES, WALK_IN_CUSTOMER, priceCashBill } from "@/lib/cash-bill";
import { findTallySalesDuplicates, tallyDuplicateConfirmed, tallyDuplicateMessage, type TallyCheckResult } from "@/lib/tally-duplicates";
import { normalizeUom } from "@/lib/units";
import type { Tx } from "@/lib/orders";
import { applyInvoiceRefills, auditInvoiceRefills, refillSafely } from "@/lib/refill-invoice";
import { SalespersonError, formSalesperson } from "@/lib/salesperson-server";
import { hsnToItemField, lineHsnField, saveHsnToItems } from "@/lib/hsn-server";
import { PAYMENT_TERMS_MAX, cleanTerms } from "@/lib/payment-terms";

class UserError extends Error {}
function errMsg(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? "Invalid input";
  if (e instanceof UserError || e instanceof SalespersonError) return e.message;
  console.error(e);
  return "Something went wrong. Please try again.";
}
const withMsg = (path: string, key: "ok" | "err", msg: string) => `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`;
const optText = (max: number) => z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().max(max).optional());

const Line = z.object({
  itemId: z.number().int().positive().nullable(),
  description: z.string().trim().min(1, "Every line needs a product or service").max(500, "A line description is too long"),
  qty: z.number().positive("Quantity must be greater than 0").max(1e7),
  unit: z.string().trim().max(20).default("Nos"),
  rate: z.number().min(0, "Cost cannot be negative").max(1e9),
  /** extinguisher lines: optional next refill date (blank = bill date + 12 months) */
  nextRefillDate: z.preprocess((v) => (v === "" || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid next refill date").nullable()).optional(),
  /** v9: HSN/SAC on the line, and the "Also save to the item master" tick */
  hsn: lineHsnField,
  hsnToItem: hsnToItemField,
});
const Header = z.object({
  customerMode: z.enum(["existing", "walk_in"]).default("walk_in"),
  customerId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().positive().optional()),
  walkInName: optText(160),
  walkInPhone: optText(30),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the bill date"),
  paidNow: z.preprocess((v) => v === "on" || v === "1", z.boolean()),
  mode: z.preprocess((v) => (v === "" || v == null ? "cash" : v), z.enum(PAYMENT_MODES)),
  reference: optText(80),
  /** v9: "Mode/Terms of payment" */
  paymentTerms: optText(PAYMENT_TERMS_MAX),
});

function parseLines(form: FormData) {
  let raw: unknown;
  try { raw = JSON.parse(String(form.get("lines") ?? "[]")); } catch { throw new UserError("The lines could not be read. Please try again."); }
  return z.array(Line).min(1, "Add at least one line with a quantity").max(CASH_BILL_MAX_LINES, `At most ${CASH_BILL_MAX_LINES} lines on a cash bill`).parse(raw)
    .map((l) => ({ ...l, unit: normalizeUom(l.unit) }));
}

/** The shared customer a walk-in cash bill is billed to; created the first time. */
async function walkInCustomerId(db: DB | Tx): Promise<number> {
  const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.name, WALK_IN_CUSTOMER)).limit(1);
  if (c) return c.id;
  const [n] = await db.insert(customers).values({
    name: WALK_IN_CUSTOMER, paymentTermsDays: 0, autoReminders: false,
    notes: "Used for cash bills to walk-in buyers who are not in the customer master. Each bill keeps the buyer's own name and phone.",
  }).returning({ id: customers.id });
  return n.id;
}

/** Popup check (TallyDuplicateGuard): Tally-pulled bills like this one. The server checks again on save. */
export async function checkCashBillTallyDuplicates(fd: FormData): Promise<TallyCheckResult> {
  try {
    await requireWrite("billing", "invoices");
    const db = await getDb();
    const walkIn = fd.get("customerMode") !== "existing";
    let customerId = Number(fd.get("customerId"));
    if (walkIn) {
      const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.name, WALK_IN_CUSTOMER)).limit(1);
      if (!c) return { matches: [] };
      customerId = c.id;
    }
    const raw: unknown = JSON.parse(String(fd.get("lines") ?? "[]"));
    if (!Array.isArray(raw)) return { matches: [] };
    const total = priceCashBill(raw.map((l: { qty?: unknown; rate?: unknown }) => ({ itemId: null, description: "", unit: "", qty: Number(l?.qty) || 0, rate: Number(l?.rate) || 0 }))).total;
    return { matches: await findTallySalesDuplicates(db, { customerId, invoiceDate: String(fd.get("invoiceDate") ?? ""), total }) };
  } catch {
    return { matches: [] };
  }
}

export async function createCashBill(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  let target: string;
  try {
    const h = Header.parse(Object.fromEntries(form));
    const lines = parseLines(form);
    if (h.invoiceDate > todayIST(1)) throw new UserError("The bill date cannot be in the future");
    const early = lines.find((l) => l.nextRefillDate && l.nextRefillDate <= h.invoiceDate);
    if (early) throw new UserError(`"${early.description.slice(0, 60)}": the next refill date must be after the bill date`);
    if (h.customerMode === "walk_in" && !h.walkInName) throw new UserError("Enter the buyer's name, or pick a customer");
    if (h.customerMode === "existing" && !h.customerId) throw new UserError("Pick a customer, or choose Walk-in buyer");
    const priced = priceCashBill(lines);
    if (h.paidNow && priced.total <= 0) throw new UserError("The bill total is zero, so there is no payment to record");
    const db = await getDb();
    const company = await getActiveCompany(user);
    const salespersonId = await formSalesperson(db, form); // v9: optional

    const res = await db.transaction(async (tx) => {
      let customerId: number;
      if (h.customerMode === "existing") {
        const [c] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.id, h.customerId!));
        if (!c) throw new UserError("Customer not found");
        customerId = c.id;
      } else customerId = await walkInCustomerId(tx);

      // same customer, about the same total and date as a bill brought in from Tally: only with the popup's "Save anyway"
      const dups = await findTallySalesDuplicates(tx, { customerId, invoiceDate: h.invoiceDate, total: priced.total });
      if (dups.length && !tallyDuplicateConfirmed(form)) throw new UserError(tallyDuplicateMessage("sales", dups));

      const number = await nextNumber(tx as unknown as DB, "cash_bill", h.invoiceDate, company);
      const paid = h.paidNow ? priced.total : 0;
      const [inv] = await tx.insert(salesInvoices).values({
        company, number, customerId, invoiceDate: h.invoiceDate, dueDate: h.invoiceDate,
        subtotal: priced.total, taxAmount: 0, total: priced.total, paidAmount: paid, status: invoiceStatusFor(priced.total, paid, "issued"),
        docType: "bill_of_supply", billFormat: CASH_BILL_FORMAT, createdBy: user.id, salespersonId,
        walkInName: h.customerMode === "walk_in" ? h.walkInName ?? null : null,
        walkInPhone: h.customerMode === "walk_in" ? h.walkInPhone ?? null : null,
        paymentTerms: cleanTerms(h.paymentTerms),
      }).returning({ id: salesInvoices.id });
      await tx.insert(salesInvoiceLines).values(priced.lines.map((l) => ({
        invoiceId: inv.id, itemId: l.itemId, description: l.description, qty: l.qty, rate: l.rate, gstRate: 0, amount: l.amount, unit: l.unit,
        nextRefillDate: l.nextRefillDate ?? null, hsn: l.hsn ?? null,
      })));
      // rule 6: sale price history and each item's last sale rate
      for (const l of priced.lines) {
        if (!l.itemId) continue;
        await tx.insert(priceHistory).values({ itemId: l.itemId, kind: "sale", rate: l.rate, date: h.invoiceDate, customerId, refType: "sales_invoice", refId: inv.id, qty: l.qty });
        await tx.update(items).set({ lastSaleRate: l.rate, lastSaleDate: h.invoiceDate })
          .where(and(eq(items.id, l.itemId), sql`(${items.lastSaleDate} is null or ${items.lastSaleDate} <= ${h.invoiceDate})`));
      }
      let paymentId: number | null = null;
      if (h.paidNow) {
        const [p] = await tx.insert(payments).values({
          company, direction: "in", customerId, salesInvoiceId: inv.id, amount: priced.total, date: h.invoiceDate, mode: h.mode,
          reference: h.reference, notes: `Paid with cash bill ${number}`, createdBy: user.id,
        }).returning({ id: payments.id });
        paymentId = p.id;
      }
      // refills and new extinguishers on the bill go into the refill tracker (never fails the bill)
      const refill = await refillSafely(tx, (sp) => applyInvoiceRefills(sp, inv.id, user.id));
      return { id: inv.id, number, paymentId, refill, tallyDuplicateConfirmed: dups.length ? dups.map((d) => d.id) : undefined };
    });
    await audit(db, user.id, "create", "sales_invoice", res.id, {
      number: res.number, docType: "bill_of_supply", billFormat: CASH_BILL_FORMAT, total: priced.total, lines: lines.length,
      walkIn: h.customerMode === "walk_in", tallyDuplicateConfirmed: res.tallyDuplicateConfirmed, salespersonId,
    });
    await auditInvoiceRefills(db, user.id, res.id, res.refill);
    // v9: the "Also save to the item master" ticks (never fails the bill)
    const hsnSaved = await saveHsnToItems(db, user, lines, { type: "sales_invoice", id: res.id, number: res.number }).catch((e) => { console.error("[hsn] item master update failed", e); return 0; });
    if (hsnSaved) revalidatePath("/items");
    if (res.paymentId) await audit(db, user.id, "create", "payment", res.paymentId, { direction: "in", invoiceId: res.id, amount: priced.total, mode: h.mode, status: "paid", cashBill: true });
    revalidatePath("/billing", "layout");
    if (res.refill?.changes.length) revalidatePath("/refills");
    target = withMsg(`/billing/invoices/${res.id}`, "ok", `Cash bill ${res.number} issued${res.paymentId ? " and marked paid" : ""}`);
  } catch (e) {
    target = withMsg("/billing/invoices/cash-bill", "err", errMsg(e));
  }
  redirect(target);
}
