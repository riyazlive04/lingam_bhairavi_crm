/**
 * v3 seed for the daily security check: two past runs so the history is not empty on the demo.
 * Idempotent: skips when any security_checks row exists. Maintainer: Sirah Digital.
 */
import { sql } from "drizzle-orm";
import type { DB } from "../index";
import { securityChecks } from "../schema";
import type { SecurityFinding } from "@/lib/agents/security-rules";

const day = 86400e3;

const base: SecurityFinding[] = [
  { key: "user-changes", severity: "ok", title: "No new users or role changes in the last 24 hours", detail: "Nobody was added and no roles changed." },
  { key: "inactive-users", severity: "ok", title: "Every active user has logged in recently", detail: "No account has been unused for more than 90 days." },
  { key: "demo-logins", severity: "ok", title: "Demo logins are hidden", detail: "Shown only because this is the demo database." },
  { key: "auth-secret", severity: "ok", title: "Login sessions are signed with a strong secret", detail: "AUTH_SECRET is set and long enough." },
  { key: "cron-secret", severity: "ok", title: "Scheduled jobs are protected", detail: "CRON_SECRET is set, so only the scheduler can start the daily run." },
  { key: "smtp", severity: "ok", title: "Email sending is set up", detail: "Reminder and security emails are delivered." },
  { key: "app-version", severity: "ok", title: "App Version 0.1.0", detail: "Software libraries cannot be scanned from inside the running app. Sirah Digital checks them for known security problems with every release." },
];

export async function seedSecurityDemo(db: DB): Promise<void> {
  const [have] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(securityChecks);
  if ((have?.n ?? 0) > 0) return;
  const now = Date.now();
  const allClear: SecurityFinding[] = [
    { key: "failed-logins", severity: "ok", title: "2 failed logins in the last 24 hours", detail: "This is normal: people mistype passwords." },
    ...base,
  ];
  const warning: SecurityFinding[] = [
    { key: "failed-logins", severity: "warning", title: "14 failed logins in the last 24 hours",
      detail: "That is more than usual (the limit is 10). They came from 2 network addresses. Someone may be guessing passwords." },
    { key: "failed-account:store@lbe.demo", severity: "warning", title: "6 failed logins for store@lbe.demo",
      detail: "Ask this person if it was them. If not, reset their password from Settings, Users." },
    ...base,
  ];
  await db.insert(securityChecks).values([
    { ranAt: new Date(now - 2 * day), status: "ok", findings: allClear, emailed: true },
    { ranAt: new Date(now - 1 * day), status: "warning", findings: warning, emailed: true },
  ]);
}
