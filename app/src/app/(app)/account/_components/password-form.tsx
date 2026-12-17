import { Field, Input } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { PASSWORD_HINT } from "@/lib/password-rules";
import { updateMyPassword } from "../actions";

/** Current, new and confirm password. Used on My account and on the first sign in screen. */
export function PasswordForm({ first = false, expired = false }: { first?: boolean; expired?: boolean }) {
  const cls = "h-11 text-base sm:h-9.5 sm:text-sm";
  return (
    <form action={updateMyPassword} className="space-y-4">
      {first && <input type="hidden" name="from" value="first" />}
      <Field label={first && !expired ? "Temporary password" : "Current password"} required hint={first ? "The password you just signed in with." : undefined}>
        <Input className={cls} name="current" type="password" autoComplete="current-password" required maxLength={200} />
      </Field>
      <Field label="New password" required hint={PASSWORD_HINT}>
        <Input className={cls} name="next" type="password" autoComplete="new-password" required minLength={8} maxLength={200} />
      </Field>
      <Field label="Confirm new password" required>
        <Input className={cls} name="confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={200} />
      </Field>
      <SubmitButton className={first ? "w-full" : undefined} pendingText="Saving…">{first ? "Set password and continue" : "Change password"}</SubmitButton>
    </form>
  );
}
