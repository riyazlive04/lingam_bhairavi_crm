import { Suspense } from "react";
import { and, count, eq, inArray, isNull, or } from "drizzle-orm";
import { AppShell } from "@/components/app-shell";
import { StartupDigest } from "@/components/startup-digest";
import { requireUser } from "@/lib/auth";
import { getDb, isDemoDatabase } from "@/db";
import { alerts } from "@/db/schema";
import { getActiveCompany } from "@/lib/active-company";
import { COMPANY_KEYS } from "@/lib/companies";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const db = await getDb();
  const roles = user.role === "admin" ? undefined : [user.role];
  const [{ n }] = await db
    .select({ n: count() })
    .from(alerts)
    .where(and(eq(alerts.status, "open"),
      roles ? or(inArray(alerts.assignedRole, roles), eq(alerts.assignedUserId, user.id), isNull(alerts.assignedRole)) : undefined));
  const company = { active: await getActiveCompany(user), allowed: user.companies ?? [...COMPANY_KEYS] };
  return (
    <AppShell user={{ id: user.id, name: user.name, role: user.role, access: user.access ?? null }} alertCount={Number(n)} demo={isDemoDatabase()} company={company}>
      {process.env.TRAINING_MODE === "1" && (
        <div role="note" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
          <b>Training copy.</b> Practise freely: nothing here reaches the real books, Tally or customers. The live CRM is a separate site.
        </div>
      )}
      {/* Streams in after the page paints, so it can never hold up first render. */}
      <Suspense fallback={null}><StartupDigest user={user} /></Suspense>
      {children}
    </AppShell>
  );
}
