import "server-only";
import type { CompanyKey } from "@/lib/companies";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { projects } from "@/db/schema";
import { EXPENSE_CATEGORIES } from "@/lib/constants";

export const categoryLabel = (k: string) => EXPENSE_CATEGORIES[k as keyof typeof EXPENSE_CATEGORIES] ?? k;

/** Projects offered on the expense form: those still running (planning, active, on hold). Completed and closed ones are left out of the list. */
export function bookableProjects(db: DB, company?: CompanyKey) {
  return db
    .select({ id: projects.id, code: projects.code, name: projects.name })
    .from(projects)
    .where(and(inArray(projects.status, ["planning", "active", "on_hold"]), company ? eq(projects.company, company) : undefined))
    .orderBy(asc(projects.code));
}

/** First / last day bounds for a 'YYYY-MM' month; null when invalid. */
export function monthBounds(month: string | undefined) {
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: `${month}-01`, toExcl: `${next}-01` };
}
