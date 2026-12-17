import { and, eq, inArray, isNull, ne, or, type SQL } from "drizzle-orm";
import { alerts } from "@/db/schema";
import type { Role } from "@/lib/constants";

/**
 * Which alerts a user may see/act on: admin = all; others = their role, assigned to them, or unassigned.
 * v6 (REQ-093): the site engineer does not get extinguisher refill alerts (Sales books those visits).
 */
export function alertScope(user: { id: number; role: Role }): SQL | undefined {
  if (user.role === "admin") return undefined;
  const mine = or(inArray(alerts.assignedRole, [user.role]), eq(alerts.assignedUserId, user.id), isNull(alerts.assignedRole));
  return user.role === "engineer" ? and(mine, ne(alerts.agent, "refill_due")) : mine;
}

export function canActOnAlert(user: { id: number; role: Role }, a: { assignedRole: string | null; assignedUserId: number | null }): boolean {
  return user.role === "admin" || a.assignedRole == null || a.assignedRole === user.role || a.assignedUserId === user.id;
}
