/**
 * Evening report email: loads the settings, decides whether to send now, builds today's Owner's report and queues one
 * email per recipient, then sends the outbox. Called by /api/cron/evening-report (ops container, every 15 minutes in
 * the evening). Sends at most once a day. Without SMTP settings it sends nothing and says so.
 * Maintainer: Sirah Digital.
 */
import "server-only";
import { and, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { settings, users } from "@/db/schema";
import { getCompany } from "@/lib/billing";
import { flushOutbox, queueEmail, smtpConfigured } from "@/lib/email";
import { ownerReport } from "@/lib/owner-report";
import {
  EVENING_REPORT_KEY, EVENING_REPORT_SENT_KEY, EVENING_SKIP_NOTE, eveningDecision, eveningRecipients, eveningReportEmail, parseEveningSettings,
  type EveningSettings,
} from "@/lib/evening-report";

async function readValue(db: DB, key: string): Promise<unknown> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).limit(1);
  return row?.value;
}

export async function loadEveningSettings(db: DB): Promise<EveningSettings> {
  return parseEveningSettings(await readValue(db, EVENING_REPORT_KEY));
}

/** Active admins (owner / admin role), for the default recipient list. */
export async function activeAdmins(db: DB) {
  return db.select({ name: users.name, email: users.email, active: users.active }).from(users)
    .where(and(eq(users.role, "admin"), eq(users.active, true)));
}

export async function lastEveningSentDate(db: DB): Promise<string | null> {
  const v = await readValue(db, EVENING_REPORT_SENT_KEY);
  const d = v && typeof v === "object" ? (v as { date?: unknown }).date : null;
  return typeof d === "string" ? d : null;
}

export type EveningRunResult =
  | { sent: true; date: string; recipients: number; delivered: number; failed: number }
  | { sent: false; date: string; reason: string; note: string };

/** One scheduled check. `force` sends today's report now even when switched off or already sent (used for a test send). */
export async function runEveningReport(db: DB, opts: { now?: Date; force?: boolean } = {}): Promise<EveningRunResult> {
  const now = opts.now ?? new Date();
  const [cfg, admins, lastSent] = await Promise.all([loadEveningSettings(db), activeAdmins(db), lastEveningSentDate(db)]);
  const to = eveningRecipients(cfg, admins);
  const d = eveningDecision({ settings: cfg, now, lastSentDate: lastSent, recipients: to.emails.length, smtp: smtpConfigured(), force: opts.force });
  if (!d.send) return { sent: false, date: d.date, reason: d.reason, note: EVENING_SKIP_NOTE[d.reason] };

  const [report, company] = await Promise.all([ownerReport(db, { from: d.date, to: d.date }, d.date), getCompany(db)]);
  const mail = eveningReportEmail(report, { companyName: company.name, date: d.date, appUrl: process.env.APP_URL ?? null });
  for (const email of to.emails) {
    await queueEmail(db, { to: email, subject: mail.subject, html: mail.html, agent: "evening_report", entityType: "report" });
  }
  // mark the day first, so a slow mail server never causes a second copy at the next check
  const value = { date: d.date, at: now.toISOString(), recipients: to.emails.length };
  await db.insert(settings).values({ key: EVENING_REPORT_SENT_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  const out = await flushOutbox(db, Math.max(25, to.emails.length));
  return { sent: true, date: d.date, recipients: to.emails.length, delivered: out.sent, failed: out.failed };
}
