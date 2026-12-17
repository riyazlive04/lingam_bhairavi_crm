import { requireUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { MODULE_LABELS, MODULES, effectiveAccess } from "@/lib/rbac";
import { Badge, Flash, PageHeader } from "@/components/ui";
import { SectionCard } from "@/components/patterns";
import { PasswordForm } from "./_components/password-form";

export const metadata = { title: "My account" };

/** v6: anyone can change their own password here, and see what their access covers. */
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rows = MODULES.map((m) => ({ m, ...effectiveAccess(user, m) })).filter((r) => r.read);
  return (
    <>
      <PageHeader title="My account" subtitle={`${user.name} · ${user.email} · ${ROLES[user.role]}`} />
      <div className="space-y-8">
        <Flash ok={sp.ok} err={sp.err} />
        <SectionCard title="Change password" description="Changing it signs your account out on every other device.">
          <div className="max-w-sm"><PasswordForm /></div>
        </SectionCard>
        <SectionCard title="What you can open" description="Set by the owner in Settings > Users. Ask them if you need more.">
          <ul className="flex flex-wrap gap-2">
            {rows.map((r) => (
              <li key={r.m}><Badge tone={r.write ? "green" : "gray"}>{MODULE_LABELS[r.m]}{r.write ? "" : " (view only)"}</Badge></li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </>
  );
}
