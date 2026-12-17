/**
 * Role dashboards (/dashboard/role): which focused view each person sees and which they may switch to.
 * Edge-safe and pure, so it is unit-tested. Maintainer: Sirah Digital.
 */
import type { Role } from "./constants";
import { canRead, canReadArea, canReadTechBoq, canSeeSellingValues, roleOf, type Who } from "./rbac";

export type DashboardView = "accounts" | "sales" | "engineer";

export const DASHBOARD_VIEWS: { key: DashboardView; label: string; title: string }[] = [
  { key: "accounts", label: "Accounts", title: "Accounts dashboard" },
  { key: "sales", label: "Sales", title: "Sales dashboard" },
  { key: "engineer", label: "Site engineer", title: "Site engineer's dashboard" },
];

export const DASHBOARD_PATH = "/dashboard/role";

/** The view a role opens by default (null = no focused dashboard for this role yet). */
export function defaultViewFor(role: Role | undefined): DashboardView | null {
  switch (role) {
    case "accounts": return "accounts";
    case "sales": case "operations": case "coordinator": case "admin": return "sales";
    case "engineer": return "engineer";
    default: return null;
  }
}

/**
 * Views this person may open, after their per-user access. Accounts needs billing; Sales needs leads or quotations
 * and selling values; the site engineer's view is for engineers (their own work) and the admin (the whole team).
 * v8: none at all when the Role dashboards area is off, and each view needs at least one of its areas.
 */
export function viewsFor(who: Who): DashboardView[] {
  const role = roleOf(who);
  if (!role || !canReadArea(who, "dashboard", "roleDashboards")) return [];
  const out: DashboardView[] = [];
  const billing = (["invoices", "receivables", "payments"] as const).some((a) => canReadArea(who, "billing", a));
  if (billing) out.push("accounts");
  if (canSeeSellingValues(role) && (canRead(who, "leads") || canReadArea(who, "quotations", "quotations"))) out.push("sales");
  const surveys = canReadArea(who, "surveys", "visits") || canReadArea(who, "surveys", "surveys");
  if ((role === "engineer" || role === "admin") && (surveys || canReadTechBoq(who) || canRead(who, "projects"))) out.push("engineer");
  return out;
}

/** The view to show for a ?view= value: the asked one when allowed, else the role's default, else the first allowed. */
export function pickView(who: Who, asked: string | undefined): DashboardView | null {
  const allowed = viewsFor(who);
  if (asked && (allowed as string[]).includes(asked)) return asked as DashboardView;
  const d = defaultViewFor(roleOf(who));
  if (d && allowed.includes(d)) return d;
  return allowed[0] ?? null;
}

/** Label of the home page button that opens the dashboard. */
export const dashboardButtonLabel = (role: Role | undefined) => (role === "admin" ? "Team dashboards" : "My dashboard");

/** won / (won + lost) as a percentage, null when nothing was decided. */
export function conversionPct(won: number, lost: number): number | null {
  const d = won + lost;
  return d > 0 ? (won / d) * 100 : null;
}
