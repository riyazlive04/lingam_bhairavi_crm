import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { getSession } from "@/lib/auth";
import { Callout } from "@/components/patterns";
import { PasswordForm } from "../(app)/account/_components/password-form";

export const metadata = { title: "Set your password" };
export const dynamic = "force-dynamic";

/** v6: first sign in, or the first sign in after an admin reset (v7: or when the password has expired). Every other page redirects here until it is done. */
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const u = await getSession();
  if (!u) redirect("/login");
  if (!u.mustChangePassword) redirect("/");
  const sp = await searchParams;
  return (
    <main className="flex min-h-dvh flex-col px-4 py-8 sm:px-8">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center">
        <span className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"><KeyRound className="h-6 w-6" aria-hidden /></span>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Set your password</h1>
        <p className="mt-1.5 text-sm text-ink-soft">
          {u.passwordExpired
            ? <>Hi {u.name}. Your password is older than your company allows. Pick a new one before you carry on; only you will know it.</>
            : <>Hi {u.name}. You signed in with a temporary password. Pick your own before you carry on; only you will know it.</>}
        </p>
        <div className="mt-6 rounded-2xl border border-line bg-surface p-5 shadow-md sm:p-6">
          {sp.err && <Callout tone="danger" title="Password not changed" className="mb-4">{sp.err}</Callout>}
          <PasswordForm first expired={!!u.passwordExpired} />
        </div>
        <form action="/api/auth/logout" method="post" className="mt-4 text-center">
          <button type="submit" className="text-sm text-ink-soft hover:text-brand-700 dark:hover:text-brand-300">Sign out instead</button>
        </form>
      </div>
    </main>
  );
}
