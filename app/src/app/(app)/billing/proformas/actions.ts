"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { customers, items, proformaInvoiceLines, proformaInvoices, salesInvoices, salesOrderLines, salesOrders } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseCompany } from "@/lib/companies";
import { round2 } from "@/lib/format";
import { nextNumber } from "@/lib/sequence";
import { getPrintCompany } from "@/lib/print-company";
import { BILL_MODES, advanceAmount, advanceDescription, isIntraState, priceProforma } from "@/lib/proforma";
import { SalespersonError, formSalesperson, salespersonFromOrder } from "@/lib/salesperson-server";
import { hsnProblem, normalizeHsn } from "@/lib/hsn";
import { saveHsnToItems } from "@/lib/hsn-server";

class UserError extends Error {}
function errMsg(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? "Invalid input";
  if (e instanceof UserError || e instanceof SalespersonError) return e.message;
  console.error(e);
  return "Something went wrong. Please try again.";
}
const withMsg = (path: string, key: "ok" | "err", msg: string) => `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");
const optDate = z.preprocess((v) => (v === "" || v == null ? undefined : v), isoDate.optional());
const optText = (max: number) => z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().max(max).optional());

const header = z.object({
  orderId: z.coerce.number().int().positive("Choose the order"),
  proformaDate: isoDate,
  validUntil: optDate,
  billMode: z.enum(BILL_MODES, { message: "Choose what to bill for" }),
  billPct: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().gt(0, "The percentage must be more than 0").max(100, "The percentage cannot be more than 100").optional()),
  /** "Add GST to the advance": the advance is the percentage of the total with GST, not of the sub total */
  advanceGst: z.preprocess((v) => v === "on" || v === "1" || v === "true", z.boolean()),
  notes: optText(2000),
  terms: optText(2000),
});
const num = (v: FormDataEntryValue | null) => (v == null || String(v).trim() === "" ? NaN : Number(v));

/** Raise a proforma invoice from an order. Lines come from the order lines ticked on the form. */
export async function createProforma(form: FormData) {
  const user = await requireWrite("billing", "proformas");
  const rawOrder = Number(form.get("orderId")) || 0;
  let target: string;
  try {
    const h = header.parse(Object.fromEntries(form));
    if (h.billMode === "percent" && !h.billPct) throw new UserError("Enter the percentage to bill, for example 30");
    if (h.validUntil && h.validUntil < h.proformaDate) throw new UserError("Valid until cannot be before the proforma date");
    const db = await getDb();
    const salespersonId = await formSalesperson(db, form, { fallback: () => salespersonFromOrder(db, h.orderId) }); // v9: from the order
    const res = await db.transaction(async (tx) => {
      const [o] = await tx.select().from(salesOrders).where(eq(salesOrders.id, h.orderId));
      if (!o) throw new UserError("Order not found");
      if (o.status === "cancelled") throw new UserError("That order is cancelled");
      const [c] = await tx.select().from(customers).where(eq(customers.id, o.customerId));
      if (!c) throw new UserError("Customer not found");
      const ols = await tx.select({ l: salesOrderLines, hsn: items.hsn, itemUom: items.uom }).from(salesOrderLines)
        .leftJoin(items, eq(items.id, salesOrderLines.itemId))
        .where(eq(salesOrderLines.orderId, o.id)).orderBy(asc(salesOrderLines.sortOrder), asc(salesOrderLines.id));
      const picked: { orderLineId: number; itemId: number | null; description: string; hsn: string | null; unit: string; qty: number; rate: number; gstRate: number; hsnToItem: boolean }[] = [];
      for (const { l, hsn } of ols) {
        if (l.deliveryStatus === "cancelled" || form.get(`take_${l.id}`) !== "on") continue;
        const q = num(form.get(`qty_${l.id}`)), r = num(form.get(`rate_${l.id}`)), g = num(form.get(`gst_${l.id}`));
        const name = `"${l.description.slice(0, 60)}"`;
        if (!Number.isFinite(q) || q <= 0) throw new UserError(`${name}: enter a quantity more than 0, or untick the line`);
        if (q > Number(l.qty) + 1e-6) throw new UserError(`${name}: the order has only ${l.qty} ${l.uom}`);
        if (!Number.isFinite(r) || r < 0) throw new UserError(`${name}: the rate cannot be empty or negative`);
        if (!Number.isFinite(g) || g < 0 || g > 28) throw new UserError(`${name}: the GST rate looks wrong`);
        // v9: the HSN typed on the form (blank: the item's)
        const typed = form.get(`hsn_${l.id}`);
        const lineHsnValue = typeof typed === "string" ? normalizeHsn(typed) : "";
        const bad = hsnProblem(lineHsnValue);
        if (bad) throw new UserError(`${name}: ${bad}`);
        picked.push({
          orderLineId: l.id, itemId: l.itemId, description: l.description, hsn: lineHsnValue || normalizeHsn(hsn) || null, unit: l.uom, qty: q, rate: round2(r), gstRate: g,
          hsnToItem: form.get(`hsnItem_${l.id}`) === "1",
        });
      }
      if (!picked.length) throw new UserError("Tick at least one order line");
      const priced = priceProforma(picked);
      if (priced.total <= 0) throw new UserError("The proforma total is zero. Check the rates");
      // the print always carries the full lines and totals; a percentage sets the advance asked for and the Description
      const percent = h.billMode === "percent";
      const advance = percent ? advanceAmount(priced, h.billPct!, h.advanceGst) : null;
      const notes = h.notes ?? (percent ? advanceDescription(h.billPct!, advance!, h.advanceGst) : null);
      const company = parseCompany(o.company);
      const pc = await getPrintCompany(tx as unknown as DB, company);
      const number = await nextNumber(tx as unknown as DB, "proforma", h.proformaDate, company);
      const [p] = await tx.insert(proformaInvoices).values({
        company, number, orderId: o.id, customerId: o.customerId, proformaDate: h.proformaDate, validUntil: h.validUntil ?? null,
        billMode: h.billMode, billPct: percent ? h.billPct! : null, intraState: isIntraState(pc, c.gstin, c.state),
        orderValue: priced.subtotal, subtotal: priced.subtotal, taxAmount: priced.taxAmount, total: priced.total, advanceAmount: advance,
        notes, terms: h.terms ?? null, status: "issued", createdBy: user.id, salespersonId,
      }).returning({ id: proformaInvoices.id });
      await tx.insert(proformaInvoiceLines).values(priced.lines.map((l, i) => ({
        proformaId: p.id, sortOrder: i + 1, orderLineId: l.orderLineId, itemId: l.itemId, description: l.description, hsn: l.hsn,
        qty: l.qty, unit: l.unit, rate: l.rate, gstRate: l.gstRate, amount: l.amount,
      })));
      return { id: p.id, number, total: priced.total, advance, orderNumber: o.number, picked };
    });
    // v9: the "Also save to the item master" ticks (never fails the proforma that was just raised)
    const hsnSaved = await saveHsnToItems(db, user, res.picked, { type: "proforma_invoice", id: res.id, number: res.number }).catch((e) => { console.error("[hsn] item master update failed", e); return 0; });
    if (hsnSaved) revalidatePath("/items");
    await audit(db, user.id, "create", "proforma_invoice", res.id, { number: res.number, orderId: h.orderId, salespersonId, billMode: h.billMode, billPct: h.billPct, advanceGst: h.advanceGst, total: res.total, advanceAmount: res.advance });
    revalidatePath("/billing/proformas");
    revalidatePath(`/orders/${h.orderId}`);
    target = withMsg(`/billing/proformas/${res.id}`, "ok", `Proforma invoice ${res.number} raised for order ${res.orderNumber}${hsnSaved ? `. HSN saved to ${hsnSaved} item${hsnSaved === 1 ? "" : "s"} in the item master` : ""}`);
  } catch (e) {
    target = withMsg(rawOrder ? `/billing/proformas/new?orderId=${rawOrder}` : "/billing/proformas", "err", errMsg(e));
  }
  redirect(target);
}

const cancelSchema = z.object({
  id: z.coerce.number().int().positive(),
  reason: z.string().trim().min(3, "Give a reason for cancelling").max(500),
});

/** Cancel a proforma (it is not a tax document, so no owner approval; the reason is kept and audited). */
export async function cancelProforma(form: FormData) {
  const user = await requireWrite("billing", "proformas");
  const id = Number(form.get("id")) || 0;
  let target: string;
  try {
    const d = cancelSchema.parse(Object.fromEntries(form));
    const db = await getDb();
    const [p] = await db.select().from(proformaInvoices).where(eq(proformaInvoices.id, d.id));
    if (!p) throw new UserError("Proforma invoice not found");
    if (p.status !== "issued") throw new UserError(`Proforma ${p.number} is already ${p.status}`);
    await db.update(proformaInvoices).set({ status: "cancelled", cancelReason: d.reason, cancelledBy: user.id, cancelledAt: new Date() })
      .where(and(eq(proformaInvoices.id, d.id), eq(proformaInvoices.status, "issued")));
    await audit(db, user.id, "cancel", "proforma_invoice", d.id, { number: p.number, reason: d.reason, total: p.total }, { status: ["issued", "cancelled"] });
    revalidatePath("/billing/proformas");
    revalidatePath(`/orders/${p.orderId}`);
    target = withMsg(`/billing/proformas/${d.id}`, "ok", `Proforma ${p.number} cancelled`);
  } catch (e) {
    target = withMsg(id ? `/billing/proformas/${id}` : "/billing/proformas", "err", errMsg(e));
  }
  redirect(target);
}

/** Link the tax invoice raised later for the same order; the proforma then shows as converted. */
export async function markProformaConverted(form: FormData) {
  const user = await requireWrite("billing", "proformas");
  const id = Number(form.get("id")) || 0;
  let target: string;
  try {
    const invoiceId = z.coerce.number({ message: "Choose the invoice" }).int().positive("Choose the invoice").parse(form.get("invoiceId"));
    const db = await getDb();
    const [p] = await db.select().from(proformaInvoices).where(eq(proformaInvoices.id, id));
    if (!p) throw new UserError("Proforma invoice not found");
    if (p.status !== "issued") throw new UserError(`Proforma ${p.number} is already ${p.status}`);
    const [inv] = await db.select({ id: salesInvoices.id, number: salesInvoices.number }).from(salesInvoices)
      .where(and(eq(salesInvoices.id, invoiceId), eq(salesInvoices.orderId, p.orderId), ne(salesInvoices.status, "cancelled")));
    if (!inv) throw new UserError("Choose an invoice of the same order");
    await db.update(proformaInvoices).set({ status: "converted", salesInvoiceId: inv.id }).where(and(eq(proformaInvoices.id, id), inArray(proformaInvoices.status, ["issued"])));
    await audit(db, user.id, "convert", "proforma_invoice", id, { number: p.number, salesInvoiceId: inv.id, invoiceNumber: inv.number }, { status: ["issued", "converted"] });
    revalidatePath("/billing/proformas");
    revalidatePath(`/orders/${p.orderId}`);
    target = withMsg(`/billing/proformas/${id}`, "ok", `Proforma ${p.number} marked as converted to invoice ${inv.number}`);
  } catch (e) {
    target = withMsg(id ? `/billing/proformas/${id}` : "/billing/proformas", "err", errMsg(e));
  }
  redirect(target);
}
