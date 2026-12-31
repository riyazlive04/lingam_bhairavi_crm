/** v10: the customer's PO copy (and other documents) on a sales order: checks, storage and audit. Maintainer: Sirah Digital. */
import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { salesOrderFiles, salesOrders, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import type { Role } from "@/lib/constants";
import { AttachmentError, checkUpload, cleanFileName } from "@/lib/attachments";

export const ORDER_FILES_PER_ORDER = 10;

export type OrderFileRow = { id: number; name: string; mime: string; size: number; createdAt: Date; by: string | null };

/** Metadata only: never selects the bytes. */
export function listOrderFiles(db: DB, orderId: number): Promise<OrderFileRow[]> {
  return db.select({ id: salesOrderFiles.id, name: salesOrderFiles.name, mime: salesOrderFiles.mime, size: salesOrderFiles.size, createdAt: salesOrderFiles.createdAt, by: users.name })
    .from(salesOrderFiles).leftJoin(users, eq(users.id, salesOrderFiles.uploadedBy))
    .where(eq(salesOrderFiles.orderId, orderId)).orderBy(asc(salesOrderFiles.id));
}

export async function countOrderFiles(db: DB, orderId: number): Promise<number> {
  const [{ n }] = await db.select({ n: count() }).from(salesOrderFiles).where(eq(salesOrderFiles.orderId, orderId));
  return Number(n);
}

/** Once the order acceptance is sent the PO copy is evidence: only the owner can remove it then. */
export function canRemoveOrderFiles(acceptanceSent: boolean, role: Role): boolean {
  return !acceptanceSent || role === "admin";
}

export async function addOrderFile(db: DB, userId: number, orderId: number, fileName: string, bytes: Uint8Array): Promise<number> {
  const mime = checkUpload(bytes);
  const [o] = await db.select({ id: salesOrders.id }).from(salesOrders).where(eq(salesOrders.id, orderId));
  if (!o) throw new AttachmentError("Order not found.");
  if ((await countOrderFiles(db, orderId)) >= ORDER_FILES_PER_ORDER) throw new AttachmentError(`An order can hold ${ORDER_FILES_PER_ORDER} files. Remove one first.`);
  const name = cleanFileName(fileName);
  const [row] = await db.insert(salesOrderFiles)
    .values({ orderId, name, mime, size: bytes.length, data: Buffer.from(bytes), uploadedBy: userId })
    .returning({ id: salesOrderFiles.id });
  await audit(db, userId, "create", "sales_order_file", row.id, { orderId, name, mime, size: bytes.length });
  return row.id;
}

export async function deleteOrderFile(db: DB, user: { id: number; role: Role }, orderId: number, fileId: number): Promise<void> {
  const [f] = await db.select({ id: salesOrderFiles.id, name: salesOrderFiles.name, sent: salesOrders.acceptanceSentAt })
    .from(salesOrderFiles).innerJoin(salesOrders, eq(salesOrders.id, salesOrderFiles.orderId))
    .where(and(eq(salesOrderFiles.id, fileId), eq(salesOrderFiles.orderId, orderId)));
  if (!f) throw new AttachmentError("File not found.");
  if (!canRemoveOrderFiles(!!f.sent, user.role)) throw new AttachmentError("The order acceptance has been sent. Only the owner can remove the PO copy now.");
  await db.delete(salesOrderFiles).where(eq(salesOrderFiles.id, fileId));
  await audit(db, user.id, "delete", "sales_order_file", fileId, { orderId, name: f.name });
}

export async function readOrderFile(db: DB, orderId: number, fileId: number) {
  const [f] = await db.select({ name: salesOrderFiles.name, mime: salesOrderFiles.mime, data: salesOrderFiles.data })
    .from(salesOrderFiles).where(and(eq(salesOrderFiles.id, fileId), eq(salesOrderFiles.orderId, orderId)));
  return f ?? null;
}
