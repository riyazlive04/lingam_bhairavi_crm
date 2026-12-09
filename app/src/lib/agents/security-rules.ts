/**
 * Daily security check: pure rules, email text and helpers. No database and no "server-only",
 * so unit tests can import it. The agent that gathers the data lives in ./security.ts.
 * Rule-based only. Maintainer: Sirah Digital.
 */
import { z } from "zod";
import { addDays, fmtDateTime } from "@/lib/format";

export type FindingSeverity = "ok" | "warning" | "critical";
export type SecurityFinding = { key: string; severity: FindingSeverity; title: string; detail: string };

export const FINDING_RANK: Record<FindingSeverity, number> = { ok: 0, warning: 1, critical: 2 };
export const SECURITY_RECIPIENTS_KEY = "security.recipients";
export const DEMO_PASSWORD = "Demo@123";

export function worstSeverity(findings: Pick<SecurityFinding, "severity">[]): FindingSeverity {
  let worst: FindingSeverity = "ok";
  for (const f of findings) if (FINDING_RANK[f.severity] > FINDING_RANK[worst]) worst = f.severity;
  return worst;
}

/** Findings that need attention, most serious first. */
export function problems(findings: SecurityFinding[]): SecurityFinding[] {
  return findings.filter((f) => f.severity !== "ok").sort((a, b) => FINDING_RANK[b.severity] - FINDING_RANK[a.severity]);
}

/** Stable fingerprint of what needs attention, so the same problems are emailed only once a day. */
export function problemSignature(findings: SecurityFinding[]): string {
  return problems(findings).map((f) => `${f.key}:${f.severity}`).sort().join("|");
}

const n = (count: number, one: string, many = one + "s") => `${count} ${count === 1 ? one : many}`;

// ---------------------------------------------------------------- failed logins
export type FailedLogin = { email: string; reason: string; ip?: string | null };
export type LoginThresholds = { spike: number; perAccount: number; unknownEmails: number };

export function failedLoginFindings(events: FailedLogin[], t: LoginThresholds): SecurityFinding[] {
  const out: SecurityFinding[] = [];
  const total = events.length;
  const ips = new Set(events.map((e) => e.ip || "unknown")).size;
  out.push({
    key: "failed-logins",
    severity: total >= t.spike * 3 ? "critical" : total >= t.spike ? "warning" : "ok",
    title: total ? `${n(total, "failed login")} in the last 24 hours` : "No failed logins in the last 24 hours",
    detail: total >= t.spike
      ? `That is more than usual (the limit is ${t.spike}). They came from ${n(ips, "network address", "network addresses")}. Someone may be guessing passwords.`
      : total ? "This is normal: people mistype passwords." : "Nobody typed a wrong password.",
  });

  const byEmail = new Map<string, number>();
  for (const e of events) if (e.reason !== "unknown_email") byEmail.set(e.email, (byEmail.get(e.email) ?? 0) + 1);
  for (const [email, count] of byEmail) {
    if (count < t.perAccount) continue;
    out.push({
      key: `failed-account:${email}`,
      severity: count >= t.perAccount * 3 ? "critical" : "warning",
      title: `${n(count, "failed login")} for ${email}`,
      detail: "Ask this person if it was them. If not, reset their password from Settings, Users.",
    });
  }

  const unknown = [...new Set(events.filter((e) => e.reason === "unknown_email").map((e) => e.email))];
  if (unknown.length) {
    const many = unknown.length >= t.unknownEmails;
    out.push({
      key: "unknown-emails",
      severity: many ? "warning" : "ok",
      title: `${n(unknown.length, "login attempt")} with an email that has no account`,
      detail: `${unknown.slice(0, 5).join(", ")}${unknown.length > 5 ? ` and ${unknown.length - 5} more` : ""}. ` +
        (many ? "Several unknown emails can mean someone is trying to get in." : "Usually a typo."),
    });
  }
  return out;
}

// ---------------------------------------------------------------- user changes and inactive users
export type UserChange = { at: Date; actor: string | null; target: string; kind: "new_admin" | "new_user" | "role_change"; from?: string; to?: string };

export function userChangeFindings(changes: UserChange[]): SecurityFinding[] {
  if (!changes.length) return [{ key: "user-changes", severity: "ok", title: "No new users or role changes in the last 24 hours", detail: "Nobody was added and no roles changed." }];
  const describe = (c: UserChange) => {
    const by = c.actor ? ` by ${c.actor}` : "";
    if (c.kind === "role_change") return `${c.target} changed from ${c.from} to ${c.to}${by} (${fmtDateTime(c.at)})`;
    return `${c.target} added as ${c.kind === "new_admin" ? "admin" : c.to ?? "user"}${by} (${fmtDateTime(c.at)})`;
  };
  const admin = changes.filter((c) => c.kind === "new_admin" || (c.kind === "role_change" && c.to === "admin"));
  const other = changes.filter((c) => !admin.includes(c));
  const out: SecurityFinding[] = [];
  if (admin.length) out.push({
    key: "new-admins",
    severity: "warning",
    title: `${n(admin.length, "new admin")} in the last 24 hours`,
    detail: `${admin.map(describe).join("; ")}. Admins can see and change everything. Please confirm this was planned.`,
  });
  if (other.length) out.push({
    key: "user-changes",
    severity: "ok",
    title: `${n(other.length, "user change")} in the last 24 hours`,
    detail: `${other.map(describe).join("; ")}.`,
  });
  return out;
}

export type UserLoginInfo = { name: string; email: string; createdAt: Date; lastLoginAt: Date | null };

export function inactiveUserFindings(users: UserLoginInfo[], now: Date, inactiveDays: number): SecurityFinding[] {
  const day = 86400e3;
  const never = users.filter((u) => !u.lastLoginAt && now.getTime() - u.createdAt.getTime() > 14 * day);
  const idle = users.filter((u) => u.lastLoginAt && now.getTime() - u.lastLoginAt.getTime() > inactiveDays * day);
  const list = (us: UserLoginInfo[]) => us.slice(0, 8).map((u) => u.name).join(", ") + (us.length > 8 ? ` and ${us.length - 8} more` : "");
  const out: SecurityFinding[] = [];
  if (never.length) out.push({
    key: "never-logged-in",
    severity: "warning",
    title: `${n(never.length, "active user")} never logged in`,
    detail: `${list(never)}. If they do not need the CRM, turn their account off in Settings, Users.`,
  });
  if (idle.length) out.push({
    key: "inactive-users",
    severity: "warning",
    title: `${n(idle.length, "active user")} not seen for over ${inactiveDays} days`,
    detail: `${list(idle)}. Accounts nobody uses are easy to misuse. Turn them off if the person has left.`,
  });
  if (!out.length) out.push({ key: "inactive-users", severity: "ok", title: "Every active user has logged in recently", detail: `No account has been unused for more than ${inactiveDays} days.` });
  return out;
}

export function demoPasswordFinding(names: string[], demoDatabase: boolean): SecurityFinding {
  if (!names.length) return { key: "demo-password", severity: "ok", title: "No user is on the demo password", detail: "Every active user has their own password." };
  const who = names.slice(0, 8).join(", ") + (names.length > 8 ? ` and ${names.length - 8} more` : "");
  if (demoDatabase) return {
    key: "demo-password", severity: "ok",
    title: `${n(names.length, "user")} on the demo password (demo database)`,
    detail: `${who}. This is expected on the demo. On the live system every user must set their own password.`,
  };
  return {
    key: "demo-password", severity: "critical",
    title: `${n(names.length, "user")} still on the demo password`,
    detail: `${who}. The demo password is public. Reset these passwords from Settings, Users today.`,
  };
}

// ---------------------------------------------------------------- configuration
export type ConfigSnapshot = {
  production: boolean;
  demoDatabase: boolean;
  showDemoLogins: boolean;
  seedDemo: boolean;
  authSecretLength: number;
  cronSecret: boolean;
  smtp: boolean;
};

export function configFindings(c: ConfigSnapshot): SecurityFinding[] {
  const out: SecurityFinding[] = [];
  out.push(c.production && c.showDemoLogins
    ? { key: "demo-logins", severity: "critical", title: "Demo logins are shown on the live login page", detail: "Anyone can see the demo users. Remove SHOW_DEMO_LOGINS from the server settings." }
    : { key: "demo-logins", severity: "ok", title: "Demo logins are hidden", detail: c.demoDatabase ? "Shown only because this is the demo database." : "The login page does not list any users." });
  if (c.seedDemo && !c.demoDatabase) out.push({ key: "demo-seed", severity: "warning", title: "Demo data loading is still switched on", detail: "SEED_V2_DEMO is set on the live system. Remove it so demo records are never added to real data." });
  out.push(c.authSecretLength >= 32
    ? { key: "auth-secret", severity: "ok", title: "Login sessions are signed with a strong secret", detail: "AUTH_SECRET is set and long enough." }
    : { key: "auth-secret", severity: c.production ? "critical" : "warning", title: c.authSecretLength ? "The session secret is too short" : "The session secret is not set",
      detail: "Set AUTH_SECRET to a random value of at least 32 characters. Without it, login sessions could be forged." });
  out.push(c.cronSecret
    ? { key: "cron-secret", severity: "ok", title: "Scheduled jobs are protected", detail: "CRON_SECRET is set, so only the scheduler can start the daily run." }
    : { key: "cron-secret", severity: "warning", title: "Scheduled jobs are not set up", detail: "CRON_SECRET is missing, so the 8 AM daily run (and this check) will not start by itself." });
  out.push(c.smtp
    ? { key: "smtp", severity: "ok", title: "Email sending is set up", detail: "Reminder and security emails are delivered." }
    : { key: "smtp", severity: "warning", title: "Emails are not being sent", detail: "SMTP is not configured, so emails are only saved in the Emails screen. Nobody receives them, including this report." });
  return out;
}

export function versionFinding(v: { version: string; commit?: string | null; environment?: string | null }): SecurityFinding {
  const bits = [`Version ${v.version}`, v.commit ? `build ${v.commit.slice(0, 7)}` : null, v.environment ? `${v.environment} environment` : null].filter(Boolean);
  return {
    key: "app-version", severity: "ok", title: `App ${bits.join(", ")}`,
    detail: "Software libraries cannot be scanned from inside the running app. Sirah Digital checks them for known security problems with every release.",
  };
}

// ---------------------------------------------------------------- recipients and email
const Email = z.string().trim().toLowerCase().email().max(160);

/** Split a comma, semicolon or newline separated list. Returns unique valid addresses and the invalid ones. */
export function parseRecipients(raw: string | null | undefined): { valid: string[]; invalid: string[] } {
  const valid: string[] = [], invalid: string[] = [];
  for (const part of String(raw ?? "").split(/[,;\n]/)) {
    const s = part.trim();
    if (!s) continue;
    const r = Email.safeParse(s);
    if (r.success) { if (!valid.includes(r.data)) valid.push(r.data); } else invalid.push(s);
  }
  return { valid, invalid };
}

/** Monday of the week containing `today` (YYYY-MM-DD, IST calendar day). */
export function weekStart(today: string): string {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  return addDays(today, -((dow + 6) % 7));
}

/**
 * Whether this run should email the recipients.
 * - problems found: once per day for the same set of problems;
 * - all clear: once per day when the daily summary is on (asked for in the 2 Dec 2026 meeting),
 *   otherwise once per week (the first run of the week) as a summary.
 */
export function shouldEmail(opts: {
  status: FindingSeverity;
  signature: string;
  emailedTodaySignatures: string[];
  emailedThisWeek: boolean;
  /** send an all clear summary every day; `emailedTodaySignatures` must then include "" once today's all clear went out */
  dailySummary?: boolean;
}): "problems" | "daily" | "weekly" | null {
  if (opts.status !== "ok") return opts.emailedTodaySignatures.includes(opts.signature) ? null : "problems";
  if (opts.dailySummary) return opts.emailedTodaySignatures.includes("") ? null : "daily";
  return opts.emailedThisWeek ? null : "weekly";
}

export type AllClearPeriod = "daily" | "weekly";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function securitySubject(findings: SecurityFinding[], period: AllClearPeriod = "weekly"): string {
  const p = problems(findings).length;
  if (p) return `LBE CRM security check: ${n(p, "thing needs", "things need")} attention`;
  return period === "daily" ? "LBE CRM security check: all clear today" : "LBE CRM security check: all clear this week";
}

export function securityEmail(opts: { findings: SecurityFinding[]; ranAt: Date; appUrl?: string | null; companyName: string; period?: AllClearPeriod }): { subject: string; html: string } {
  const period = opts.period ?? "weekly";
  const bad = problems(opts.findings);
  const good = opts.findings.filter((f) => f.severity === "ok");
  const colour: Record<FindingSeverity, string> = { critical: "#b42318", warning: "#b54708", ok: "#067647" };
  const label: Record<FindingSeverity, string> = { critical: "Urgent", warning: "Check", ok: "OK" };
  const item = (f: SecurityFinding) =>
    `<li style="margin-bottom:10px"><b style="color:${colour[f.severity]}">${label[f.severity]}:</b> <b>${esc(f.title)}</b><br><span style="color:#475467">${esc(f.detail)}</span></li>`;
  const intro = bad.length
    ? `The daily security check of the ${esc(opts.companyName)} CRM found ${n(bad.length, "thing")} that ${bad.length === 1 ? "needs" : "need"} attention.`
    : period === "daily"
      ? `The daily security check of the ${esc(opts.companyName)} CRM found nothing wrong today. This is the daily all clear summary.`
      : `The daily security check of the ${esc(opts.companyName)} CRM found nothing wrong this week. This is the weekly all clear summary.`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#16191f;line-height:1.5">
<p>Hello,</p>
<p>${intro}</p>
${bad.length ? `<h3 style="font-size:15px;margin:16px 0 8px">Needs attention</h3><ul style="padding-left:18px">${bad.map(item).join("")}</ul>` : ""}
<h3 style="font-size:15px;margin:16px 0 8px">Checked and fine</h3>
<ul style="padding-left:18px">${good.map(item).join("")}</ul>
<p>Checked on ${esc(fmtDateTime(opts.ranAt))}.${opts.appUrl ? ` See the full history at <a href="${esc(opts.appUrl)}/security">${esc(opts.appUrl)}/security</a>.` : " See the full history on the Security checks screen."}</p>
<p>Sirah Digital</p>
<p style="color:#9aa3af;font-size:11px">This email goes to the people listed on the Security checks screen of the CRM. An admin can change the list there.</p>
</div>`;
  return { subject: securitySubject(opts.findings, period), html };
}
