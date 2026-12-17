/** Own-account helpers: password change and re-issuing the session cookie (v6). Maintainer: Sirah Digital. */
import "server-only";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { users } from "@/db/schema";
import { audit } from "./audit";
import type { Role } from "./constants";
import { checkNewPassword } from "./password-rules";
import { parseOverrides } from "./rbac";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, isDemoEmail, signSession } from "./session";
import { getPasswordExpiryDays, isPasswordExpired } from "./password-expiry";

/** Signs a fresh cookie for this user from the database row (after their own password or access changed). */
export async function reissueSession(db: DB, userId: number) {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u || !u.active) return;
  const expired = isPasswordExpired(u.passwordChangedAt, await getPasswordExpiryDays(db), u.email);
  const token = await signSession({
    id: u.id, name: u.name, email: u.email, role: u.role as Role,
    access: parseOverrides(u.access), mustChangePassword: (u.mustChangePassword || expired) && !isDemoEmail(u.email),
  }, u.sessionVersion);
  const c = await cookies();
  c.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_TTL_SECONDS });
}

/**
 * Changes the signed-in user's own password. Checks the current password, the strength rule and the confirmation,
 * clears the first-login flag and bumps the session version, so any other signed-in copy of this account is signed out.
 * Returns an error message for the form, or null when done. The caller re-issues this browser's cookie.
 */
export async function changeOwnPassword(db: DB, userId: number, input: { current: string; next: string; confirm: string }): Promise<string | null> {
  const [u] = await db.select({ id: users.id, email: users.email, hash: users.passwordHash, active: users.active, forced: users.mustChangePassword })
    .from(users).where(eq(users.id, userId)).limit(1);
  if (!u || !u.active) return "Your account was not found. Sign in again";
  if (!input.current || !(await bcrypt.compare(input.current, u.hash))) return "Your current password is not right";
  const problem = checkNewPassword({ ...input, email: u.email });
  if (problem) return problem;
  await db.update(users).set({
    passwordHash: await bcrypt.hash(input.next, 10), mustChangePassword: false, passwordChangedAt: new Date(), sessionVersion: sql`${users.sessionVersion} + 1`,
  }).where(eq(users.id, userId));
  await audit(db, userId, "password_change", "user", userId, { firstLogin: u.forced });
  return null;
}
