/** Password strength rule shared by Settings > Users, Set your password and My account. Maintainer: Sirah Digital. */
import { z } from "zod";

const COMMON = new Set(["password1", "password123", "12345678a", "qwerty123", "welcome1", "welcome123", "admin123", "abc12345", "letmein1"]);

export const PASSWORD_HINT = "At least 8 characters, with letters and numbers.";

export const zPassword = z.string().min(8, "Password must be at least 8 characters").max(200)
  .refine((p) => /[A-Za-z]/.test(p) && /[0-9]/.test(p), "Password must contain letters and numbers")
  .refine((p) => !COMMON.has(p.toLowerCase()), "This password is too common. Pick another");

/** Checks a new password for a signed-in user: confirmation matches, differs from the current one and from the email. */
export function checkNewPassword(p: { current: string; next: string; confirm: string; email: string }): string | null {
  const r = zPassword.safeParse(p.next);
  if (!r.success) return r.error.issues[0]?.message ?? "Enter a stronger password";
  if (p.next !== p.confirm) return "The new password and the confirmation do not match";
  if (p.next === p.current) return "Pick a password different from the current one";
  const local = p.email.split("@")[0]?.toLowerCase() ?? "";
  if (local.length >= 4 && p.next.toLowerCase().includes(local)) return "Do not use your email name in the password";
  return null;
}
