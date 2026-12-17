/**
 * v7 optional password expiry (settings key "security", { passwordExpiryDays: 0 | 30 | 60 | 90 }; 0 = off, the default).
 * When it is on and a password is older than that, the person is sent to Set your password after signing in.
 * Demo logins (@lbe.demo) are never asked. Maintainer: Sirah Digital.
 */
import type { DB } from "@/db";
import { isDemoEmail } from "./session";

export const SECURITY_SETTINGS_KEY = "security";
export const PASSWORD_EXPIRY_CHOICES = [0, 30, 60, 90] as const;
export type PasswordExpiryDays = (typeof PASSWORD_EXPIRY_CHOICES)[number];

export function parsePasswordExpiryDays(raw: unknown): PasswordExpiryDays {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const n = Number(o.passwordExpiryDays);
  return (PASSWORD_EXPIRY_CHOICES as readonly number[]).includes(n) ? (n as PasswordExpiryDays) : 0;
}

/** True when expiry is on and the password was set more than `days` days ago. */
export function isPasswordExpired(changedAt: Date | string | null | undefined, days: number, email: string, now = new Date()): boolean {
  if (!days || isDemoEmail(email)) return false;
  if (!changedAt) return true;
  const t = new Date(changedAt).getTime();
  if (!Number.isFinite(t)) return true;
  return now.getTime() - t > days * 24 * 60 * 60 * 1000;
}

export async function getPasswordExpiryDays(db: Pick<DB, "query">): Promise<PasswordExpiryDays> {
  try {
    const row = await db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, SECURITY_SETTINGS_KEY) });
    return parsePasswordExpiryDays(row?.value);
  } catch {
    return 0;
  }
}
