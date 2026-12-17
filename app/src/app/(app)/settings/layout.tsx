import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { RouteTabs } from "@/components/patterns";
import { canOpen } from "@/lib/rbac";

const SECTIONS = [
  { label: <span data-help="settings-tab-company">Company and pricing</span>, href: "/settings" },
  { label: <span data-help="settings-tab-price-controls">Price controls</span>, href: "/settings/price-controls" },
  { label: <span data-help="settings-tab-documents">Documents</span>, href: "/settings/documents" },
  { label: <span data-help="settings-tab-customers">Customers and credit</span>, href: "/settings/customers" },
  { label: <span data-help="settings-tab-imports">Imports</span>, href: "/settings/imports" },
  { label: <span data-help="settings-tab-users">Users</span>, href: "/settings/users" },
  { label: <span data-help="settings-tab-system">System</span>, href: "/settings/system" },
  { label: <span data-help="settings-tab-audit">Audit log</span>, href: "/settings/audit" },
];

/** Settings header (the one h1 for every settings route) and the section tabs. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("settings");
  // v8: only the sections (areas) this person may open
  const items = SECTIONS.filter((x) => canOpen(user, x.href));
  return (
    <div className="max-w-5xl">
      <PageHeader title="Settings" subtitle="Company details, pricing rules, users and system health. Owner and admin only." />
      <RouteTabs label="Settings sections" items={items} className="mb-4" />
      {children}
    </div>
  );
}
