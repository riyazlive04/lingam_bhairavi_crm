/** Bill and receipt photos on an expense voucher: access rules, storage and audit. Maintainer: Sirah Digital. */
import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { expenseFiles, expenses, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import type { Role } from "@/lib/constants";
import { canApproveExpenses } from "@/lib/rbac";
import { AttachmentError, checkUpload, cleanFileName, type AttachmentRow } from "@/lib/attachments";

export const EXPENSE_FILES_PER_VOUCHER = 5;

type Who = { id: number; role: Role };
type Voucher = { userId: number | null; status: string };

/** Same rule as the voucher page: approvers, or the person who entered it. */
export const canViewVoucherFiles = (u: Who, e: Voucher) => canApproveExpenses(u.role) || e.userId === u.id;
/** Same rule as editing the voucher: awaiting approval, and its owner or the admin. */
export const canChangeVoucherFiles = (u: Who, e: Voucher) => e.status === "pending" && (e.userId === u.id || u.role === "admin");

async function voucher(db: DB, expenseId: number) {
  const [e] = await db.select({ userId: expenses.userId, status: expenses.status, voucherNo: expenses.voucherNo }).from(expenses).where(eq(expenses.id, expenseId));
  if (!e) throw new AttachmentError("Voucher not found.");
  return e;
}

/** Metadata only: never selects the bytes. */
export function listExpenseFiles(db: DB, expenseId: number): Promise<AttachmentRow[]> {
  return db.select({ id: expenseFiles.id, name: expenseFiles.name, mime: expenseFiles.mime, size: expenseFiles.size, createdAt: expenseFiles.createdAt, by: users.name })
    .from(expenseFiles).leftJoin(users, eq(users.id, expenseFiles.uploadedBy))
    .where(eq(expenseFiles.expenseId, expenseId)).orderBy(asc(expenseFiles.id));
}

export async function addExpenseFile(db: DB, user: Who, expenseId: number, fileName: string, bytes: Uint8Array): Promise<number> {
  const mime = checkUpload(bytes);
  const e = await voucher(db, expenseId);
  if (!canChangeVoucherFiles(user, e)) throw new AttachmentError("Photos can be added only to your own voucher while it awaits approval.");
  const [{ n }] = await db.select({ n: count() }).from(expenseFiles).where(eq(expenseFiles.expenseId, expenseId));
  if (n >= EXPENSE_FILES_PER_VOUCHER) throw new AttachmentError(`A voucher can hold ${EXPENSE_FILES_PER_VOUCHER} files. Remove one first.`);
  const name = cleanFileName(fileName);
  const [row] = await db.insert(expenseFiles)
    .values({ expenseId, name, mime, size: bytes.length, data: Buffer.from(bytes), uploadedBy: user.id })
    .returning({ id: expenseFiles.id });
  await audit(db, user.id, "create", "expense_file", row.id, { expenseId, voucherNo: e.voucherNo, name, mime, size: bytes.length });
  return row.id;
}

export async function deleteExpenseFile(db: DB, user: Who, expenseId: number, fileId: number): Promise<void> {
  const e = await voucher(db, expenseId);
  if (!canChangeVoucherFiles(user, e)) throw new AttachmentError("Photos can be removed only from your own voucher while it awaits approval.");
  const [f] = await db.select({ name: expenseFiles.name }).from(expenseFiles).where(and(eq(expenseFiles.id, fileId), eq(expenseFiles.expenseId, expenseId)));
  if (!f) throw new AttachmentError("File not found.");
  await db.delete(expenseFiles).where(eq(expenseFiles.id, fileId));
  await audit(db, user.id, "delete", "expense_file", fileId, { expenseId, voucherNo: e.voucherNo, name: f.name });
}

/** Null when the file does not exist on this voucher or the user may not see the voucher. */
export async function readExpenseFile(db: DB, user: Who, expenseId: number, fileId: number) {
  const [f] = await db.select({ name: expenseFiles.name, mime: expenseFiles.mime, data: expenseFiles.data, userId: expenses.userId, status: expenses.status })
    .from(expenseFiles).innerJoin(expenses, eq(expenses.id, expenseFiles.expenseId))
    .where(and(eq(expenseFiles.id, fileId), eq(expenseFiles.expenseId, expenseId)));
  return f && canViewVoucherFiles(user, f) ? f : null;
}
