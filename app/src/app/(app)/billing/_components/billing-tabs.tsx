import { Tabs } from "@/components/patterns";
import { getSession } from "@/lib/auth";
import { canOpen } from "@/lib/rbac";

const TABS = [
  { id: "overview", href: "/billing", label: "Overview" },
  { id: "invoices", href: "/billing/invoices", label: "Invoices" },
  { id: "proformas", href: "/billing/proformas", label: "Proformas" },
  { id: "receivables", href: "/billing/receivables", label: "Receivables" },
  { id: "payables", href: "/billing/payables", label: "Payables" },
  { id: "payments", href: "/billing/payments", label: "Payments" },
  { id: "advances", href: "/billing/advances", label: "Advances" },
  { id: "gst", href: "/billing/gst-reports", label: "GST reports" },
] as const;

export type BillingSection = (typeof TABS)[number]["id"];

/**
 * Billing section tabs (separate routes) on the shared kit Tabs. Pass it to the ListPage `tabs` slot (or under PageHeader on the overview).
 * v8: only the sections (areas) this person may open are shown.
 */
export async function BillingTabs({ active }: { active: BillingSection }) {
  const user = await getSession();
  const tabs = TABS.filter((t) => canOpen(user, t.href));
  return <Tabs label="Billing sections" active={active} items={tabs.map((t) => ({ id: t.id, label: <span data-help={`billing-tab-${t.id}`}>{t.label}</span>, href: t.href }))} />;
}
