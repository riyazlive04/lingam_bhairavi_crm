import "server-only";
import type { DB } from "@/db";
import { auditLog } from "@/db/schema";
import type { AuditChanges } from "./audit-diff";

/**
 * Append-only audit trail. Never throws (audit must not break business actions).
 * v5: `changes` holds field-level before/after values ({ field: [before, after] }, see diffFields in ./audit-diff);
 * an empty object is stored as null.
 */
export async function audit(db: DB, userId: number | null, action: string, entityType: string, entityId: number | null, details?: unknown, changes?: AuditChanges | null) {
  try {
    const c = changes && Object.keys(changes).length ? changes : null;
    await db.insert(auditLog).values({ userId, action, entityType, entityId, details: (details ?? null) as never, changes: c as never });
  } catch (e) {
    console.error("audit failed", e);
  }
}
