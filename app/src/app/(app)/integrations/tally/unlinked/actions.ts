"use server";
/** Link a sales invoice brought in from Tally to a CRM sales order (the Unlinked page). Maintainer: Sirah Digital. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { salesInvoices, salesOrders } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publicError } from "@/lib/errors";
import { canWrite } from "@/lib/rbac";
import { tieLinesToOrder } from "@/lib/tally/pull/sales";

const PAGE = "/integrations/tally/unlinked";
class UserError extends Error {}

const linkSchema = z.object({
  invoiceId: z.coerce.number().int().positive("Invalid invoice"),
  orderId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number({ message: "Choose an order" }).int().positive("Choose an order")),
});

/** Sets the invoice's order (and the order's project when the invoice has none) and ties its item lines to the order lines. */
export async function linkTallyInvoiceAction(form: FormData) {
  const user = await getSession();
  if (!user || (!canWrite(user.role, "integrations") && !canWrite(user.role, "billing"))) throw new Error("You do not have permission for this action");
  let target: string;
  try {
    const d = linkSchema.parse(Object.fromEntries(form));
    const db = await getDb();
    const res = await db.transaction(async (tx) => {
      const [inv] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, d.invoiceId)).for("update");
      if (!inv) throw new UserError("Invoice not found");
      if (inv.source !== "tally") throw new UserError("Only invoices brought in from Tally are linked here");
      if (inv.status === "cancelled") throw new UserError(`Invoice ${inv.number} is cancelled`);
      if (inv.orderId) throw new UserError(`Invoice ${inv.number} is already linked to an order`);
      const [o] = await tx.select().from(salesOrders).where(eq(salesOrders.id, d.orderId));
      if (!o) throw new UserError("Order not found");
      if (o.customerId !== inv.customerId) throw new UserError("That order belongs to a different customer");
      if (o.status === "cancelled") throw new UserError(`Order ${o.number} is cancelled`);
      const projectId = inv.projectId ?? o.projectId;
      await tx.update(salesInvoices).set({ orderId: o.id, projectId }).where(eq(salesInvoices.id, inv.id));
      const tied = await tieLinesToOrder(tx, inv.id, o.id);
      return { number: inv.number, orderNumber: o.number, projectId, tied };
    });
    await audit(db, user.id, "update", "sales_invoice", d.invoiceId, {
      orderId: d.orderId, order: res.orderNumber, projectId: res.projectId, linesTied: res.tied, via: "Tally invoices not linked to an order",
    });
    revalidatePath(PAGE);
    revalidatePath("/billing/invoices");
    revalidatePath(`/billing/invoices/${d.invoiceId}`);
    revalidatePath(`/orders/${d.orderId}`);
    target = `${PAGE}?ok=${encodeURIComponent(`Invoice ${res.number} linked to order ${res.orderNumber}`)}`;
  } catch (e) {
    target = `${PAGE}?err=${encodeURIComponent(publicError(e, undefined, [UserError]))}`;
  }
  redirect(target);
}
