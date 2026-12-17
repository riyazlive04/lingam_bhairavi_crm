/**
 * Daily security check agent. Rule-based (no AI): reads the audit log, the user list and the server
 * configuration, stores each run in security_checks and emails the recipients in setting
 * "security.recipients" when something needs attention, plus an all clear summary every day
 * (param dailySummary, default on) or once a week.
 * Maintainer: Sirah Digital.
 */
import "server-only";
import { deployCommit, deployEnvironment } from "../deploy-env";
import bcrypt from "bcryptjs";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { isDemoDatabase, type DB } from "@/db";
import { auditLog, securityChecks, settings, users } from "@/db/schema";
import { queueEmail, smtpConfigured } from "@/lib/email";
import pkg from "../../../package.json";
import { defineAgent, numericParams } from "./define";
import { istDayStart } from "./rules";
import {
  DEMO_PASSWORD, SECURITY_RECIPIENTS_KEY, configFindings, demoPasswordFinding, failedLoginFindings, inactiveUserFindings, parseRecipients,
  problemSignature, problems, securityEmail, shouldEmail, userChangeFindings, versionFinding, weekStart,
  type FailedLogin, type SecurityFinding, type UserChange,
} from "./security-rules";
import type { AlertDraft, CompanyInfo } from "./types";

export const SECURITY_AGENT_KEY = "security_check";

/** Recipients from settings (comma separated string), falling back to the company email. */
export async function loadSecurityRecipients(db: DB, company?: CompanyInfo): Promise<{ raw: string; emails: string[]; fromDefault: boolean }> {
  const [row] = await db.select().from(settings).where(eq(settings.key, SECURITY_RECIPIENTS_KEY)).limit(1);
  const v = row?.value as unknown;
  const raw = typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { emails?: unknown }).emails === "string" ? (v as { emails: string }).emails : "";
  const emails = parseRecipients(raw).valid;
  if (emails.length) return { raw, emails, fromDefault: false };
  const fallback = parseRecipients(company?.email).valid;
  return { raw, emails: fallback, fromDefault: true };
}

const meta = {
  failedLoginSpike: { label: "Warn when failed logins in a day reach", hint: "All users together, last 24 hours.", min: 1, max: 1000 },
  failedPerAccount: { label: "Warn when one user's failed logins reach", hint: "For a single email address, last 24 hours.", min: 1, max: 100 },
  unknownEmails: { label: "Warn when logins with unknown emails reach", hint: "Different emails that have no account.", min: 1, max: 100 },
  inactiveDays: { label: "Warn about active users not seen for (days)", hint: "Accounts nobody uses should be turned off.", min: 7, max: 730, unit: "days" },
  dailySummary: { label: "Email a summary every day", hint: "1 = an all clear email after every daily check, even when nothing is wrong. 0 = only when something needs attention.", min: 0, max: 1 },
  weeklyAllClear: { label: "Send a weekly all clear email", hint: "Used when the daily summary is off: on the first check of each week, even when nothing is wrong.", min: 0, max: 1 },
};

type Params = { failedLoginSpike: number; failedPerAccount: number; unknownEmails: number; inactiveDays: number; dailySummary: number; weeklyAllClear: number };

/** Runs every check and returns the findings (no writes). */
export async function collectSecurityFindings(db: DB, params: Params, now = new Date()): Promise<SecurityFinding[]> {
  const since = new Date(now.getTime() - 24 * 3600e3);
  const demoDatabase = isDemoDatabase();
  const [failed, userEvents, active] = await Promise.all([
    db.select({ details: auditLog.details }).from(auditLog).where(and(eq(auditLog.action, "login_failed"), gte(auditLog.at, since))),
    db.select({ at: auditLog.at, action: auditLog.action, userId: auditLog.userId, entityId: auditLog.entityId, details: auditLog.details })
      .from(auditLog)
      .where(and(eq(auditLog.entityType, "user"), inArray(auditLog.action, ["create", "update"]), gte(auditLog.at, since)))
      .orderBy(desc(auditLog.at)),
    db.select({ id: users.id, name: users.name, email: users.email, role: users.role, passwordHash: users.passwordHash, createdAt: users.createdAt, lastLoginAt: users.lastLoginAt })
      .from(users).where(eq(users.active, true)),
  ]);

  // failed logins
  const events: FailedLogin[] = failed.map((r) => {
    const d = (r.details ?? {}) as { email?: unknown; reason?: unknown; ip?: unknown };
    return { email: String(d.email ?? "unknown"), reason: String(d.reason ?? "bad_password"), ip: d.ip ? String(d.ip) : null };
  });
  const findings: SecurityFinding[] = failedLoginFindings(events, {
    spike: params.failedLoginSpike, perAccount: params.failedPerAccount, unknownEmails: params.unknownEmails,
  });

  // new users and role changes (settings/actions.ts logs { email, role } on create and { role: [old, new] } on change)
  const ids = [...new Set(userEvents.flatMap((e) => [e.userId, e.entityId]).filter((x): x is number => x != null))];
  const names = new Map<number, string>();
  if (ids.length) for (const u of await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids))) names.set(u.id, u.name);
  const changes: UserChange[] = [];
  for (const e of userEvents) {
    const d = (e.details ?? {}) as { email?: unknown; role?: unknown };
    const actor = e.userId != null ? names.get(e.userId) ?? `user #${e.userId}` : null;
    const target = (e.entityId != null ? names.get(e.entityId) : undefined) ?? (typeof d.email === "string" ? d.email : `user #${e.entityId ?? "?"}`);
    if (e.action === "create") {
      const role = typeof d.role === "string" ? d.role : "user";
      changes.push({ at: e.at, actor, target, kind: role === "admin" ? "new_admin" : "new_user", to: role });
    } else if (Array.isArray(d.role) && d.role.length === 2) {
      changes.push({ at: e.at, actor, target, kind: "role_change", from: String(d.role[0]), to: String(d.role[1]) });
    }
  }
  findings.push(...userChangeFindings(changes));

  // inactive users
  findings.push(...inactiveUserFindings(active, now, params.inactiveDays));

  // users still on the demo password (cheap: one bcrypt compare per active user, once a day)
  const onDemo: string[] = [];
  for (const u of active.slice(0, 100)) {
    try {
      if (await bcrypt.compare(DEMO_PASSWORD, u.passwordHash)) onDemo.push(u.name);
    } catch {
      // malformed hash: not the demo password
    }
  }
  findings.push(demoPasswordFinding(onDemo, demoDatabase));

  // server configuration
  findings.push(...configFindings({
    production: process.env.NODE_ENV === "production" && !demoDatabase,
    demoDatabase,
    showDemoLogins: process.env.SHOW_DEMO_LOGINS === "1",
    seedDemo: process.env.SEED_V2_DEMO === "1",
    authSecretLength: (process.env.AUTH_SECRET ?? "").length,
    cronSecret: !!process.env.CRON_SECRET,
    smtp: smtpConfigured(),
  }));
  findings.push(versionFinding({ version: pkg.version, commit: deployCommit(), environment: deployEnvironment() }));
  return findings;
}

export const securityCheckAgent = defineAgent<Params>({
  key: SECURITY_AGENT_KEY,
  name: "Daily Security Check",
  description: "Every morning, checks failed logins, new admins and role changes, unused accounts, demo passwords and the server settings. " +
    "If anything looks wrong it emails the people on the Security checks screen (Sirah Digital and your team). When nothing is wrong, an all clear summary goes out every day (or once a week if the daily summary is turned off).",
  ownerRole: "admin",
  defaultParams: { failedLoginSpike: 10, failedPerAccount: 5, unknownEmails: 3, inactiveDays: 90, dailySummary: 1, weeklyAllClear: 1 },
  paramSchema: numericParams(meta),
  paramMeta: meta,
  minutesSavedPerAlert: 10,
  minutesSavedPerEmail: 20,
  async run({ db, today, params, company }) {
    const now = new Date();
    const findings = await collectSecurityFindings(db, params, now);
    const status = problems(findings)[0]?.severity ?? "ok";
    const signature = problemSignature(findings);

    // one row per day per distinct result: a re-run with the same result refreshes today's row
    const weekFrom = istDayStart(weekStart(today));
    const recent = await db.select().from(securityChecks).where(gte(securityChecks.ranAt, weekFrom)).orderBy(desc(securityChecks.ranAt), desc(securityChecks.id));
    const dayFrom = istDayStart(today);
    const todays = recent.filter((r) => r.ranAt >= dayFrom);
    const sigOf = (r: (typeof recent)[number]) => problemSignature(Array.isArray(r.findings) ? (r.findings as SecurityFinding[]) : []);
    const mode = shouldEmail({
      status,
      signature,
      emailedTodaySignatures: todays.filter((r) => r.emailed).map(sigOf),
      emailedThisWeek: params.weeklyAllClear !== 1 || recent.some((r) => r.emailed),
      dailySummary: params.dailySummary === 1,
    });

    const same = todays.find((r) => r.status === status && sigOf(r) === signature);
    let rowId: number;
    if (same) {
      await db.update(securityChecks).set({ ranAt: now, findings }).where(eq(securityChecks.id, same.id));
      rowId = same.id;
    } else {
      const [row] = await db.insert(securityChecks).values({ ranAt: now, status, findings, emailed: false }).returning({ id: securityChecks.id });
      rowId = row.id;
    }

    let emails = 0;
    const notes: string[] = [`Status ${status}: ${problems(findings).length} of ${findings.length} checks need attention`];
    if (mode) {
      const recipients = await loadSecurityRecipients(db, company);
      if (!recipients.emails.length) {
        notes.push("No recipients set, so no email was sent. Add them on the Security checks screen");
      } else {
        const tpl = securityEmail({ findings, ranAt: now, appUrl: process.env.APP_URL ?? null, companyName: company.name, period: mode === "daily" ? "daily" : "weekly" });
        // one email per recipient (the outbox cc column is short, and each person gets their own copy)
        for (const to of recipients.emails.slice(0, 10)) {
          await queueEmail(db, { to, subject: tpl.subject, html: tpl.html, agent: SECURITY_AGENT_KEY, entityType: "security_check", entityId: rowId });
          emails++;
        }
        await db.update(securityChecks).set({ emailed: true }).where(eq(securityChecks.id, rowId));
        notes.push(mode === "weekly" ? "Weekly all clear emailed" : mode === "daily" ? "Daily all clear emailed" : `Emailed ${recipients.emails.length} recipient${recipients.emails.length === 1 ? "" : "s"}`);
      }
    }

    // one alert per problem for the admin; it clears itself when the next check finds it fixed
    const alerts: AlertDraft[] = problems(findings).map((f) => ({
      dedupeKey: `sec:${f.key}`.slice(0, 160),
      severity: f.severity === "critical" ? "critical" : "warning",
      title: `Security: ${f.title}`,
      message: f.detail,
      link: "/security",
      entityType: "security_check",
      entityId: rowId,
      assignedRole: "admin",
    }));
    return { alerts, emails, notes };
  },
});
