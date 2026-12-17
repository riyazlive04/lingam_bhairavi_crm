/**
 * Where the app is running. Maintainer: Sirah Digital. Edge-safe (used by the session code in middleware).
 *
 * Vercel sets VERCEL_ENV. A self-hosted server (VPS with Docker, see deploy/) sets APP_ENV=production.
 * A server running `next start` against a real database (DATABASE_URL) is treated as live too, so a missing
 * AUTH_SECRET fails closed instead of falling back to the public development secret.
 */
export function isLiveDeployment(): boolean {
  const v = process.env.VERCEL_ENV;
  if (v === "production" || v === "preview") return true;
  if (process.env.APP_ENV === "production") return true;
  return !!process.env.DATABASE_URL && process.env.NODE_ENV === "production";
}

/** Label for the System page and security report: production, preview, development ... */
export function deployEnvironment(): string {
  return process.env.VERCEL_ENV ?? process.env.APP_ENV ?? process.env.NODE_ENV ?? "unknown";
}

/** Git commit of the running build: Vercel sets VERCEL_GIT_COMMIT_SHA, the Docker build passes APP_COMMIT. */
export function deployCommit(): string | null {
  return process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.APP_COMMIT ?? null;
}

/** Neon (serverless driver over WebSocket) or any other Postgres, e.g. self-hosted Supabase (node-postgres). */
export function databaseDriver(url: string | undefined): "neon" | "pg" | null {
  if (!url) return null;
  if (process.env.DB_DRIVER === "neon" || process.env.DB_DRIVER === "pg") return process.env.DB_DRIVER;
  return /\.neon\.tech\b|\.neon\.build\b/i.test(url) ? "neon" : "pg";
}
