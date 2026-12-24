/**
 * v5 audit diffs on screen: AuditChangeList renders audit_log.changes ("Discount pct: 2 → 4"), RecordHistory is a
 * self-loading "Change history" card for one record. Cost fields are dropped for roles without buying-cost access.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { History } from "lucide-react";
import type { DB } from "@/db";
import { auditLog, users } from "@/db/schema";
import { PERSON_FIELDS, changeValue, fieldLabel, parseChanges, readableChanges, visibleChanges, type AuditChanges } from "@/lib/audit-diff";
import { fmtDateTime } from "@/lib/format";
import { SectionCard, StatusTimeline } from "@/components/patterns";

export function AuditChangeList({ changes }: { changes: AuditChanges | null }) {
  if (!changes) return null;
  return (
    <ul className="space-y-0.5 text-caption">
      {Object.entries(changes).map(([k, [b, a]]) => (
        <li key={k} className="break-words">
          <span className="font-medium text-ink">{fieldLabel(k)}</span>{": "}
          <span className="text-ink-soft line-through decoration-ink-faint">{changeValue(b)}</span>
          <span className="text-ink-faint" aria-label="changed to"> → </span>
          <span className="text-ink">{changeValue(a)}</span>
        </li>
      ))}
    </ul>
  );
}

const ACTION_LABEL: Record<string, string> = { create: "Created", update: "Updated", delete: "Deleted", email: "Emailed", post: "Posted", approve: "Approved", reject: "Rejected" };

/** Latest audit entries that carry a field diff for one record. Renders nothing when there are none. */
export async function RecordHistory({ db, entityType, entityId, showCost, limit = 20 }: {
  db: DB; entityType: string; entityId: number; showCost: boolean; limit?: number;
}) {
  const rows = await db.select({ id: auditLog.id, at: auditLog.at, action: auditLog.action, changes: auditLog.changes, userName: users.name })
    .from(auditLog).leftJoin(users, eq(users.id, auditLog.userId))
    .where(and(eq(auditLog.entityType, entityType), eq(auditLog.entityId, entityId)))
    .orderBy(desc(auditLog.at), desc(auditLog.id)).limit(200);
  const items = rows
    .map((r) => ({ ...r, diff: visibleChanges(parseChanges(r.changes), showCost) }))
    .filter((r) => r.diff)
    .slice(0, limit);
  if (!items.length) return null;
  // names for person fields (Owner, Lead of, Salesperson) instead of user ids
  const ids = [...new Set(items.flatMap((r) => Object.entries(r.diff!).filter(([k]) => PERSON_FIELDS[k]).flatMap(([, pair]) => pair)).filter((v): v is number => typeof v === "number"))];
  const names = new Map(ids.length ? (await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids))).map((u) => [u.id, u.name]) : []);
  return (
    <SectionCard title="Change history" icon={History} count={items.length} description="Who changed what, with the old and new values.">
      <StatusTimeline items={items.map((r) => ({
        id: r.id,
        title: ACTION_LABEL[r.action] ?? r.action,
        at: fmtDateTime(r.at),
        by: r.userName ?? "System",
        semantic: "info" as const,
        body: <AuditChangeList changes={readableChanges(r.diff, names)} />,
      }))} />
    </SectionCard>
  );
}
