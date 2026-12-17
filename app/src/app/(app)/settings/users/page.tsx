import { asc } from "drizzle-orm";
import { KeyRound, ShieldCheck, UserPlus } from "lucide-react";
import Link from "@/components/link";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { fmtDateTime } from "@/lib/format";
import { Badge, Field, Flash, Input, Select } from "@/components/ui";
import { ConfirmButton, FormFooter, FormSection, ResponsiveTable, SectionCard, StatusPill, type Column } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { PasswordInput } from "../_components/password-input";
import { changeUserRole, createUser, resetPassword, savePasswordExpiry, setUserActive, setUserCompanies, setUserSystems } from "../actions";
import { COMPANIES, COMPANY_KEYS, allowedCompanies } from "@/lib/companies";
import { PASSWORD_EXPIRY_CHOICES, getPasswordExpiryDays } from "@/lib/password-expiry";
import { systemLabel, VISIT_SYSTEM_KEYS, VISIT_SYSTEMS } from "@/lib/site-visits";

export const metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const me = await requireUser("settings");
  const sp = await searchParams;
  const db = await getDb();
  const list = await db
    .select({
      id: users.id, name: users.name, email: users.email, role: users.role, phone: users.phone, active: users.active, lastLoginAt: users.lastLoginAt,
      access: users.access, mustChangePassword: users.mustChangePassword, systems: users.systems, companies: users.companies,
    })
    .from(users)
    .orderBy(asc(users.active), asc(users.name));
  list.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  const expiryDays = await getPasswordExpiryDays(db);
  const activeN = list.filter((u) => u.active).length;
  // first other user, tagged for the help tour
  const firstOtherId = list.find((u) => u.id !== me.id)?.id;
  const h = (u: { id: number }, id: string) => (u.id === firstOtherId ? id : undefined);

  type U = (typeof list)[number];
  const columns: Column<U>[] = [
    {
      key: "user", header: "User", card: "title",
      cell: (u) => (
        <>
          <div className="font-medium text-ink">{u.name}{u.id === me.id && <span className="ml-1 text-caption font-normal text-ink-soft">(you)</span>}</div>
          <div className="text-caption font-normal text-ink-soft">{u.email}{u.phone ? ` · ${u.phone}` : ""}</div>
          {(u.access || u.mustChangePassword) && (
            <div className="mt-1 flex flex-wrap gap-1">
              {u.access && <Badge tone="amber">Custom access</Badge>}
              {u.mustChangePassword && <Badge tone="blue">Sets own password at next sign in</Badge>}
            </div>
          )}
          {/* v7 two companies: which companies this person may sign in to (the owner always has both) */}
          {u.role === "admin" ? (
            <p className="mt-1 text-caption text-ink-soft">Companies: both (owner)</p>
          ) : (
            <details className="mt-1">
              <summary data-help={h(u, "users-row-companies")} className="cursor-pointer select-none text-caption font-medium text-brand-700 dark:text-brand-300">
                Companies: {allowedCompanies(u.companies).length === COMPANY_KEYS.length ? "both" : allowedCompanies(u.companies).map((k) => COMPANIES[k].short).join(", ")}
              </summary>
              <form action={setUserCompanies} className="mt-2 space-y-2 rounded-xl border border-line bg-surface-2 p-3">
                <input type="hidden" name="id" value={u.id} />
                <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                  {COMPANY_KEYS.map((k) => (
                    <label key={k} className="inline-flex items-center gap-1.5 text-sm font-normal">
                      <input type="checkbox" name="companies" value={k} defaultChecked={allowedCompanies(u.companies).includes(k)} className="h-4 w-4 accent-brand-600" /> {COMPANIES[k].name}
                    </label>
                  ))}
                </div>
                <SubmitButton size="sm" variant="secondary" pendingText="Saving…">Save companies</SubmitButton>
              </form>
            </details>
          )}
          {u.role === "engineer" && (
            <details className="mt-1">
              <summary className="cursor-pointer select-none text-caption font-medium text-brand-700 dark:text-brand-300">
                Systems handled: {u.systems?.length ? u.systems.map(systemLabel).join(", ") : "none set"}
              </summary>
              <form action={setUserSystems} className="mt-2 space-y-2 rounded-xl border border-line bg-surface-2 p-3">
                <input type="hidden" name="id" value={u.id} />
                <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                  {VISIT_SYSTEM_KEYS.map((k) => (
                    <label key={k} className="inline-flex items-center gap-1.5 text-sm font-normal">
                      <input type="checkbox" name="systems" value={k} defaultChecked={u.systems?.includes(k)} className="h-4 w-4 accent-brand-600" /> {VISIT_SYSTEMS[k]}
                    </label>
                  ))}
                </div>
                <SubmitButton size="sm" variant="secondary" pendingText="Saving…">Save systems</SubmitButton>
              </form>
            </details>
          )}
        </>
      ),
    },
    { key: "status", header: "Status", card: "badge", cell: (u) => (<>
      {/* Optimistic (form-pending.tsx): shows the new state while Activate / Deactivate saves. */}
      <span data-opt-when="idle"><StatusPill status={u.active ? "active" : "inactive"} /></span>
      <span data-opt-when="pending"><StatusPill status={u.active ? "inactive" : "active"} /></span>
    </>) },
    {
      key: "role", header: "Role",
      cell: (u) => u.id === me.id ? (
        <Badge tone="violet">{ROLES[u.role as keyof typeof ROLES] ?? u.role}</Badge>
      ) : (
        <form action={changeUserRole} className="flex w-full items-center gap-1.5 sm:w-auto">
          <input type="hidden" name="id" value={u.id} />
          <Select data-help={h(u, "users-row-role")} name="role" defaultValue={u.role} aria-label={`Role of ${u.name}`} className="min-w-0 flex-1 sm:w-40 sm:flex-none">
            {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <SubmitButton data-help={h(u, "users-row-role-save")} variant="secondary" pendingText="Saving…">Save role</SubmitButton>
        </form>
      ),
    },
    { key: "login", header: "Last sign-in", nowrap: true, className: "text-ink-soft", cell: (u) => (u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : "Never") },
    {
      key: "actions", header: <span className="sr-only">Actions</span>, label: "Actions", card: "actions",
      cell: (u) => (
        <div className="flex flex-col gap-2 sm:items-end">
          <Link href={`/settings/users/${u.id}/access`} className="inline-flex h-9.5 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-brand-700 hover:bg-muted dark:text-brand-300">
            <ShieldCheck className="icon-sm" aria-hidden /> Access
          </Link>
          <details className="group w-full sm:w-auto">
            <summary data-help={h(u, "users-row-reset")} className="inline-flex h-9.5 cursor-pointer select-none items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-brand-700 hover:bg-muted dark:text-brand-300">
              <KeyRound className="icon-sm" aria-hidden /> Reset password
            </summary>
            <form action={resetPassword} className="mt-2 flex w-full flex-col gap-2 rounded-xl border border-line bg-surface-2 p-3 sm:w-80">
              <input type="hidden" name="id" value={u.id} />
              <PasswordInput label={`New password for ${u.name}`} />
              <SubmitButton pendingText="Saving…" className="w-full">Set new password</SubmitButton>
            </form>
          </details>
          {u.id !== me.id && (
            <form action={setUserActive}>
              <input type="hidden" name="id" value={u.id} />
              <input type="hidden" name="active" value={u.active ? "0" : "1"} />
              {u.active ? (
                <ConfirmButton data-help={h(u, "users-row-deactivate")} variant="ghost" className="text-danger" confirmVariant="danger" stacked pendingText="Deactivating…"
                  confirm={`Deactivate ${u.name}? They will not be able to sign in.`} confirmLabel="Yes, deactivate" data-opt-flip="">
                  Deactivate user
                </ConfirmButton>
              ) : (
                <SubmitButton data-help={h(u, "users-row-activate")} variant="ghost" pendingText="Activating…" data-opt-flip="">Activate user</SubmitButton>
              )}
            </form>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="space-y-8">
        <Flash ok={sp.ok} err={sp.err} />

        <div data-help="users-list"><SectionCard title="Users" count={list.length} description={`${activeN} active`} flush>
          <ResponsiveTable flush rows={list} columns={columns} rowKey={(u) => u.id} caption="Users" rowClassName={(u) => (!u.active ? "opacity-70" : undefined)} />
        </SectionCard></div>

        <form action={createUser} data-help="users-add" className="space-y-4">
          <FormSection title="Add user" description="They sign in with their email and the temporary password you set, then pick their own password before anything else.">
            <Field label="Name" required><Input data-help="users-add-name" name="name" required minLength={2} maxLength={120} autoComplete="off" /></Field>
            <Field label="Email (used to sign in)" required><Input data-help="users-add-email" name="email" type="email" required maxLength={160} autoComplete="off" /></Field>
            <Field label="Role" required>
              <Select data-help="users-add-role" name="role" defaultValue="engineer" required>
                {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Phone"><Input data-help="users-add-phone" name="phone" type="tel" maxLength={20} /></Field>
            <Field label="Temporary password" required className="sm:col-span-2" hint="At least 8 characters with letters and numbers. Share it privately and ask the user to keep it safe.">
              <PasswordInput help="users-add-password" />
            </Field>
          </FormSection>
          <FormFooter>
            <SubmitButton data-help="users-add-save" pendingText="Adding…"><UserPlus className="icon-sm" aria-hidden /> Add user</SubmitButton>
          </FormFooter>
        </form>

        <form action={savePasswordExpiry} id="security" data-help="users-password-expiry" className="scroll-mt-24 space-y-4">
          <FormSection title="Password expiry" description="When on, anyone whose password is older than this is asked to pick a new one after signing in. Demo logins are never asked.">
            <Field label="Passwords expire after">
              <Select name="passwordExpiryDays" defaultValue={String(expiryDays)}>
                {PASSWORD_EXPIRY_CHOICES.map((d) => <option key={d} value={d}>{d ? `${d} days` : "Off (never expire)"}</option>)}
              </Select>
            </Field>
          </FormSection>
          <FormFooter>
            <SubmitButton pendingText="Saving…">Save password expiry</SubmitButton>
          </FormFooter>
        </form>

        <div data-help="users-roles"><SectionCard title="What each role can do">
          <ul className="grid gap-2 text-sm text-ink-soft sm:grid-cols-2">
            <li><b className="text-ink">Owner or admin</b>: everything, approves expenses, settings.</li>
            <li><b className="text-ink">Sales</b>: quotations, follow-ups, customers, refills, orders. Selling prices only, no buying cost or markup.</li>
            <li><b className="text-ink">Purchase</b>: purchase invoices, POs, vendor rates. Reads items and vendors; editing those masters is granted per user. No quotation estimate or profit.</li>
            <li><b className="text-ink">Accounts</b>: billing, outstanding, approves expenses, sees buying cost and margin.</li>
            <li><b className="text-ink">Operations</b>: reads like sales and approves discounts above the sales limit (2 to 4%). No buying cost.</li>
            <li><b className="text-ink">Coordinator</b>: independent follow-up calls and lost-lead checks. No cost, cannot change prices.</li>
            <li><b className="text-ink">Site engineer</b>: own projects, expense vouchers, refills (no buying prices).</li>
            <li><b className="text-ink">Store</b>: stock and deliveries (no buying prices).</li>
          </ul>
          <p className="mt-3 text-sm text-ink-soft">Items, vendors and BOQ templates are edited by the owner by default. Use Access on a user to grant or remove any area, or apply the BDO (marketing) preset.</p>
        </SectionCard></div>
      </div>
    </>
  );
}
