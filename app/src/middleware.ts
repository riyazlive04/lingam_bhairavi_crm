import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SET_PASSWORD_PATH, isDemoEmail, verifySession } from "@/lib/session";
import { canReadPath, moduleForPath } from "@/lib/rbac";

/** Edge gate: unauthenticated → /login; no access to the module or to the area of the path (v8) → /forbidden. Pages also re-check server-side. */
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const user = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!user) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  // v6: a pending password change comes first (the token's flag; pages re-check the database)
  if (user.mustChangePassword && !isDemoEmail(user.email) && pathname !== SET_PASSWORD_PATH && !pathname.startsWith("/api/")) {
    return NextResponse.redirect(new URL(SET_PASSWORD_PATH, req.url));
  }
  const m = moduleForPath(pathname);
  if (m && !canReadPath(user, m, pathname)) return NextResponse.redirect(new URL("/forbidden", req.url));
  const res = NextResponse.next();
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
}

export const config = {
  // everything except login, auth API, cron API, the lead webhook (own bearer secret), the public quotation
  // verification page (v5: /verify/<token>, no login, unguessable token), the Tally Connector API (v6, own key), static assets
  matcher: ["/((?!login|forbidden|api/auth|api/cron|api/health|api/leads/webhook|api/tally-agent/|verify/|brand/|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
