/**
 * Scheduled jobs (ops container cron, formerly Vercel Cron) call with `Authorization: Bearer ${CRON_SECRET}`.
 * Anything else, or no CRON_SECRET on the server, is refused. Constant-time compare.
 * Maintainer: Sirah Digital.
 */
import { timingSafeEqual } from "node:crypto";

export function cronAuthorized(authorization: string | null | undefined, secret: string | undefined = process.env.CRON_SECRET): boolean {
  if (!secret) return false;
  const got = Buffer.from(authorization ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}
