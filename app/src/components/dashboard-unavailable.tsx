/**
 * "Dashboard not available" (client, 2 Jan 2027): shown on Home and on My dashboard to roles whose dashboards are not
 * switched on (DASHBOARD_ROLES in lib/role-dashboard-views.ts). The menu and every other screen work as before.
 * Server component. Maintainer: Sirah Digital.
 */
import { LayoutDashboard } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { ROLES, type Role } from "@/lib/constants";

export function DashboardUnavailable({ name, role }: { name: string; role: Role }) {
  const first = name.trim().split(/\s+/)[0] || name;
  return (
    <div className="space-y-6" data-help="dashboard-unavailable">
      <div>
        <p className="text-overline uppercase text-ink-soft">{ROLES[role] ?? role}</p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">Welcome, {first}</h1>
      </div>
      <EmptyState icon={LayoutDashboard} title="Dashboard not available">
        Your dashboard is not switched on yet. Use the menu to open your work: everything else works as usual.
      </EmptyState>
    </div>
  );
}
