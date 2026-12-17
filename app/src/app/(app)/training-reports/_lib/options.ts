import "server-only";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, salesOrders } from "@/db/schema";
import type { CompanyKey } from "@/lib/companies";

/** Customers and recent orders (with customer PO) offered on the training report form. */
export async function reportFormOptions(db: DB, company: CompanyKey, keepOrderId?: number | null) {
  const [custs, orders] = await Promise.all([
    db.select({ id: customers.id, name: customers.name }).from(customers).where(eq(customers.active, true)).orderBy(asc(customers.name)),
    db.select({ id: salesOrders.id, number: salesOrders.number, customerName: customers.name, customerPo: salesOrders.customerPoNumber })
      .from(salesOrders).innerJoin(customers, eq(customers.id, salesOrders.customerId))
      .where(and(ne(salesOrders.status, "cancelled"), eq(salesOrders.company, company))).orderBy(desc(salesOrders.id)).limit(400),
  ]);
  if (keepOrderId && !orders.some((o) => o.id === keepOrderId)) {
    const [o] = await db.select({ id: salesOrders.id, number: salesOrders.number, customerName: customers.name, customerPo: salesOrders.customerPoNumber })
      .from(salesOrders).innerJoin(customers, eq(customers.id, salesOrders.customerId)).where(eq(salesOrders.id, keepOrderId));
    if (o) orders.unshift(o);
  }
  return { customers: custs, orders };
}
