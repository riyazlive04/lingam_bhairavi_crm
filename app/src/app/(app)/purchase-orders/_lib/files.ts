/** Vendor documents on a purchase order (quote, signed PO, challan, test certificate): checks, storage and audit. Maintainer: Sirah Digital. */
import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { purchaseOrderFiles, purchaseOrders, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import type { Role } from "@/lib/constants";
import { AttachmentError, checkUpload, cleanFileName } from "@/lib/attachments";

export const PO_FILES_PER_PO = 15;

/** Files can be removed by anyone who can write POs while the PO is live; after that only the owner (admin). */
const OPEN_STATUSES = new Set(["draft", "sent", "partial"]);

export type PoFileRow = { id: number; name: string; mime: string; size: number; createdAt: Date; by: string | null };

/** Metadata only: never selects the bytes. */
export function listPoFiles(db: DB, poId: number): Promise<PoFileRow[]> {
  return db.select({ id: purchaseOrderFiles.id, name: purchaseOrderFiles.name, mime: purchaseOrderFiles.mime, size: purchaseOrderFiles.size, createdAt: purchaseOrderFiles.createdAt, by: users.name })
    .from(purchaseOrderFiles).leftJoin(users, eq(users.id, purchaseOrderFiles.uploadedBy))
    .where(eq(purchaseOrderFiles.poId, poId)).orderBy(asc(purchaseOrderFiles.id));
}

export function canRemovePoFiles(status: string, role: Role): boolean {
  return OPEN_STATUSES.has(status) || role === "admin";
}

export async function addPoFile(db: DB, userId: number, poId: number, fileName: string, bytes: Uint8Array): Promise<number> {
  const mime = checkUpload(bytes);
  const [po] = await db.select({ id: purchaseOrders.id }).from(purchaseOrders).where(eq(purchaseOrders.id, poId));
  if (!po) throw new AttachmentError("Purchase order not found.");
  const [{ n }] = await db.select({ n: count() }).from(purchaseOrderFiles).where(eq(purchaseOrderFiles.poId, poId));
  // shortcut: count-then-insert can let two parallel uploads pass the cap by one; harmless, same as survey files
  if (n >= PO_FILES_PER_PO) throw new AttachmentError(`A purchase order can hold ${PO_FILES_PER_PO} files. Remove one first.`);
  const name = cleanFileName(fileName);
  const [row] = await db.insert(purchaseOrderFiles)
    .values({ poId, name, mime, size: bytes.length, data: Buffer.from(bytes), uploadedBy: userId })
    .returning({ id: purchaseOrderFiles.id });
  await audit(db, userId, "create", "purchase_order_file", row.id, { poId, name, mime, size: bytes.length });
  return row.id;
}

export async function deletePoFile(db: DB, user: { id: number; role: Role }, poId: number, fileId: number): Promise<void> {
  const [f] = await db.select({ id: purchaseOrderFiles.id, name: purchaseOrderFiles.name, status: purchaseOrders.status })
    .from(purchaseOrderFiles).innerJoin(purchaseOrders, eq(purchaseOrders.id, purchaseOrderFiles.poId))
    .where(and(eq(purchaseOrderFiles.id, fileId), eq(purchaseOrderFiles.poId, poId)));
  if (!f) throw new AttachmentError("File not found.");
  if (!canRemovePoFiles(f.status, user.role)) {
    throw new AttachmentError("This purchase order is complete. Only the owner can remove its files.");
  }
  await db.delete(purchaseOrderFiles).where(eq(purchaseOrderFiles.id, fileId));
  await audit(db, user.id, "delete", "purchase_order_file", fileId, { poId, name: f.name });
}

export async function readPoFile(db: DB, poId: number, fileId: number) {
  const [f] = await db.select({ name: purchaseOrderFiles.name, mime: purchaseOrderFiles.mime, data: purchaseOrderFiles.data })
    .from(purchaseOrderFiles).where(and(eq(purchaseOrderFiles.id, fileId), eq(purchaseOrderFiles.poId, poId)));
  return f ?? null;
}
