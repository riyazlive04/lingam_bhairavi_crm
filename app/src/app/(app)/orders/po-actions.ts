"use server";
/**
 * v10 (client meeting 31 Dec 2026): customer PO check, order acceptance and linking order lines for What to buy.
 * Quotation won -> sales order -> Sales uploads the customer's PO and checks it against the order (the owner approves a
 * PO value that differs) -> the order acceptance goes to the customer -> the lines count in What to buy.
 * Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { items, salesOrderLines, salesOrders } from "@/db/schema";
import { getSession, requireWrite } from "@/lib/auth";
import { canCreateOrders, canRead, canWrite } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { queueEmail } from "@/lib/email";
import { publicError } from "@/lib/errors";
import { round2 } from "@/lib/format";
import { AttachmentError } from "@/lib/attachments";
import { OPEN_ORDER_STATUSES } from "@/lib/orders";
import { ACCEPTANCE_VIA, PO_CHECKS, acceptanceState, canCheckCustomerPo, isAcceptanceVia, poDiffers, poState } from "@/lib/order-acceptance";
import { alertOrderReadyToBuy } from "@/lib/order-alerts";
import { addOrderFile, countOrderFiles, deleteOrderFile } from "./_lib/files";
import { acceptanceEmailHtml, loadAcceptance } from "./_lib/acceptance";

class OrderPoError extends Error {}
const idSchema = z.coerce.number().int().positive();
const msg = (e: unknown, fallback = "Something went wrong. Please try again.") =>
  e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid input" : publicError(e, fallback, [OrderPoError, AttachmentError]);
const back = (orderId: number, key: "ok" | "err", text: string, hash = "po-acceptance") => `/orders/${orderId}?${key}=${encodeURIComponent(text)}#${hash}`;

async function commercialUser() {
  const user = await requireWrite("orders");
  if (!canCreateOrders(user.role)) throw new OrderPoError("Only Sales or the Owner can check the customer PO and send the order acceptance");
  return user;
}

/** Upload the PO copy and check the PO: the Owner, Sales or Accounts. */
async function poCheckUser() {
  const user = await getSession();
  if (!user) throw new OrderPoError("Not signed in");
  if (user.mustChangePassword) throw new OrderPoError("Set a new password first");
  if (!canRead(user, "orders") || !canCheckCustomerPo(user.role)) throw new OrderPoError("Only Sales, Accounts or the Owner can check the customer PO");
  return user;
}

async function loadOrder(orderId: number) {
  const db = await getDb();
  const [o] = await db.select().from(salesOrders).where(eq(salesOrders.id, orderId));
  if (!o) throw new OrderPoError("Order not found");
  return { db, o };
}

// ---------------------------------------------------------------- the customer's PO copy
export async function uploadOrderFile(fd: FormData): Promise<{ error?: string }> {
  try {
    const user = await poCheckUser();
    const id = idSchema.parse(fd.get("id"));
    const file = fd.get("file");
    if (!(file instanceof File)) throw new AttachmentError("Choose a file to add.");
    await addOrderFile(await getDb(), user.id, id, file.name, new Uint8Array(await file.arrayBuffer()));
    revalidatePath(`/orders/${id}`);
    return {};
  } catch (e) {
    return { error: msg(e, "The file could not be saved. Please try again.") };
  }
}

export async function removeOrderFile(fd: FormData) {
  const id = idSchema.parse(fd.get("id"));
  let target: string;
  try {
    const user = await poCheckUser();
    await deleteOrderFile(await getDb(), user, id, idSchema.parse(fd.get("fileId")));
    revalidatePath(`/orders/${id}`);
    target = back(id, "ok", "File removed");
  } catch (e) {
    target = back(id, "err", msg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- PO check
const checkSchema = z.object({
  orderId: idSchema,
  poValue: z.preprocess((v) => (typeof v === "string" ? v.replace(/[,₹\s]/g, "") : v),
    z.coerce.number({ message: "Enter the PO value" }).positive("Enter the PO value before GST, as on the customer's PO").max(1e11)),
  note: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(1000)),
});

/** Sales checks the customer's PO against the order. A PO value that differs needs a note and the owner's approval. */
export async function checkCustomerPo(fd: FormData) {
  const orderId = Number(fd.get("orderId")) || 0;
  let target: string;
  try {
    const user = await poCheckUser();
    const p = checkSchema.parse(Object.fromEntries(fd));
    const { db, o } = await loadOrder(p.orderId);
    if (!(OPEN_ORDER_STATUSES as readonly string[]).includes(o.status)) throw new OrderPoError(`This order is ${o.status}`);
    if (o.acceptanceSentAt) throw new OrderPoError("The order acceptance has already been sent for this order");
    if (!o.customerPoNumber) throw new OrderPoError("This order has no customer PO number");
    if ((await countOrderFiles(db, o.id)) === 0) throw new OrderPoError("Upload the customer's PO copy first");
    const missing = PO_CHECKS.filter((c) => fd.get(c.key) !== "on");
    if (missing.length) throw new OrderPoError(`Tick every check: ${missing.map((c) => c.label.toLowerCase()).join(", ")}`);
    const poValue = round2(p.poValue);
    const differs = poDiffers(poValue, Number(o.total));
    if (differs && !p.note) throw new OrderPoError("The PO value differs from the order. Write what differs, for the owner");
    const now = new Date();
    // the owner checking it approves it at once; a matching PO needs no approval
    const ownerOk = differs && user.role === "admin";
    await db.update(salesOrders).set({
      poValue, poCheckedBy: user.id, poCheckedAt: now, poCheckNote: p.note || null,
      poApprovedBy: ownerOk ? user.id : null, poApprovedAt: ownerOk ? now : null,
    }).where(eq(salesOrders.id, o.id));
    await audit(db, user.id, "po_checked", "sales_order", o.id, { poValue, orderValue: Number(o.total), differs, note: p.note || null, ownerApproved: ownerOk });
    revalidatePath(`/orders/${o.id}`);
    revalidatePath("/purchase-advisor");
    target = back(o.id, "ok", differs && !ownerOk
      ? "PO checked. The PO value differs from the order, so it now waits for the owner's approval"
      : "PO checked. You can send the order acceptance now");
  } catch (e) {
    target = back(orderId, "err", msg(e));
  }
  redirect(target);
}

/** The owner approves a PO value that differs from the order. */
export async function approvePoDifference(fd: FormData) {
  const orderId = Number(fd.get("orderId")) || 0;
  let target: string;
  try {
    const user = await requireWrite("orders");
    if (user.role !== "admin") throw new OrderPoError("Only the owner can approve a PO value that differs from the order");
    const { db, o } = await loadOrder(idSchema.parse(fd.get("orderId")));
    if (poState(o) !== "waiting_owner") throw new OrderPoError("This order is not waiting for approval");
    await db.update(salesOrders).set({ poApprovedBy: user.id, poApprovedAt: new Date() }).where(eq(salesOrders.id, o.id));
    await audit(db, user.id, "po_difference_approved", "sales_order", o.id, { poValue: Number(o.poValue), orderValue: Number(o.total) });
    revalidatePath(`/orders/${o.id}`);
    target = back(o.id, "ok", "PO difference approved. Sales can send the order acceptance now");
  } catch (e) {
    target = back(orderId, "err", msg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- order acceptance
async function readyOrder(orderId: number) {
  const { db, o } = await loadOrder(orderId);
  const st = acceptanceState(o);
  if (st === "blocked") throw new OrderPoError(poState(o) === "waiting_owner" ? "The PO value differs: the owner must approve it first" : "Check the customer's PO first");
  if (!(OPEN_ORDER_STATUSES as readonly string[]).includes(o.status) && st !== "sent") throw new OrderPoError(`This order is ${o.status}`);
  return { db, o, st };
}

const emailSchema = z.object({
  orderId: idSchema,
  to: z.string().trim().email("Enter a valid email address").max(200),
  cc: z.union([z.string().trim().email("Invalid CC address").max(200), z.literal("")]).nullish(),
  message: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().max(2000).optional()),
});

export async function emailOrderAcceptance(fd: FormData) {
  const orderId = Number(fd.get("orderId")) || 0;
  let target: string;
  try {
    const user = await commercialUser();
    const p = emailSchema.parse({ orderId: fd.get("orderId"), to: fd.get("to"), cc: fd.get("cc"), message: fd.get("message") });
    const { db, o } = await readyOrder(p.orderId);
    const a = (await loadAcceptance(db, o.id))!;
    await queueEmail(db, {
      to: p.to, cc: p.cc || undefined, subject: `Order acceptance ${o.number} against your PO ${o.customerPoNumber ?? ""} | ${a.company.name}`.slice(0, 250),
      html: acceptanceEmailHtml(a, p.message ?? null, user.name), entityType: "sales_order", entityId: o.id,
    });
    if (!o.acceptanceSentAt) {
      await db.update(salesOrders).set({ acceptanceSentAt: new Date(), acceptanceSentBy: user.id, acceptanceSentVia: "email" }).where(eq(salesOrders.id, o.id));
      await alertOrderReadyToBuy(db, o.id, user.name, "email");
    }
    await audit(db, user.id, "acceptance_sent", "sales_order", o.id, { via: "email", to: p.to, again: !!o.acceptanceSentAt });
    revalidatePath(`/orders/${o.id}`);
    revalidatePath("/purchase-advisor");
    revalidatePath("/emails");
    target = back(o.id, "ok", `Order acceptance emailed to ${p.to}. The order is now in What to buy`);
  } catch (e) {
    target = back(orderId, "err", msg(e));
  }
  redirect(target);
}

/** Sent another way (WhatsApp, by hand): recorded so the order goes to What to buy. */
export async function markAcceptanceSent(fd: FormData) {
  const orderId = Number(fd.get("orderId")) || 0;
  let target: string;
  try {
    const user = await commercialUser();
    const via = fd.get("via");
    if (!isAcceptanceVia(via) || via === "email") throw new OrderPoError("Choose how the order acceptance was sent");
    const { db, o, st } = await readyOrder(idSchema.parse(fd.get("orderId")));
    if (st === "sent") throw new OrderPoError("The order acceptance is already marked as sent");
    await db.update(salesOrders).set({ acceptanceSentAt: new Date(), acceptanceSentBy: user.id, acceptanceSentVia: via }).where(eq(salesOrders.id, o.id));
    await audit(db, user.id, "acceptance_sent", "sales_order", o.id, { via });
    await alertOrderReadyToBuy(db, o.id, user.name, ACCEPTANCE_VIA[via]);
    revalidatePath(`/orders/${o.id}`);
    revalidatePath("/purchase-advisor");
    target = back(o.id, "ok", `Order acceptance marked as sent (${ACCEPTANCE_VIA[via]}). The order is now in What to buy`);
  } catch (e) {
    target = back(orderId, "err", msg(e));
  }
  redirect(target);
}

// ---------------------------------------------------------------- What to buy: link a free-text order line
async function linkUser() {
  const user = await getSession();
  if (!user) throw new OrderPoError("Not signed in");
  if (user.mustChangePassword) throw new OrderPoError("Set a new password first");
  if (!canWrite(user, "orders") && !canWrite(user, "advisor")) throw new OrderPoError("You do not have permission for this action");
  return user;
}
const toAdvisor = (key: "ok" | "err", text: string) => `/purchase-advisor?${key}=${encodeURIComponent(text)}#to-link`;

/** Links an order line typed as free text to an item, so What to buy can plan it. `item` is "CODE · Name" from the picker. */
export async function linkOrderLineItem(fd: FormData) {
  let target: string;
  try {
    const user = await linkUser();
    const lineId = idSchema.parse(fd.get("lineId"));
    const text = String(fd.get("item") ?? "").trim();
    const code = text.split(" · ")[0]?.trim();
    if (!code) throw new OrderPoError("Pick the item from the list");
    const db = await getDb();
    const [it] = await db.select({ id: items.id, name: items.name }).from(items).where(and(sql`upper(${items.code}) = ${code.toUpperCase()}`, eq(items.active, true)));
    if (!it) throw new OrderPoError("Pick the item from the list (type its code or name and choose a suggestion)");
    const [l] = await db.update(salesOrderLines).set({ itemId: it.id }).where(and(eq(salesOrderLines.id, lineId), isNull(salesOrderLines.itemId)))
      .returning({ id: salesOrderLines.id, orderId: salesOrderLines.orderId, description: salesOrderLines.description });
    if (!l) throw new OrderPoError("That line is already linked or no longer exists");
    await audit(db, user.id, "update", "sales_order_line", l.id, { orderId: l.orderId, itemId: it.id, linkedFor: "what_to_buy" });
    revalidatePath("/purchase-advisor");
    revalidatePath(`/orders/${l.orderId}`);
    target = toAdvisor("ok", `Linked to ${it.name}`);
  } catch (e) {
    target = toAdvisor("err", msg(e));
  }
  redirect(target);
}

/** A service line (installation, testing, transport): nothing to buy, so What to buy stops listing it. */
export async function markLineNoPurchase(fd: FormData) {
  let target: string;
  try {
    const user = await linkUser();
    const lineId = idSchema.parse(fd.get("lineId"));
    const db = await getDb();
    const [l] = await db.update(salesOrderLines).set({ noPurchase: true }).where(and(eq(salesOrderLines.id, lineId), isNull(salesOrderLines.itemId)))
      .returning({ id: salesOrderLines.id, orderId: salesOrderLines.orderId });
    if (!l) throw new OrderPoError("That line is already linked or no longer exists");
    await audit(db, user.id, "update", "sales_order_line", l.id, { orderId: l.orderId, noPurchase: true });
    revalidatePath("/purchase-advisor");
    target = toAdvisor("ok", "Marked as a service line: nothing to buy");
  } catch (e) {
    target = toAdvisor("err", msg(e));
  }
  redirect(target);
}
