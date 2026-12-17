import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { ROLES, type Role } from "@/lib/constants";
import {
  ACCESS_PRESETS, MODULE_LABELS, MODULES, SELF_LOCKED, effectiveAccess, parseOverrides, roleCanRead, roleCanWrite,
} from "@/lib/rbac";
import { Badge, Flash, PageHeader } from "@/components/ui";
import { Callout, FormFooter, SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { saveAccess } from "../../../access-actions";

export const metadata = { title: "User access" };

/** v6: per-user Read and Write ticks per module. The role gives the starting ticks; changed ones are marked. */
export default async function UserAccessPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const me = await requireUser("users");
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const db = await getDb();
  const [u] = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, access: users.access }).from(users).where(eq(users.id, id)).limit(1);
  if (!u || !(u.role in ROLES)) notFound();
  const role = u.role as Role;
  const who = { role, access: parseOverrides(u.access) };
  const self = u.id === me.id;
  const changed = MODULES.filter((m) => {
    const e = effectiveAccess(who, m);
    return e.read !== roleCanRead(role, m) || e.write !== roleCanWrite(role, m);
  }).length;

  return (
    <>
      <PageHeader title={`Access for ${u.name}`} subtitle={`${u.email} · role ${ROLES[role]}`} back={{ href: "/settings/users", label: "Users" }} />
      <div className="space-y-6">
        <Flash ok={sp.ok} err={sp.err} />
        <Callout tone="info" title="How access works">
          The role sets the starting ticks. Tick or untick Read and Write for any area; Write includes Read. Buying cost and vendor
          rates still follow the role (only Owner and Accounts see buying cost). Saving signs {self ? "you" : "them"} out so the new access applies at once.
        </Callout>
        <form action={saveAccess} className="space-y-4">
          <input type="hidden" name="userId" value={u.id} />
          <SectionCard title="Areas" description={changed ? `${changed} area${changed === 1 ? "" : "s"} differ from the ${ROLES[role]} defaults` : `Same as the ${ROLES[role]} defaults`} flush>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left text-ink-soft">
                <th className="px-4 py-2 font-medium">Area</th><th className="px-4 py-2 text-center font-medium">Read</th><th className="px-4 py-2 text-center font-medium">Write</th>
              </tr></thead>
              <tbody>
                {MODULES.map((m) => {
                  const e = effectiveAccess(who, m);
                  const diff = e.read !== roleCanRead(role, m) || e.write !== roleCanWrite(role, m);
                  const locked = self && SELF_LOCKED.includes(m);
                  return (
                    <tr key={m} className="border-b border-line last:border-0">
                      <td className="px-4 py-2 text-ink">{MODULE_LABELS[m]} {diff && <Badge tone="amber">changed</Badge>} {locked && <Badge tone="gray">your own, locked</Badge>}</td>
                      <td className="px-4 py-2 text-center">
                        <input type="checkbox" name={`r:${m}`} defaultChecked={e.read} aria-label={`Read ${MODULE_LABELS[m]}`} className={locked ? "pointer-events-none opacity-60" : undefined} tabIndex={locked ? -1 : undefined} />
                      </td>
                      <td className="px-4 py-2 text-center">
                        <input type="checkbox" name={`w:${m}`} defaultChecked={e.write} aria-label={`Write ${MODULE_LABELS[m]}`} className={locked ? "pointer-events-none opacity-60" : undefined} tabIndex={locked ? -1 : undefined} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SectionCard>
          <FormFooter note="Every change is recorded in the audit log.">
            <SubmitButton name="intent" value="reset" variant="secondary" pendingText="Resetting…" confirm={`Put ${u.name} back on the ${ROLES[role]} defaults?`}>Reset to role defaults</SubmitButton>
            <SubmitButton name="intent" value="save" pendingText="Saving…">Save access</SubmitButton>
          </FormFooter>
        </form>
        {!self && (
          <SectionCard title="Presets" description="Applies the preset's role and ticks in one go. You can fine-tune the ticks afterwards.">
            <div className="space-y-3">
              {ACCESS_PRESETS.map((p) => (
                <form key={p.key} action={saveAccess} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <input type="hidden" name="userId" value={u.id} />
                  <div><div className="font-medium text-ink">{p.label}</div><div className="text-caption text-ink-soft">{p.description} Role becomes {ROLES[p.role]}.</div></div>
                  <SubmitButton name="intent" value={`preset:${p.key}`} variant="secondary" pendingText="Applying…" confirm={`Apply ${p.label} to ${u.name}?`}>Apply {p.label}</SubmitButton>
                </form>
              ))}
            </div>
          </SectionCard>
        )}
      </div>
    </>
  );
}
