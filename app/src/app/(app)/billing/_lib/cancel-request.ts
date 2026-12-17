import "server-only";
import { and, desc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { auditLog, users } from "@/db/schema";
import { invoiceCancelKey, ownerApprovalOpen } from "@/lib/owner-approvals";

export type CancelRequest = { userId: number | null; userName: string | null; reason: string; at: Date };

/** The latest cancellation request still waiting for this invoice (its reason and who asked), if any. */
export async function pendingCancelRequest(db: DB, invoiceId: number): Promise<CancelRequest | null> {
  if (!(await ownerApprovalOpen(db, invoiceCancelKey(invoiceId)))) return null;
  const [row] = await db.select({ userId: auditLog.userId, details: auditLog.details, at: auditLog.at, name: users.name })
    .from(auditLog).leftJoin(users, eq(users.id, auditLog.userId))
    .where(and(eq(auditLog.entityType, "sales_invoice"), eq(auditLog.entityId, invoiceId), eq(auditLog.action, "cancel_request")))
    .orderBy(desc(auditLog.id)).limit(1);
  if (!row) return null;
  const d = (row.details ?? {}) as { reason?: string };
  return { userId: row.userId, userName: row.name, reason: d.reason ?? "", at: row.at };
}

