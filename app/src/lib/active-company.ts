/**
 * v7 two companies: the company this request works in. Picked at sign in (or with the switch in the top bar),
 * kept in a cookie and re-checked against the person's allowed companies on every read, so a hand-edited cookie
 * cannot open a company they are not allowed. Lists, reports and new documents use it. Maintainer: Sirah Digital.
 */
import "server-only";
import { cookies } from "next/headers";
import { COMPANY_COOKIE, COMPANY_KEYS, pickCompany, type CompanyKey } from "./companies";
import type { SessionUser } from "./session";

/** The active company for this signed-in user (their first allowed company outside a request, e.g. in scripts and tests). */
export async function getActiveCompany(user: Pick<SessionUser, "companies">): Promise<CompanyKey> {
  let requested: string | undefined;
  try {
    requested = (await cookies()).get(COMPANY_COOKIE)?.value;
  } catch {
    requested = undefined; // no request scope
  }
  return pickCompany(requested, user.companies ?? [...COMPANY_KEYS]);
}

export { inheritCompany } from "./companies";
