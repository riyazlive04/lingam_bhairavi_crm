import { and, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alerts } from "@/db/schema";
import type { Role } from "@/lib/constants";

/**
 * v10 (client, 26 Dec 2026): pages the site engineer no longer has (AMC contracts and visits, training reports, the
 * item and price master, stock and the rest of Buy). Alerts that link there are not his, even when assigned to him.
 */
export const ENGINEER_HIDDEN_ALERT_LINKS = ["/amc", "/training-reports", "/items", "/stock", "/purchase-orders", "/purchases", "/purchase-advisor", "/vendors"] as const;

/** SQL: the alert's link is not one of the given pages (or anything under them). A missing link passes. */
function linkNotUnder(prefixes: readonly string[]): SQL {
  const conds = prefixes.map((p) => sql`(coalesce(${alerts.link}, '') = ${p} or coalesce(${alerts.link}, '') like ${p + "/%"} or coalesce(${alerts.link}, '') like ${p + "?%"})`);
  return sql`not (${sql.join(conds, sql` or `)})`;
}

/**
 * Which alerts a user may see/act on: admin = all; others = their role, assigned to them, or for everyone.
 * A personal alert (no role, one person: a team task, a decision note) is only that person's.
 * v6 (REQ-093): the site engineer does not get extinguisher refill alerts (Sales books those visits).
 * v10: nor AMC contract and visit alerts, nor alerts about items, stock or buying (ENGINEER_HIDDEN_ALERT_LINKS).
 */
export function alertScope(user: { id: number; role: Role }): SQL | undefined {
  if (user.role === "admin") return undefined;
  const mine = or(inArray(alerts.assignedRole, [user.role]), eq(alerts.assignedUserId, user.id), and(isNull(alerts.assignedRole), isNull(alerts.assignedUserId)));
  return user.role === "engineer"
    ? and(mine, ne(alerts.agent, "refill_due"), sql`coalesce(${alerts.entityType}, '') <> 'amc_contract'`, linkNotUnder(ENGINEER_HIDDEN_ALERT_LINKS))
    : mine;
}

export function canActOnAlert(user: { id: number; role: Role }, a: { assignedRole: string | null; assignedUserId: number | null }): boolean {
  return user.role === "admin" || a.assignedRole === user.role || a.assignedUserId === user.id || (a.assignedRole == null && a.assignedUserId == null);
}
