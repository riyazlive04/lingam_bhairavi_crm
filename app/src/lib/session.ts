/** JWT session token helpers, edge-safe (used by middleware and server). Maintainer: Sirah Digital. */
import { SignJWT, jwtVerify } from "jose";
import { isLiveDeployment } from "./deploy-env";
import type { Role } from "./constants";
import { parseOverrides, type AccessOverrides } from "./rbac";
import type { CompanyKey } from "./companies";

export const SESSION_COOKIE = "lbe_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12h

/**
 * access: v6 per-user ticks on top of the role defaults (null = role defaults only).
 * mustChangePassword: v6, new users and admin resets go to Set your password before anything else
 * (v7: also when the optional password expiry is on and the password is too old; passwordExpired says which).
 * companies: v7, the companies this person may work in (filled from the database on the server, not in the token).
 */
export type SessionUser = {
  id: number; name: string; email: string; role: Role; access?: AccessOverrides | null; mustChangePassword?: boolean;
  passwordExpired?: boolean; companies?: CompanyKey[];
};

/** Demo logins (@lbe.demo) share a known password on purpose and are never forced to change it. */
export const isDemoEmail = (email: string) => email.trim().toLowerCase().endsWith("@lbe.demo");
/** the one page (and its action) a user with a pending password change may open */
export const SET_PASSWORD_PATH = "/set-password";
/** the token also carries the user's session version (v6), so signing out ends the session on the server too */
export type SessionToken = SessionUser & { sv: number };

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) {
    // Fail closed on every internet-reachable deployment (production AND preview): the fallback below is public in source.
    if (isLiveDeployment()) {
      throw new Error("AUTH_SECRET (>=32 chars) must be set for this deployment");
    }
    return new TextEncoder().encode("dev-only-insecure-secret-change-me-0123456789");
  }
  return new TextEncoder().encode(s);
}

export async function signSession(u: SessionUser, sessionVersion = 0) {
  return new SignJWT({ name: u.name, email: u.email, role: u.role, sv: sessionVersion, ax: u.access ?? null, pw: !!u.mustChangePassword })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(u.id))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<SessionToken | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return {
      id: Number(payload.sub), name: String(payload.name), email: String(payload.email), role: payload.role as Role, sv: Number(payload.sv ?? 0) || 0,
      access: parseOverrides(payload.ax), mustChangePassword: payload.pw === true,
    };
  } catch {
    return null;
  }
}
