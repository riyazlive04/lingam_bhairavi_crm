"use server";
import { inheritCompany, parseCompany } from "@/lib/companies";
import { getActiveCompany } from "@/lib/active-company";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import {
  amcContracts, customers, items, payments, priceHistory, projects, serviceCalls, purchaseInvoices, salesInvoiceLines, salesInvoices, salesOrderLines, salesOrders,
  salesReturns, tallyLinks,
} from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { canWriteArea } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { closeOwnerApproval, earlyInvoiceKey, invoiceCancelKey, invoiceEditKey, notifyRequester, openOwnerApproval, ownerApprovalOpen } from "@/lib/owner-approvals";
import { orderInvoiceReadiness, pendingEarlyInvoiceRequest } from "@/lib/invoice-readiness-server";
import { pendingCancelRequest } from "./_lib/cancel-request";
import { InvoiceEditError, applyInvoiceEdit, currentProposal, invoiceEditBlockerFor, pendingEditRequest } from "./_lib/invoice-edit-server";
import { priceInvoice, summariseInvoiceEdit, type InvoiceEditProposal } from "@/lib/invoice-edit";
import { flushOutbox, queueEmail, smtpConfigured } from "@/lib/email";
import { PAYMENT_MODES } from "@/lib/constants";
import { fmtDate, round2, todayIST } from "@/lib/format";
import { billingSchedule } from "@/lib/amc";
import { refreshNextBillingDate } from "@/lib/amc-billing";
import { nextNumber } from "@/lib/sequence";
import {
  BillingError, INVOICE_DOC_TYPES, PAID_TOLERANCE, applyAdvanceToInvoice, buildReminderEmail, buildStatementEmail, customerLedger, getCompany, invoiceStatusFor,
  openSalesInvoices, outstandingOf,
} from "@/lib/billing";
import { creditedQtyByOrderLine } from "@/lib/returns";
import { findTallySalesDuplicates, tallyDuplicateConfirmed, tallyDuplicateMessage } from "@/lib/tally-duplicates";
import type { Tx } from "@/lib/orders";
import { applyInvoiceRefills, auditInvoiceRefills, refillSafely, undoInvoiceRefills } from "@/lib/refill-invoice";
import { SalespersonError, formSalesperson, salespersonFromOrder } from "@/lib/salesperson-server";
import { diffFields } from "@/lib/audit-diff";
import { hsnToItemField, lineHsnField, saveHsnToItems, type HsnToItem } from "@/lib/hsn-server";
import { PAYMENT_TERMS_MAX, cleanTerms, dueDateFor } from "@/lib/payment-terms";
import type { SessionUser } from "@/lib/session";
import { normalizeUom } from "@/lib/units";
import { InvoiceDuplicateError, duplicateConfirmed, findInvoiceDuplicates, invoiceDuplicateMessage } from "@/lib/billing-duplicates";
import { ChangeCustomerError, applyCustomerChange } from "@/lib/billing-change-customer";

class UserError extends Error {}
function errMsg(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? "Invalid input";
  if (e instanceof UserError || e instanceof BillingError || e instanceof InvoiceEditError || e instanceof SalespersonError || e instanceof InvoiceDuplicateError || e instanceof ChangeCustomerError) return e.message;
  console.error(e);
  return "Something went wrong. Please try again.";
}
const withMsg = (path: string, key: "ok" | "err", msg: string) => `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`;
/** Only allow redirecting back to a local billing path. */
const safeBack = (v: FormDataEntryValue | null, fallback: string) => {
  const s = typeof v === "string" ? v : "";
  return /^\/billing(\/[\w\-/]*)?(\?[\w=&%-]*)?$/.test(s) ? s : fallback;
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date");
const optDate = z.preprocess((v) => (v === "" || v == null ? undefined : v), isoDate.optional());
const optText = (max: number) => z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().max(max).optional());
const optId = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().positive().optional());
const CUSTOMER_PO_MAX = 80;
const money = z.coerce.number().positive("Amount must be greater than 0").max(1e10).transform(round2);

// ---------------------------------------------------------------- create invoice (rule 6)
const invLine = z.object({
  orderLineId: z.number().int().positive().nullable(),
  itemId: z.number().int().positive().nullable(),
  description: z.string().trim().min(1, "Every line needs a description").max(2000),
  /** v9: unit chosen on the line (Nos, Mtr, Set, LS...); blank = the item's unit is printed */
  unit: z.preprocess((v) => (typeof v === "string" && v.trim() ? normalizeUom(v) : null), z.string().max(20, "A unit can be at most 20 characters").nullable()).optional(),
  qty: z.number().positive("Quantity must be greater than 0"),
  rate: z.number().min(0, "Rate cannot be negative"),
  gstRate: z.number().min(0).max(28, "GST rate looks wrong"),
  /** extinguisher lines: optional next refill date (blank = invoice date + 12 months) */
  nextRefillDate: z.preprocess((v) => (v === "" || v == null ? null : v), isoDate.nullable()).optional(),
  /** v9: HSN/SAC on the line, and the "Also save to the item master" tick */
  hsn: lineHsnField,
  hsnToItem: hsnToItemField,
});
/** v9: the "Also save to the item master" ticks; never fails the bill that was just saved. */
async function hsnToItems(db: DB, user: SessionUser, lines: HsnToItem[], via: { type: string; id: number; number?: string | null }): Promise<number> {
  try { return await saveHsnToItems(db, user, lines, via); } catch (e) { console.error("[hsn] item master update failed", e); return 0; }
}
const hsnSavedNote = (n: number) => (n ? `. HSN saved to ${n} item${n === 1 ? "" : "s"} in the item master` : "");
/** A next refill date on a line must come after the bill date. */
function checkRefillDates(lines: { nextRefillDate?: string | null; description: string }[], invoiceDate: string) {
  const bad = lines.find((l) => l.nextRefillDate && l.nextRefillDate <= invoiceDate);
  if (bad) throw new UserError(`"${bad.description.slice(0, 60)}": the next refill date must be after the invoice date`);
}
const invHeader = z.object({
  customerId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number({ message: "Select a customer" }).int().positive("Select a customer")),
  orderId: optId,
  projectId: optId,
  invoiceDate: isoDate,
  dueDate: optDate,
  notes: optText(4000),
  /** set when billing a chargeable service call (links service_calls.salesInvoiceId) */
  serviceCallId: optId,
  /** set when billing an AMC contract: the invoice is tied to one billing period (amcPeriod, 1-based) so it cannot be billed twice */
  amcId: optId,
  amcPeriod: optId,
  /** v6: tax_invoice (with GST) or bill_of_supply (without GST) */
  docType: z.preprocess((v) => (v === "" || v == null ? "tax_invoice" : v), z.enum(INVOICE_DOC_TYPES, { message: "Choose With GST or Without GST" })),
  /** v9: "Mode/Terms of payment" as printed */
  paymentTerms: optText(PAYMENT_TERMS_MAX),
  /** v9: customer's PO ("Buyer's Order No." and "Dated" on the print); typed on a manual invoice, prefilled from the order */
  customerPoNumber: optText(CUSTOMER_PO_MAX),
  customerPoDate: optDate,
});

export async function createInvoice(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  let target: string;
  const orderIdRaw = form.get("orderId");
  try {
    const h = invHeader.parse(Object.fromEntries(form));
    const parsedLines = z.array(invLine).min(1, "Add at least one line with quantity").parse(JSON.parse(String(form.get("lines") ?? "[]")));
    // A bill of supply carries no GST on any line, whatever the item's usual rate is.
    const noGst = h.docType === "bill_of_supply";
    const lines = noGst ? parsedLines.map((l) => ({ ...l, gstRate: 0 })) : parsedLines;
    const db = await getDb();
    const [cust] = await db.select().from(customers).where(eq(customers.id, h.customerId));
    if (!cust) throw new UserError("Customer not found");
    // v9: a typed due date, else an "N days" choice of terms, else the customer's credit days
    const dueDate = dueDateFor({ invoiceDate: h.invoiceDate, typedDue: h.dueDate, terms: h.paymentTerms, creditDays: Number(cust.paymentTermsDays ?? 30) });
    if (dueDate < h.invoiceDate) throw new UserError("Due date cannot be before the invoice date");
    checkRefillDates(lines, h.invoiceDate);
    if (h.customerPoDate && !h.customerPoNumber) throw new UserError("Enter the customer's PO number with the PO date");

    // v7: the invoice goes into the company of what it bills (order, project, AMC, service call), else the session's company
    const active = await getActiveCompany(user);
    const st: { early: { delivered: number; ordered: number; approvedBy: number | null } | null } = { early: null };
    // v9: the salesperson picked on the form, else the order's (else the AMC contract's)
    const salespersonId = await formSalesperson(db, form, {
      fallback: async () => (await salespersonFromOrder(db, h.orderId))
        ?? (h.amcId ? (await db.select({ sp: amcContracts.salespersonId }).from(amcContracts).where(eq(amcContracts.id, h.amcId)))[0]?.sp ?? null : null),
    });
    const res = await db.transaction(async (tx) => {
      let projectId = h.projectId ?? null;
      let parent: { company: string } | null = null;
      // v9: the PO typed on the form; a form without the field (older callers) takes the order's PO
      let po = { number: h.customerPoNumber ?? null, date: h.customerPoNumber ? h.customerPoDate ?? null : null };
      if (h.orderId) {
        const [o] = await tx.select().from(salesOrders).where(eq(salesOrders.id, h.orderId));
        if (!o) throw new UserError("Order not found");
        if (o.customerId !== h.customerId) throw new UserError("Order belongs to a different customer");
        if (o.status === "cancelled") throw new UserError("Order is cancelled");
        projectId = projectId ?? o.projectId;
        parent = o;
        if (!form.has("customerPoNumber")) po = { number: o.customerPoNumber, date: o.customerPoDate };
        // v8 delivery challan before invoice: goods are billed once the order is fully delivered; earlier needs the owner
        const rd = await orderInvoiceReadiness(tx, o.id);
        if (rd && !rd.ready) {
          if (user.role === "admin") {
            if (form.get("earlyConfirmed") !== "1") throw new UserError(`${rd.message}. Confirm that you want to invoice early`);
          } else if (!o.earlyInvoiceApprovedAt) {
            throw new UserError(`${rd.message}. To bill earlier, send a request to the owner from the order page`);
          }
          st.early = { delivered: rd.delivered, ordered: rd.ordered, approvedBy: user.role === "admin" ? user.id : o.earlyInvoiceApprovedBy };
        }
      }
      if (!parent && projectId) {
        const [pr] = await tx.select({ company: projects.company }).from(projects).where(eq(projects.id, projectId));
        if (pr) parent = pr;
      }
      // validate order-linked quantities (cannot invoice more than ordered − already invoiced)
      const olIds = lines.map((l) => l.orderLineId).filter((v): v is number => v != null);
      if (olIds.length && !h.orderId) throw new UserError("Order lines given without an order");
      const ols = olIds.length ? await tx.select().from(salesOrderLines).where(inArray(salesOrderLines.id, olIds)) : [];
      const olMap = new Map(ols.map((l) => [l.id, l]));
      // qty credited back on posted credit notes can be invoiced again (replacement supplies)
      const credited = await creditedQtyByOrderLine(tx, olIds);
      const perLine = new Map<number, number>();
      for (const l of lines) {
        if (l.orderLineId == null) continue;
        const ol = olMap.get(l.orderLineId);
        if (!ol || ol.orderId !== h.orderId) throw new UserError("A line does not belong to this order");
        perLine.set(ol.id, (perLine.get(ol.id) ?? 0) + l.qty);
      }
      for (const [olId, q] of perLine) {
        const ol = olMap.get(olId)!;
        const room = round2(Number(ol.qty) + (credited.get(olId) ?? 0) - Number(ol.invoicedQty));
        if (q > room + 1e-6) throw new UserError(`"${ol.description.slice(0, 60)}": only ${room} ${ol.uom} left to invoice (entered ${q})`);
      }

      if (h.amcPeriod && !h.amcId) throw new UserError("A billing period was given without an AMC contract");
      if (h.amcId) {
        // lock the contract so two people billing the same period at once cannot both succeed
        const [k] = await tx.select().from(amcContracts).where(eq(amcContracts.id, h.amcId)).for("update");
        if (!k || k.customerId !== h.customerId) throw new UserError("That AMC contract belongs to a different customer");
        if (k.status === "cancelled") throw new UserError(`AMC ${k.number} is cancelled`);
        parent ??= k;
        if (!h.amcPeriod) throw new UserError(`Choose which billing period of AMC ${k.number} this invoice is for`);
        const per = billingSchedule(k.startDate, k.endDate, Number(k.value), k.billingFrequency).find((p) => p.index === h.amcPeriod);
        if (!per) throw new UserError(`AMC ${k.number} has no billing period ${h.amcPeriod}`);
        const [dup] = await tx.select({ number: salesInvoices.number }).from(salesInvoices)
          .where(and(eq(salesInvoices.amcContractId, h.amcId), eq(salesInvoices.amcPeriodIndex, per.index), ne(salesInvoices.status, "cancelled"))).limit(1);
        if (dup) throw new UserError(`AMC ${k.number}, period ${per.index} (${fmtDate(per.from)} to ${fmtDate(per.to)}) is already billed on invoice ${dup.number}`);
      }
      if (h.serviceCallId) {
        const [sc] = await tx.select({ customerId: serviceCalls.customerId, salesInvoiceId: serviceCalls.salesInvoiceId, number: serviceCalls.number, company: serviceCalls.company })
          .from(serviceCalls).where(eq(serviceCalls.id, h.serviceCallId)).for("update");
        if (sc) parent ??= sc;
        if (!sc || sc.customerId !== h.customerId) throw new UserError("That service call belongs to a different customer");
        if (sc.salesInvoiceId) throw new UserError(`Service call ${sc.number} is already invoiced`);
      }
      const priced = lines.map((l) => ({ ...l, rate: round2(l.rate), amount: round2(l.qty * l.rate) }));
      const subtotal = round2(priced.reduce((s, l) => s + l.amount, 0));
      const taxAmount = round2(priced.reduce((s, l) => s + (l.amount * l.gstRate) / 100, 0));
      const total = round2(subtotal + taxAmount);
      // same customer, about the same total and date as an invoice brought in from Tally: only with the popup's "Save anyway"
      const tallyDups = await findTallySalesDuplicates(tx, { customerId: h.customerId, invoiceDate: h.invoiceDate, total });
      if (tallyDups.length && !tallyDuplicateConfirmed(form)) throw new UserError(tallyDuplicateMessage("sales", tallyDups));
      // 31 Dec: the same customer (or order) with the same total days apart, or this user's invoice of a minute ago on
      // another customer (wrong customer?): only with the "This is a separate invoice" tick (lib/billing-duplicates.ts)
      const repeats = await findInvoiceDuplicates(tx, { customerId: h.customerId, orderId: h.orderId ?? null, amcContractId: h.amcId ?? null, invoiceDate: h.invoiceDate, total, userId: user.id });
      if (repeats.length && !duplicateConfirmed(form)) throw new InvoiceDuplicateError(invoiceDuplicateMessage(repeats, h.invoiceDate), repeats);

      const company = inheritCompany(parent, active);
      const number = await nextNumber(tx as unknown as DB, noGst ? "bill_of_supply" : "sales_invoice", h.invoiceDate, company);
      const [inv] = await tx.insert(salesInvoices).values({
        company, number, customerId: h.customerId, orderId: h.orderId ?? null, projectId, invoiceDate: h.invoiceDate, dueDate,
        subtotal, taxAmount, total, paidAmount: 0, status: "issued", notes: h.notes, createdBy: user.id, docType: h.docType,
        amcContractId: h.amcId ?? null, amcPeriodIndex: h.amcId ? h.amcPeriod ?? null : null, salespersonId, paymentTerms: cleanTerms(h.paymentTerms),
        customerPoNumber: po.number, customerPoDate: po.date,
      }).returning({ id: salesInvoices.id });
      await tx.insert(salesInvoiceLines).values(priced.map((l) => ({
        invoiceId: inv.id, orderLineId: l.orderLineId, itemId: l.itemId, description: l.description, qty: l.qty, rate: l.rate, gstRate: l.gstRate, amount: l.amount,
        unit: l.unit ?? null, nextRefillDate: l.nextRefillDate ?? null, hsn: l.hsn ?? null,
      })));
      for (const [olId, q] of perLine) {
        await tx.update(salesOrderLines).set({ invoicedQty: sql`${salesOrderLines.invoicedQty} + ${q}` }).where(eq(salesOrderLines.id, olId));
      }
      // rule 6: sale price history + item last sale rate
      for (const l of priced) {
        if (!l.itemId) continue;
        await tx.insert(priceHistory).values({
          itemId: l.itemId, kind: "sale", rate: l.rate, date: h.invoiceDate, customerId: h.customerId, refType: "sales_invoice", refId: inv.id, qty: l.qty,
        });
        await tx.update(items).set({ lastSaleRate: l.rate, lastSaleDate: h.invoiceDate })
          .where(and(eq(items.id, l.itemId), sql`(${items.lastSaleDate} is null or ${items.lastSaleDate} <= ${h.invoiceDate})`));
      }
      if (h.serviceCallId) await tx.update(serviceCalls).set({ salesInvoiceId: inv.id }).where(eq(serviceCalls.id, h.serviceCallId));
      if (h.amcId) await refreshNextBillingDate(tx, h.amcId);
      // an owner approval covers one early invoice
      if (st.early && h.orderId) await tx.update(salesOrders).set({ earlyInvoiceApprovedBy: null, earlyInvoiceApprovedAt: null }).where(eq(salesOrders.id, h.orderId));
      // refills and new extinguishers on the invoice go into the customer's refill tracker (never fails the invoice)
      const refill = await refillSafely(tx, (sp) => applyInvoiceRefills(sp, inv.id, user.id));
      return { id: inv.id, number, total, refill, tallyDuplicateConfirmed: tallyDups.length ? tallyDups.map((d) => d.id) : undefined, confirmedDuplicate: repeats.length ? repeats.map((d) => d.number) : undefined };
    });
    await audit(db, user.id, "create", "sales_invoice", res.id, { number: res.number, docType: h.docType, total: res.total, orderId: h.orderId, salespersonId, lines: lines.length, amcId: h.amcId, amcPeriod: h.amcPeriod, serviceCallId: h.serviceCallId, tallyDuplicateConfirmed: res.tallyDuplicateConfirmed, confirmedDuplicate: res.confirmedDuplicate, ...(st.early ? { earlyInvoice: st.early } : {}) });
    await auditInvoiceRefills(db, user.id, res.id, res.refill);
    const hsnSaved = await hsnToItems(db, user, lines, { type: "sales_invoice", id: res.id, number: res.number });
    if (hsnSaved) revalidatePath("/items");
    if (res.refill?.changes.length) revalidatePath("/refills");
    if (h.serviceCallId) revalidatePath(`/service-calls/${h.serviceCallId}`);
    if (h.amcId) revalidatePath(`/amc/${h.amcId}`);
    revalidatePath("/billing");
    revalidatePath("/billing/invoices");
    if (h.orderId) revalidatePath(`/orders/${h.orderId}`);
    target = withMsg(`/billing/invoices/${res.id}`, "ok", `${h.docType === "bill_of_supply" ? "Bill of supply" : "Invoice"} ${res.number} issued${hsnSavedNote(hsnSaved)}`);
  } catch (e) {
    const keep = new URLSearchParams();
    for (const k of ["orderId", "customerId", "amcId", "amcPeriod", "serviceCallId"]) { const v = form.get(k); if (v && (k !== "customerId" || !orderIdRaw)) keep.set(k, String(v)); }
    // the form lists the possible repeats and shows the "This is a separate invoice" tick
    if (e instanceof InvoiceDuplicateError) keep.set("dup", e.matches.map((m) => m.id).join("-"));
    target = withMsg(`/billing/invoices/new${keep.toString() ? `?${keep.toString()}` : ""}`, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- record customer payment
const payIn = z.object({
  invoiceId: z.coerce.number().int().positive(),
  amount: money,
  date: isoDate,
  mode: z.enum(PAYMENT_MODES),
  reference: optText(80),
  notes: optText(1000),
});

export async function recordPayment(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    const d = payIn.parse(Object.fromEntries(form));
    if (d.date > todayIST(1)) throw new UserError("Payment date cannot be in the future");
    const db = await getDb();
    const res = await db.transaction(async (tx) => {
      // row lock: two payments entered at the same moment cannot both pass the outstanding check
      const [inv] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, d.invoiceId)).for("update");
      if (!inv) throw new UserError("Invoice not found");
      if (inv.status === "cancelled" || inv.status === "draft") throw new UserError(`Invoice is ${inv.status}`);
      const due = outstandingOf(inv.total, inv.paidAmount);
      if (d.amount > due + PAID_TOLERANCE) throw new UserError(`Amount exceeds the outstanding balance (${due.toFixed(2)})`);
      const [p] = await tx.insert(payments).values({
        company: inv.company, direction: "in", customerId: inv.customerId, salesInvoiceId: inv.id, amount: d.amount, date: d.date, mode: d.mode,
        reference: d.reference, notes: d.notes, createdBy: user.id,
      }).returning({ id: payments.id });
      const paid = round2(Number(inv.paidAmount) + d.amount);
      const status = invoiceStatusFor(Number(inv.total), paid, inv.status);
      await tx.update(salesInvoices).set({ paidAmount: paid, status }).where(eq(salesInvoices.id, inv.id));
      return { paymentId: p.id, number: inv.number, status, paid };
    });
    await audit(db, user.id, "create", "payment", res.paymentId, { direction: "in", invoiceId: d.invoiceId, amount: d.amount, mode: d.mode, status: res.status });
    revalidatePath("/billing", "layout");
    target = withMsg(`/billing/invoices/${d.invoiceId}`, "ok", `Payment recorded${res.status === "paid" ? ". The invoice is now fully paid" : ""}`);
  } catch (e) {
    target = withMsg(invoiceId ? `/billing/invoices/${invoiceId}` : "/billing/invoices", "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- reminder e-mail now
export async function sendReminderNow(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) throw new UserError("Invalid invoice");
    const db = await getDb();
    const [inv] = await db.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
    if (!inv) throw new UserError("Invoice not found");
    if (inv.status !== "issued" && inv.status !== "partially_paid") throw new UserError(`This invoice is ${inv.status.replace("_", " ")}, so no reminder is needed`);
    const [cust] = await db.select().from(customers).where(eq(customers.id, inv.customerId));
    if (!cust?.email) throw new UserError("Customer has no e-mail address. Add it in the customer master first.");
    const open = await openSalesInvoices(db, { customerId: inv.customerId });
    // the reminder is about this invoice; the mini statement lists every open invoice of the customer
    const ordered = [...open.filter((o) => o.id === inv.id), ...open.filter((o) => o.id !== inv.id)];
    if (!ordered.length) throw new UserError("Nothing outstanding for this customer");
    const company = await getCompany(db, parseCompany(inv.company));
    const { subject, html } = buildReminderEmail({
      customerName: cust.contactPerson ? `${cust.contactPerson} (${cust.name})` : cust.name,
      invoices: ordered.map((o) => ({ number: o.number, invoiceDate: o.invoiceDate, dueDate: o.dueDate, total: o.total, outstanding: o.outstanding, daysOverdue: o.daysOverdue })),
      company: { name: company.name, phone: company.phone || undefined, email: company.email || undefined, bank: company.bank || undefined },
    });
    const emailId = await queueEmail(db, { to: cust.email, subject, html, agent: "manual", entityType: "sales_invoice", entityId: inv.id });
    await db.update(salesInvoices).set({ reminderCount: sql`${salesInvoices.reminderCount} + 1`, lastReminderAt: new Date() }).where(eq(salesInvoices.id, inv.id));
    let delivery = "logged to the outbox (demo mode, SMTP is not configured)";
    if (smtpConfigured()) {
      const r = await flushOutbox(db, 5);
      delivery = r.failed ? "queued, but sending failed. Check the Email outbox" : "sent";
    }
    await audit(db, user.id, "email", "sales_invoice", inv.id, { kind: "reminder", to: cust.email, emailId });
    revalidatePath(`/billing/invoices/${inv.id}`);
    revalidatePath("/emails");
    target = withMsg(`/billing/invoices/${inv.id}`, "ok", `Reminder to ${cust.email} ${delivery}`);
  } catch (e) {
    target = withMsg(invoiceId ? `/billing/invoices/${invoiceId}` : "/billing/invoices", "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- cancel invoice
// REQ-101 (16 Dec): a cancellation always carries a reason. An admin cancels at once; anyone else sends a request
// that the owner approves or rejects from the invoice page (bell alert for the admins, decision back to the requester).

const cancelSchema = z.object({
  invoiceId: z.coerce.number().int().positive("Invalid invoice"),
  reason: z.string().trim().min(5, "Say why the invoice is being cancelled (at least a few words)").max(500),
});

/** Cancels the invoice and reverses its effects (order invoiced quantities, price history, AMC period). */
async function doCancelInvoice(db: DB, invoiceId: number) {
  const res = await db.transaction(async (tx) => {
      const [inv] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
      if (!inv) throw new UserError("Invoice not found");
      if (inv.status === "cancelled") throw new UserError("Invoice is already cancelled");
      const [{ n }] = await tx.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(payments).where(eq(payments.salesInvoiceId, invoiceId));
      if (n > 0 || Number(inv.paidAmount) > 0) throw new UserError("This invoice has payments recorded against it, so it cannot be cancelled");
      // An invoice brought in from Tally is cancelled in Tally (the next sync brings that in); a credit note against it must go first.
      const [{ t }] = await tx.select({ t: sql<number>`count(*)`.mapWith(Number) }).from(tallyLinks)
        .where(and(eq(tallyLinks.entityType, "sales_invoice"), eq(tallyLinks.entityId, invoiceId), sql`${tallyLinks.hash} like 'pulled%'`));
      if (t > 0) throw new UserError("This invoice came from Tally, so cancel it in Tally. The next Tally sync brings the change in");
      const [{ cn }] = await tx.select({ cn: sql<number>`count(*)`.mapWith(Number) }).from(salesReturns)
        .where(and(eq(salesReturns.salesInvoiceId, invoiceId), ne(salesReturns.status, "cancelled")));
      if (cn > 0) throw new UserError("This invoice has a credit note against it. Cancel the credit note first, then the invoice");
      const lines = await tx.select().from(salesInvoiceLines).where(eq(salesInvoiceLines.invoiceId, invoiceId));
      for (const l of lines) {
        if (l.orderLineId) {
          await tx.update(salesOrderLines).set({ invoicedQty: sql`greatest(0, ${salesOrderLines.invoicedQty} - ${l.qty})` }).where(eq(salesOrderLines.id, l.orderLineId));
        }
      }
      await tx.delete(priceHistory).where(and(eq(priceHistory.refType, "sales_invoice"), eq(priceHistory.refId, invoiceId)));
      // restore items.lastSaleRate/Date from the remaining sale history
      const itemIds = [...new Set(lines.map((l) => l.itemId).filter((v): v is number => v != null))];
      for (const itemId of itemIds) {
        const [last] = await tx.select({ rate: priceHistory.rate, date: priceHistory.date }).from(priceHistory)
          .where(and(eq(priceHistory.itemId, itemId), eq(priceHistory.kind, "sale"))).orderBy(desc(priceHistory.date), desc(priceHistory.id)).limit(1);
        await tx.update(items).set({ lastSaleRate: last?.rate ?? null, lastSaleDate: last?.date ?? null }).where(eq(items.id, itemId));
      }
      await tx.update(salesInvoices).set({ status: "cancelled" }).where(eq(salesInvoices.id, invoiceId));
      // a cancelled AMC invoice frees its billing period so it can be billed again
      if (inv.amcContractId) await refreshNextBillingDate(tx, inv.amcContractId);
      // the refill tracker goes back to how it was before this invoice
      const refillUndo = await refillSafely(tx, (sp) => undoInvoiceRefills(sp, invoiceId, "cancel"));
      return { number: inv.number, orderId: inv.orderId, amcContractId: inv.amcContractId, docType: inv.docType, refillUndo };
    });
  return res;
}

export async function cancelInvoice(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    const p = cancelSchema.parse({ invoiceId: form.get("invoiceId"), reason: form.get("reason") });
    const db = await getDb();
    if (user.role !== "admin") {
      const [inv] = await db.select({ number: salesInvoices.number, status: salesInvoices.status, paid: salesInvoices.paidAmount, total: salesInvoices.total })
        .from(salesInvoices).where(eq(salesInvoices.id, p.invoiceId));
      if (!inv) throw new UserError("Invoice not found");
      if (inv.status === "cancelled") throw new UserError("Invoice is already cancelled");
      if (Number(inv.paid) > 0) throw new UserError("This invoice has payments recorded against it, so it cannot be cancelled");
      if (await ownerApprovalOpen(db, invoiceCancelKey(p.invoiceId))) throw new UserError("A cancellation request is already waiting for the owner");
      await audit(db, user.id, "cancel_request", "sales_invoice", p.invoiceId, { number: inv.number, reason: p.reason });
      await openOwnerApproval(db, invoiceCancelKey(p.invoiceId), {
        title: `Cancel invoice ${inv.number}? Waiting for your approval`,
        message: `${user.name} asked to cancel invoice ${inv.number} (₹${Number(inv.total).toLocaleString("en-IN")}). Reason: ${p.reason}`,
        link: `/billing/invoices/${p.invoiceId}`, entityType: "sales_invoice", entityId: p.invoiceId,
      });
      revalidatePath(`/billing/invoices/${p.invoiceId}`);
      target = withMsg(`/billing/invoices/${p.invoiceId}`, "ok", "Cancellation sent to the owner for approval");
    } else {
      const res = await doCancelInvoice(db, p.invoiceId);
      await audit(db, user.id, "update", "sales_invoice", p.invoiceId, { status: "cancelled", number: res.number, reason: p.reason });
      await auditInvoiceRefills(db, user.id, p.invoiceId, null, res.refillUndo);
      await closeOwnerApproval(db, invoiceCancelKey(p.invoiceId));
      revalidateCancelled(p.invoiceId, res);
      target = withMsg(`/billing/invoices/${p.invoiceId}`, "ok", `${res.docType === "bill_of_supply" ? "Bill of supply" : "Invoice"} ${res.number} cancelled`);
    }
  } catch (e) {
    target = withMsg(invoiceId ? `/billing/invoices/${invoiceId}` : "/billing/invoices", "err", errMsg(e));
  }
  redirect(target);
}

function revalidateCancelled(invoiceId: number, res: { orderId: number | null; amcContractId: number | null }) {
  revalidatePath("/billing", "layout");
  revalidatePath("/refills");
  revalidatePath(`/billing/invoices/${invoiceId}`);
  if (res.orderId) revalidatePath(`/orders/${res.orderId}`);
  if (res.amcContractId) revalidatePath(`/amc/${res.amcContractId}`);
}

async function requireBillingAdmin() {
  const user = await requireWrite("billing", "invoices");
  if (user.role !== "admin") throw new UserError("Only the owner or an admin can decide a cancellation");
  return user;
}

/** Owner approves a waiting cancellation request: the invoice is cancelled with the requester's reason. */
export async function approveInvoiceCancel(form: FormData) {
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    const user = await requireBillingAdmin();
    const db = await getDb();
    const req = await pendingCancelRequest(db, invoiceId);
    if (!req) throw new UserError("There is no cancellation request waiting for this invoice");
    const res = await doCancelInvoice(db, invoiceId);
    await audit(db, user.id, "update", "sales_invoice", invoiceId, { status: "cancelled", number: res.number, reason: req.reason, requestedBy: req.userId, approved: true });
    await auditInvoiceRefills(db, user.id, invoiceId, null, res.refillUndo);
    await closeOwnerApproval(db, invoiceCancelKey(invoiceId));
    await notifyRequester(db, req.userId, invoiceCancelKey(invoiceId), {
      title: `Invoice ${res.number} cancelled`, message: `${user.name} approved your request to cancel it.`,
      link: `/billing/invoices/${invoiceId}`, entityType: "sales_invoice", entityId: invoiceId,
    });
    revalidateCancelled(invoiceId, res);
    target = withMsg(`/billing/invoices/${invoiceId}`, "ok", `Invoice ${res.number} cancelled`);
  } catch (e) {
    target = withMsg(invoiceId ? `/billing/invoices/${invoiceId}` : "/billing/invoices", "err", errMsg(e));
  }
  redirect(target);
}

/** Owner rejects a waiting cancellation request; the invoice stays as it is. */
export async function rejectInvoiceCancel(form: FormData) {
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    const user = await requireBillingAdmin();
    const db = await getDb();
    const req = await pendingCancelRequest(db, invoiceId);
    if (!req) throw new UserError("There is no cancellation request waiting for this invoice");
    const note = String(form.get("note") ?? "").trim().slice(0, 500);
    const [inv] = await db.select({ number: salesInvoices.number }).from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
    await audit(db, user.id, "cancel_rejected", "sales_invoice", invoiceId, { number: inv?.number, reason: req.reason, requestedBy: req.userId, note: note || null });
    await closeOwnerApproval(db, invoiceCancelKey(invoiceId));
    await notifyRequester(db, req.userId, invoiceCancelKey(invoiceId), {
      title: `Invoice ${inv?.number ?? ""} not cancelled`, severity: "warning",
      message: `${user.name} did not approve the cancellation.${note ? ` ${note}` : ""}`,
      link: `/billing/invoices/${invoiceId}`, entityType: "sales_invoice", entityId: invoiceId,
    });
    revalidatePath(`/billing/invoices/${invoiceId}`);
    target = withMsg(`/billing/invoices/${invoiceId}`, "ok", "Cancellation not approved. The invoice stays as it is");
  } catch (e) {
    target = withMsg(invoiceId ? `/billing/invoices/${invoiceId}` : "/billing/invoices", "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- edit invoice (v8: edit or delete needs the owner)
// The owner (any admin) saves an edit straight away after a confirmation popup. Anyone else sends it as a request with a
// reason; the owner sees before and after on the invoice page and approves (applied) or rejects with a note.
// "Delete" is a cancellation (cancelInvoice): the number is kept and marked cancelled, so GST numbering has no gaps.

const editHeader = z.object({
  invoiceId: z.coerce.number().int().positive("Invalid invoice"),
  invoiceDate: isoDate,
  dueDate: isoDate,
  notes: optText(4000),
  paymentTerms: optText(PAYMENT_TERMS_MAX),
  customerPoNumber: optText(CUSTOMER_PO_MAX),
  customerPoDate: optDate,
  reason: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(500)),
});

function revalidateEdited(invoiceId: number, res: { orderId: number | null; amcContractId: number | null }) {
  revalidatePath("/billing", "layout");
  revalidatePath("/refills");
  revalidatePath(`/billing/invoices/${invoiceId}`);
  if (res.orderId) revalidatePath(`/orders/${res.orderId}`);
  if (res.amcContractId) revalidatePath(`/amc/${res.amcContractId}`);
}

export async function saveInvoiceEdit(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    const h = editHeader.parse(Object.fromEntries(form));
    const lines = z.array(invLine).min(1, "Keep at least one line. To remove the whole invoice, cancel it").parse(JSON.parse(String(form.get("lines") ?? "[]")));
    const proposal: InvoiceEditProposal = {
      invoiceDate: h.invoiceDate, dueDate: h.dueDate, notes: h.notes ?? null,
      ...(form.has("paymentTerms") ? { paymentTerms: cleanTerms(h.paymentTerms) } : {}),
      ...(form.has("customerPoNumber") ? { customerPoNumber: h.customerPoNumber ?? null, customerPoDate: h.customerPoNumber ? h.customerPoDate ?? null : null } : {}),
      lines: lines.map(({ hsnToItem: _tick, ...l }) => { void _tick; return { ...l, hsn: l.hsn ?? null }; }),
    };
    if (h.dueDate < h.invoiceDate) throw new UserError("Due date cannot be before the invoice date");
    if (h.customerPoDate && !h.customerPoNumber) throw new UserError("Enter the customer's PO number with the PO date");
    checkRefillDates(lines, h.invoiceDate);
    const db = await getDb();
    const before = await currentProposal(db, h.invoiceId);
    if (!before) throw new UserError("Invoice not found");
    const blocker = await invoiceEditBlockerFor(db, h.invoiceId);
    if (blocker) throw new UserError(blocker);
    const after = { ...proposal, total: priceInvoice(lines, before.docType === "bill_of_supply").total };
    const changes = summariseInvoiceEdit(before, after);
    // v9: the salesperson is not a GST or money field, so it is saved straight away (audited), without the owner
    const spSaved = await saveInvoiceSalesperson(db, user.id, h.invoiceId, form);
    // v9: the item master ticks are an item change, not an invoice change, so they are saved now for anyone allowed
    const hsnSaved = await hsnToItems(db, user, lines, { type: "sales_invoice", id: h.invoiceId, number: before.number });
    if (hsnSaved) revalidatePath("/items");
    if (!changes.length && (spSaved || hsnSaved)) {
      revalidatePath(`/billing/invoices/${h.invoiceId}`);
      revalidatePath("/billing/invoices");
      target = withMsg(`/billing/invoices/${h.invoiceId}`, "ok", spSaved ? `Salesperson saved${hsnSavedNote(hsnSaved)}` : hsnSavedNote(hsnSaved).slice(2));
    } else if (!changes.length) throw new UserError("Nothing was changed");
    else if (user.role === "admin") {
      const res = await db.transaction((tx) => applyInvoiceEdit(tx as Tx, h.invoiceId, proposal, user.id));
      await audit(db, user.id, "update", "sales_invoice", h.invoiceId, { number: res.number, edited: true, reason: h.reason || null, changes, before, after: proposal });
      await auditInvoiceRefills(db, user.id, h.invoiceId, res.refill?.applied ?? null, res.refill?.undo);
      await closeOwnerApproval(db, invoiceEditKey(h.invoiceId));
      revalidateEdited(h.invoiceId, res);
      target = withMsg(`/billing/invoices/${h.invoiceId}`, "ok", `Invoice ${res.number} updated${hsnSavedNote(hsnSaved)}`);
    } else {
      if (h.reason.length < 5) throw new UserError("Say why the invoice needs to change (at least a few words)");
      if (await ownerApprovalOpen(db, invoiceEditKey(h.invoiceId))) throw new UserError("A change to this invoice is already waiting for the owner");
      await audit(db, user.id, "edit_request", "sales_invoice", h.invoiceId, { number: before.number, reason: h.reason, proposal, changes });
      await openOwnerApproval(db, invoiceEditKey(h.invoiceId), {
        title: `Change invoice ${before.number}? Waiting for your approval`,
        message: `${user.name} asked to change invoice ${before.number}. Reason: ${h.reason}. Changes: ${changes.join("; ")}`.slice(0, 2000),
        link: `/billing/invoices/${h.invoiceId}`, entityType: "sales_invoice", entityId: h.invoiceId,
      });
      revalidatePath(`/billing/invoices/${h.invoiceId}`);
      target = withMsg(`/billing/invoices/${h.invoiceId}`, "ok", `Change sent to the owner for approval${hsnSavedNote(hsnSaved)}`);
    }
  } catch (e) {
    target = withMsg(invoiceId ? `/billing/invoices/${invoiceId}/edit` : "/billing/invoices", "err", errMsg(e));
  }
  redirect(target);
}

/** Owner approves a waiting change: it is applied as requested (checked again against payments and quantities). */
export async function approveInvoiceEdit(form: FormData) {
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    const user = await requireBillingAdmin();
    const db = await getDb();
    const req = await pendingEditRequest(db, invoiceId);
    if (!req) throw new UserError("There is no change waiting for this invoice");
    const before = await currentProposal(db, invoiceId);
    const res = await db.transaction((tx) => applyInvoiceEdit(tx as Tx, invoiceId, req.proposal, user.id));
    await audit(db, user.id, "update", "sales_invoice", invoiceId, { number: res.number, edited: true, reason: req.reason, requestedBy: req.userId, approved: true, changes: req.changes, before, after: req.proposal });
    await auditInvoiceRefills(db, user.id, invoiceId, res.refill?.applied ?? null, res.refill?.undo);
    await closeOwnerApproval(db, invoiceEditKey(invoiceId));
    await notifyRequester(db, req.userId, invoiceEditKey(invoiceId), {
      title: `Invoice ${res.number} changed`, message: `${user.name} approved your change.`,
      link: `/billing/invoices/${invoiceId}`, entityType: "sales_invoice", entityId: invoiceId,
    });
    revalidateEdited(invoiceId, res);
    target = withMsg(`/billing/invoices/${invoiceId}`, "ok", `Change approved. Invoice ${res.number} updated`);
  } catch (e) {
    target = withMsg(invoiceId ? `/billing/invoices/${invoiceId}` : "/billing/invoices", "err", errMsg(e));
  }
  redirect(target);
}

/** Owner rejects a waiting change; the invoice stays as it is. */
export async function rejectInvoiceEdit(form: FormData) {
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    const user = await requireBillingAdmin();
    const db = await getDb();
    const req = await pendingEditRequest(db, invoiceId);
    if (!req) throw new UserError("There is no change waiting for this invoice");
    const note = String(form.get("note") ?? "").trim().slice(0, 500);
    const [inv] = await db.select({ number: salesInvoices.number }).from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
    await audit(db, user.id, "edit_rejected", "sales_invoice", invoiceId, { number: inv?.number, reason: req.reason, requestedBy: req.userId, note: note || null, changes: req.changes });
    await closeOwnerApproval(db, invoiceEditKey(invoiceId));
    await notifyRequester(db, req.userId, invoiceEditKey(invoiceId), {
      title: `Invoice ${inv?.number ?? ""} not changed`, severity: "warning",
      message: `${user.name} did not approve the change.${note ? ` ${note}` : ""}`,
      link: `/billing/invoices/${invoiceId}`, entityType: "sales_invoice", entityId: invoiceId,
    });
    revalidatePath(`/billing/invoices/${invoiceId}`);
    target = withMsg(`/billing/invoices/${invoiceId}`, "ok", "Change not approved. The invoice stays as it is");
  } catch (e) {
    target = withMsg(invoiceId ? `/billing/invoices/${invoiceId}` : "/billing/invoices", "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- early invoice (v8, delivery challan before invoice)
// An order is invoiced once its goods are fully delivered. Billing earlier needs the owner: an admin invoices after a
// confirmation popup on the invoice form; anyone else sends this request, and once approved can issue one invoice.

const earlySchema = z.object({
  orderId: z.coerce.number().int().positive("Invalid order"),
  reason: z.string().trim().min(5, "Say why the order should be invoiced before it is fully delivered").max(500),
});

export async function requestEarlyInvoice(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  const orderId = Number(form.get("orderId"));
  let target: string;
  try {
    const p = earlySchema.parse({ orderId: form.get("orderId"), reason: form.get("reason") });
    const db = await getDb();
    const [o] = await db.select({ number: salesOrders.number, status: salesOrders.status, approvedAt: salesOrders.earlyInvoiceApprovedAt }).from(salesOrders).where(eq(salesOrders.id, p.orderId));
    if (!o) throw new UserError("Order not found");
    if (o.status === "cancelled") throw new UserError("Order is cancelled");
    const rd = await orderInvoiceReadiness(db, p.orderId);
    if (rd?.ready) throw new UserError("This order is fully delivered, so it can be invoiced now without approval");
    if (o.approvedAt) throw new UserError("The owner has already approved an early invoice for this order");
    if (await ownerApprovalOpen(db, earlyInvoiceKey(p.orderId))) throw new UserError("A request is already waiting for the owner");
    await audit(db, user.id, "early_invoice_request", "sales_order", p.orderId, { number: o.number, reason: p.reason, delivered: rd?.delivered, ordered: rd?.ordered });
    await openOwnerApproval(db, earlyInvoiceKey(p.orderId), {
      title: `Invoice order ${o.number} early? Waiting for your approval`,
      message: `${user.name} asked to invoice order ${o.number} before it is fully delivered (${rd?.delivered ?? 0} of ${rd?.ordered ?? 0} delivered). Reason: ${p.reason}`,
      link: `/orders/${p.orderId}`, entityType: "sales_order", entityId: p.orderId,
    });
    revalidatePath(`/orders/${p.orderId}`);
    target = withMsg(`/orders/${p.orderId}`, "ok", "Request sent to the owner. You can invoice once it is approved");
  } catch (e) {
    target = withMsg(orderId ? `/orders/${orderId}` : "/orders", "err", errMsg(e));
  }
  redirect(target);
}

async function requireOwner() {
  const user = await requireWrite("billing", "invoices");
  if (user.role !== "admin") throw new UserError("Only the owner or an admin can decide this request");
  return user;
}

/** Owner approves a waiting early-invoice request: the requester may issue one invoice before full delivery. */
export async function approveEarlyInvoice(form: FormData) {
  const orderId = Number(form.get("orderId"));
  let target: string;
  try {
    const user = await requireOwner();
    const db = await getDb();
    const req = await pendingEarlyInvoiceRequest(db, orderId);
    if (!req) throw new UserError("There is no early invoice request waiting for this order");
    const [o] = await db.update(salesOrders).set({ earlyInvoiceApprovedBy: user.id, earlyInvoiceApprovedAt: new Date() }).where(eq(salesOrders.id, orderId)).returning({ number: salesOrders.number });
    await audit(db, user.id, "early_invoice_approved", "sales_order", orderId, { number: o?.number, reason: req.reason, requestedBy: req.userId });
    await closeOwnerApproval(db, earlyInvoiceKey(orderId));
    await notifyRequester(db, req.userId, earlyInvoiceKey(orderId), {
      title: `Early invoice for ${o?.number ?? "the order"} approved`, message: `${user.name} approved it. You can now issue one invoice for this order.`,
      link: `/billing/invoices/new?orderId=${orderId}`, entityType: "sales_order", entityId: orderId,
    });
    revalidatePath(`/orders/${orderId}`);
    target = withMsg(`/orders/${orderId}`, "ok", "Early invoice approved");
  } catch (e) {
    target = withMsg(orderId ? `/orders/${orderId}` : "/orders", "err", errMsg(e));
  }
  redirect(target);
}

/** Owner rejects a waiting early-invoice request; the order waits for full delivery. */
export async function rejectEarlyInvoice(form: FormData) {
  const orderId = Number(form.get("orderId"));
  let target: string;
  try {
    const user = await requireOwner();
    const db = await getDb();
    const req = await pendingEarlyInvoiceRequest(db, orderId);
    if (!req) throw new UserError("There is no early invoice request waiting for this order");
    const note = String(form.get("note") ?? "").trim().slice(0, 500);
    const [o] = await db.select({ number: salesOrders.number }).from(salesOrders).where(eq(salesOrders.id, orderId));
    await audit(db, user.id, "early_invoice_rejected", "sales_order", orderId, { number: o?.number, reason: req.reason, requestedBy: req.userId, note: note || null });
    await closeOwnerApproval(db, earlyInvoiceKey(orderId));
    await notifyRequester(db, req.userId, earlyInvoiceKey(orderId), {
      title: `Early invoice for ${o?.number ?? "the order"} not approved`, severity: "warning",
      message: `${user.name} did not approve it, so the invoice waits until the order is fully delivered.${note ? ` ${note}` : ""}`,
      link: `/orders/${orderId}`, entityType: "sales_order", entityId: orderId,
    });
    revalidatePath(`/orders/${orderId}`);
    target = withMsg(`/orders/${orderId}`, "ok", "Request not approved. The invoice waits for full delivery");
  } catch (e) {
    target = withMsg(orderId ? `/orders/${orderId}` : "/orders", "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- e-mail ledger statement
export async function emailStatement(form: FormData) {
  const user = await requireWrite("billing", "receivables");
  const customerId = Number(form.get("customerId"));
  const back = `/billing/receivables/${customerId}`;
  let target: string;
  try {
    if (!Number.isInteger(customerId) || customerId <= 0) throw new UserError("Invalid customer");
    const db = await getDb();
    const [cust] = await db.select().from(customers).where(eq(customers.id, customerId));
    if (!cust) throw new UserError("Customer not found");
    if (!cust.email) throw new UserError("Customer has no e-mail address. Add it in the customer master first.");
    const co = await getActiveCompany(user); // v7: one company's statement at a time
    const ledger = await customerLedger(db, customerId, { company: co });
    if (!ledger.entries.length) throw new UserError("No transactions to send");
    const company = await getCompany(db, co);
    const { subject, html } = buildStatementEmail({
      customerName: cust.contactPerson ? `${cust.contactPerson} (${cust.name})` : cust.name, ledger,
      company: { name: company.name, phone: company.phone || undefined, email: company.email || undefined, bank: company.bank || undefined },
    });
    const emailId = await queueEmail(db, { to: cust.email, subject, html, agent: "manual", entityType: "customer", entityId: customerId });
    let delivery = "logged to the outbox (demo mode)";
    if (smtpConfigured()) {
      const r = await flushOutbox(db, 5);
      delivery = r.failed ? "queued, but sending failed. Check the Email outbox" : "sent";
    }
    await audit(db, user.id, "email", "customer", customerId, { kind: "statement", to: cust.email, emailId, closing: ledger.closing });
    revalidatePath("/emails");
    target = withMsg(back, "ok", `Statement to ${cust.email} ${delivery}`);
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- vendor payment (out)
const payOut = z.object({
  purchaseInvoiceId: z.coerce.number().int().positive("Select a purchase invoice"),
  amount: money,
  date: isoDate,
  mode: z.enum(PAYMENT_MODES),
  reference: optText(80),
  notes: optText(1000),
});

export async function recordVendorPayment(form: FormData) {
  // v8: offered on Payables and on Payments, so either area may record it
  const user = await requireWrite("billing");
  if (!canWriteArea(user, "billing", "payables") && !canWriteArea(user, "billing", "payments")) throw new Error("You do not have permission for this action");
  const back = safeBack(form.get("back"), "/billing/payables");
  let target: string;
  try {
    const d = payOut.parse(Object.fromEntries(form));
    if (d.date > todayIST(1)) throw new UserError("Payment date cannot be in the future");
    const db = await getDb();
    const res = await db.transaction(async (tx) => {
      const [pi] = await tx.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, d.purchaseInvoiceId)).for("update");
      if (!pi) throw new UserError("Purchase invoice not found");
      if (pi.status !== "posted") throw new UserError(`This purchase invoice is ${pi.status}. Only posted invoices can be paid`);
      const due = outstandingOf(pi.total, pi.paidAmount);
      if (d.amount > due + PAID_TOLERANCE) throw new UserError(`Amount exceeds the balance payable (${due.toFixed(2)})`);
      const [p] = await tx.insert(payments).values({
        company: pi.company, direction: "out", vendorId: pi.vendorId, purchaseInvoiceId: pi.id, amount: d.amount, date: d.date, mode: d.mode,
        reference: d.reference, notes: d.notes, createdBy: user.id,
      }).returning({ id: payments.id });
      await tx.update(purchaseInvoices).set({ paidAmount: round2(Number(pi.paidAmount) + d.amount) }).where(eq(purchaseInvoices.id, pi.id));
      return { paymentId: p.id, invoiceNo: pi.invoiceNo };
    });
    await audit(db, user.id, "create", "payment", res.paymentId, { direction: "out", purchaseInvoiceId: d.purchaseInvoiceId, amount: d.amount, mode: d.mode });
    revalidatePath("/billing", "layout");
    target = withMsg(back, "ok", `Vendor payment recorded against ${res.invoiceNo}`);
  } catch (e) {
    target = withMsg(back, "err", errMsg(e));
  }
  redirect(target);
}


// ---------------------------------------------------------------- advances (rule 15)
const advanceSchema = z.object({
  customerId: z.coerce.number().int().positive("Select a customer"),
  orderId: optId,
  projectId: optId,
  amount: money,
  date: isoDate,
  mode: z.enum(PAYMENT_MODES),
  reference: optText(80),
  notes: optText(1000),
});

export async function recordAdvance(form: FormData) {
  const user = await requireWrite("billing", "advances");
  const fromOrder = form.get("from") === "order";
  const rawOrder = Number(form.get("orderId")) || 0;
  let target: string;
  try {
    const d = advanceSchema.parse(Object.fromEntries(form));
    if (d.date > todayIST(1)) throw new UserError("Payment date cannot be in the future");
    const db = await getDb();
    const active = await getActiveCompany(user);
    const res = await db.transaction(async (tx) => {
      const [c] = await tx.select({ id: customers.id, name: customers.name }).from(customers).where(eq(customers.id, d.customerId));
      if (!c) throw new UserError("Customer not found");
      let projectId = d.projectId ?? null;
      let parent: { company: string } | null = null; // v7: an advance for an order or project is in its company
      if (d.orderId) {
        const [o] = await tx.select().from(salesOrders).where(eq(salesOrders.id, d.orderId));
        if (!o) throw new UserError("Order not found");
        if (o.customerId !== d.customerId) throw new UserError("That order belongs to a different customer");
        if (o.status === "cancelled") throw new UserError("That order is cancelled");
        if (projectId && o.projectId && projectId !== o.projectId) throw new UserError("The project does not match the order's project");
        projectId = projectId ?? o.projectId;
        parent = o;
      }
      if (projectId) {
        const [p] = await tx.select({ customerId: projects.customerId, company: projects.company }).from(projects).where(eq(projects.id, projectId));
        if (!p) throw new UserError("Project not found");
        if (p.customerId !== d.customerId) throw new UserError("That project belongs to a different customer");
        parent ??= p;
      }
      const [p] = await tx.insert(payments).values({
        company: inheritCompany(parent, active), direction: "in", customerId: d.customerId, isAdvance: true, orderId: d.orderId ?? null, projectId, amount: d.amount, date: d.date,
        mode: d.mode, reference: d.reference, notes: d.notes, allocatedAmount: 0, createdBy: user.id,
      }).returning({ id: payments.id });
      return { paymentId: p.id, customer: c.name, projectId };
    });
    await audit(db, user.id, "create", "payment", res.paymentId, { direction: "in", advance: true, customerId: d.customerId, orderId: d.orderId, projectId: res.projectId, amount: d.amount, mode: d.mode });
    revalidatePath("/billing", "layout");
    if (d.orderId) revalidatePath(`/orders/${d.orderId}`);
    const msg = `Advance of ${d.amount.toFixed(2)} from ${res.customer} recorded`;
    target = fromOrder && d.orderId ? withMsg(`/orders/${d.orderId}`, "ok", msg) : withMsg(`/billing/advances?receipt=${res.paymentId}`, "ok", msg);
  } catch (e) {
    target = withMsg(rawOrder ? `/billing/advances?orderId=${rawOrder}${fromOrder ? "&from=order" : ""}` : "/billing/advances", "err", errMsg(e));
  }
  redirect(target);
}

const applySchema = z.object({
  paymentId: z.coerce.number().int().positive("Choose an advance"),
  invoiceId: z.coerce.number().int().positive(),
  amount: money,
});

export async function applyAdvance(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    const d = applySchema.parse(Object.fromEntries(form));
    const db = await getDb();
    const res = await db.transaction((tx) => applyAdvanceToInvoice(tx as Tx, { paymentId: d.paymentId, invoiceId: d.invoiceId, amount: d.amount, date: todayIST(), userId: user.id }));
    await audit(db, user.id, "allocate", "payment", d.paymentId, { invoiceId: d.invoiceId, invoiceNumber: res.invoiceNumber, amount: res.amount, allocationId: res.allocationId });
    revalidatePath("/billing", "layout");
    target = withMsg(`/billing/invoices/${d.invoiceId}`, "ok", `Advance applied${res.status === "paid" ? ". The invoice is now fully paid" : ""}`);
  } catch (e) {
    target = withMsg(invoiceId ? `/billing/invoices/${invoiceId}` : "/billing/advances", "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- v9 salesperson
/** Saves the salesperson from the form when it changed (audited). True when something was saved. */
async function saveInvoiceSalesperson(db: DB, userId: number, invoiceId: number, form: FormData): Promise<boolean> {
  if (!form.has("salespersonId")) return false;
  const [inv] = await db.select({ salespersonId: salesInvoices.salespersonId }).from(salesInvoices).where(eq(salesInvoices.id, invoiceId));
  if (!inv) throw new UserError("Invoice not found");
  const salespersonId = await formSalesperson(db, form, { current: inv.salespersonId });
  const changes = diffFields(inv, { salespersonId }, ["salespersonId"]);
  if (!Object.keys(changes).length) return false;
  await db.update(salesInvoices).set({ salespersonId }).where(eq(salesInvoices.id, invoiceId));
  await audit(db, userId, "update", "sales_invoice", invoiceId, { salespersonId }, changes);
  return true;
}

/** Changes the salesperson on any invoice or bill (also paid ones and bills pulled from Tally). */
export async function setInvoiceSalesperson(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  const invoiceId = Number(form.get("invoiceId"));
  let target: string;
  try {
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) throw new UserError("Invoice not found");
    const db = await getDb();
    await saveInvoiceSalesperson(db, user.id, invoiceId, form);
    revalidatePath(`/billing/invoices/${invoiceId}`);
    revalidatePath("/billing/invoices");
    target = withMsg(`/billing/invoices/${invoiceId}`, "ok", "Salesperson saved");
  } catch (e) {
    target = withMsg(Number.isInteger(invoiceId) && invoiceId > 0 ? `/billing/invoices/${invoiceId}` : "/billing/invoices", "err", errMsg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- change customer (owner only, 31 Dec 2026)
// An invoice raised on the wrong customer is moved to the right one instead of raising a second invoice.
// Which invoices qualify and what moves with the customer: lib/billing-change-customer.ts.
const changeCustomerSchema = z.object({
  invoiceId: z.coerce.number().int().positive("Invalid invoice"),
  customerId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number({ message: "Pick the right customer" }).int().positive("Pick the right customer")),
  reason: z.string().trim().min(5, "Say why the customer is being changed (at least a few words)").max(500),
});

export async function changeInvoiceCustomer(form: FormData) {
  const user = await requireWrite("billing", "invoices");
  const invoiceId = Number(form.get("invoiceId"));
  const back = Number.isInteger(invoiceId) && invoiceId > 0 ? `/billing/invoices/${invoiceId}` : "/billing/invoices";
  let target: string;
  try {
    if (user.role !== "admin") throw new UserError("Only the owner can change an invoice's customer");
    const p = changeCustomerSchema.parse({ invoiceId: form.get("invoiceId"), customerId: form.get("customerId"), reason: form.get("reason") });
    const db = await getDb();
    const res = await db.transaction((tx) => applyCustomerChange(tx as Tx, { invoiceId: p.invoiceId, customerId: p.customerId, userId: user.id }));
    await audit(db, user.id, "change_customer", "sales_invoice", p.invoiceId, {
      number: res.number, from: res.from, to: res.to, reason: p.reason, ...(res.dueDate ? { dueDate: res.dueDate } : {}),
    });
    if (res.refill) await auditInvoiceRefills(db, user.id, p.invoiceId, res.refill.applied, res.refill.undo);
    revalidatePath("/billing", "layout");
    revalidatePath("/refills");
    target = withMsg(back, "ok", `${res.number} moved from ${res.from.name} to ${res.to.name}${res.dueDate ? `. Due date is now ${fmtDate(res.dueDate.to)}` : ""}`);
  } catch (e) {
    target = withMsg(Number.isInteger(invoiceId) && invoiceId > 0 ? `${back}?customer=1` : back, "err", errMsg(e));
  }
  redirect(target);
}
