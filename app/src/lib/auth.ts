/** Server-side auth helpers. Maintainer: Sirah Digital. */
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { ROLES, type Role } from "./constants";
import { SESSION_COOKIE, SET_PASSWORD_PATH, isDemoEmail, verifySession, type SessionUser } from "./session";
import { canRead, canReadArea, canWrite, canWriteArea, parseOverrides, type AreaKey, type Module } from "./rbac";
import { allowedCompanies } from "./companies";
import { getPasswordExpiryDays, isPasswordExpired } from "./password-expiry";

/**
 * Re-validates the JWT subject against the database once per request (React `cache()` dedupes calls).
 * A deactivated or deleted user loses access immediately (not after the 12 h JWT expiry), and a role
 * change applies on the next request because the role/name are taken from the DB row, not the token.
 * The edge middleware still only checks the signature (edge-safe, no DB); pages/actions/routes are authoritative.
 */
const loadActiveUser = cache(async (id: number, sv: number): Promise<SessionUser | null> => {
  if (!Number.isInteger(id) || id <= 0) return null;
  const db = await getDb();
  const [u] = await db
    .select({
      id: users.id, name: users.name, email: users.email, role: users.role, active: users.active, sv: users.sessionVersion,
      access: users.access, mustChangePassword: users.mustChangePassword, companies: users.companies, passwordChangedAt: users.passwordChangedAt,
    })
    .from(users).where(eq(users.id, id)).limit(1);
  // v6: a token from before the last sign out no longer works
  if (!u || !u.active || !(u.role in ROLES) || u.sv !== sv) return null;
  // v7: optional password expiry (Settings > Security); an old password goes to Set your password like a reset does
  const passwordExpired = isPasswordExpired(u.passwordChangedAt, await getPasswordExpiryDays(db), u.email);
  return {
    id: u.id, name: u.name, email: u.email, role: u.role as Role,
    access: parseOverrides(u.access),
    mustChangePassword: (u.mustChangePassword || passwordExpired) && !isDemoEmail(u.email),
    passwordExpired: passwordExpired && !u.mustChangePassword,
    companies: allowedCompanies(u.companies, u.role),
  };
});

export async function getSession(): Promise<SessionUser | null> {
  const c = await cookies();
  const token = await verifySession(c.get(SESSION_COOKIE)?.value);
  if (!token) return null;
  return loadActiveUser(token.id, token.sv);
}

/**
 * Call at the top of every page: redirects to /login, Set your password (v6) or /forbidden.
 * area (v8): pages of an area inside the module (rbac AREAS) pass it, so an area switched off for this user is refused.
 */
export async function requireUser<M extends Module>(module?: M, area?: AreaKey<M>): Promise<SessionUser> {
  const u = await getSession();
  if (!u) redirect("/login");
  if (u.mustChangePassword) redirect(SET_PASSWORD_PATH);
  if (module && !(area ? canReadArea(u, module, area) : canRead(u, module))) redirect("/forbidden");
  return u;
}

/** Call at the top of every server action that mutates data. Throws; never trust the client. area: as for requireUser. */
export async function requireWrite<M extends Module>(module: M, area?: AreaKey<M>): Promise<SessionUser> {
  const u = await getSession();
  if (!u) throw new Error("Not signed in");
  if (u.mustChangePassword) throw new Error("Set a new password first");
  if (!(area ? canWriteArea(u, module, area) : canWrite(u, module))) throw new Error("You do not have permission for this action");
  return u;
}
