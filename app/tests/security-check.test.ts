/** Daily security check: finding severities, email rules and recipients. Maintainer: Sirah Digital. */
import { describe, expect, it } from "vitest";
import {
  configFindings, demoPasswordFinding, failedLoginFindings, inactiveUserFindings, parseRecipients, problemSignature, problems,
  securityEmail, shouldEmail, userChangeFindings, versionFinding, weekStart, worstSeverity, type ConfigSnapshot, type FailedLogin, type SecurityFinding,
} from "@/lib/agents/security-rules";

const t = { spike: 10, perAccount: 5, unknownEmails: 3 };
const fails = (n: number, email = "a@x.in", reason = "bad_password", ip = "1.1.1.1"): FailedLogin[] =>
  Array.from({ length: n }, () => ({ email, reason, ip }));
const find = (fs: SecurityFinding[], key: string) => fs.find((f) => f.key === key);

describe("failed logins", () => {
  it("is ok below the spike threshold", () => {
    const f = failedLoginFindings(fails(3), t);
    expect(find(f, "failed-logins")?.severity).toBe("ok");
    expect(f).toHaveLength(1);
  });
  it("warns at the threshold and is critical at three times it", () => {
    expect(find(failedLoginFindings([...fails(4, "a@x.in"), ...fails(6, "b@x.in")], t), "failed-logins")?.severity).toBe("warning");
    expect(find(failedLoginFindings(fails(30, "c@x.in"), t), "failed-logins")?.severity).toBe("critical");
  });
  it("flags repeated failures for one account", () => {
    const f = failedLoginFindings(fails(5, "sales@lbe.in"), t);
    expect(find(f, "failed-account:sales@lbe.in")?.severity).toBe("warning");
    expect(find(failedLoginFindings(fails(15, "sales@lbe.in"), t), "failed-account:sales@lbe.in")?.severity).toBe("critical");
    expect(find(failedLoginFindings(fails(4, "sales@lbe.in"), t), "failed-account:sales@lbe.in")).toBeUndefined();
  });
  it("unknown emails: ok for a typo, warning for several", () => {
    expect(find(failedLoginFindings(fails(1, "typo@x.in", "unknown_email"), t), "unknown-emails")?.severity).toBe("ok");
    const many = ["p@x.in", "q@x.in", "r@x.in"].flatMap((e) => fails(1, e, "unknown_email"));
    expect(find(failedLoginFindings(many, t), "unknown-emails")?.severity).toBe("warning");
    // unknown emails never count as repeated failures for an account
    expect(failedLoginFindings(fails(9, "ghost@x.in", "unknown_email"), t).some((f) => f.key.startsWith("failed-account"))).toBe(false);
  });
});

describe("users", () => {
  const now = new Date("2026-12-01T03:00:00Z");
  it("warns about new admins and promotions, lists other changes as ok", () => {
    const f = userChangeFindings([
      { at: now, actor: "Owner", target: "New Guy", kind: "new_admin", to: "admin" },
      { at: now, actor: "Owner", target: "Priya", kind: "role_change", from: "sales", to: "admin" },
      { at: now, actor: "Owner", target: "Murali", kind: "new_user", to: "store" },
    ]);
    expect(find(f, "new-admins")?.severity).toBe("warning");
    expect(find(f, "new-admins")?.title).toBe("2 new admins in the last 24 hours");
    expect(find(f, "user-changes")?.severity).toBe("ok");
    expect(userChangeFindings([])[0].severity).toBe("ok");
  });
  it("flags never logged in and inactive users", () => {
    const old = new Date("2026-01-01T00:00:00Z");
    const f = inactiveUserFindings([
      { name: "Never", email: "n@x.in", createdAt: old, lastLoginAt: null },
      { name: "Brand new", email: "b@x.in", createdAt: new Date("2026-11-28T00:00:00Z"), lastLoginAt: null },
      { name: "Idle", email: "i@x.in", createdAt: old, lastLoginAt: new Date("2026-08-01T00:00:00Z") },
      { name: "Busy", email: "u@x.in", createdAt: old, lastLoginAt: new Date("2026-11-30T00:00:00Z") },
    ], now, 90);
    expect(find(f, "never-logged-in")?.detail).toContain("Never");
    expect(find(f, "never-logged-in")?.detail).not.toContain("Brand new");
    expect(find(f, "inactive-users")?.severity).toBe("warning");
    expect(find(f, "inactive-users")?.detail).toContain("Idle");
    expect(inactiveUserFindings([{ name: "Busy", email: "u@x.in", createdAt: old, lastLoginAt: now }], now, 90)[0].severity).toBe("ok");
  });
  it("demo password is critical on the live system only", () => {
    expect(demoPasswordFinding(["Priya"], false).severity).toBe("critical");
    expect(demoPasswordFinding(["Priya"], true).severity).toBe("ok");
    expect(demoPasswordFinding([], false).severity).toBe("ok");
  });
});

describe("configuration", () => {
  const good: ConfigSnapshot = { production: true, demoDatabase: false, showDemoLogins: false, seedDemo: false, authSecretLength: 48, cronSecret: true, smtp: true };
  it("all ok on a well set up server", () => {
    expect(worstSeverity(configFindings(good))).toBe("ok");
  });
  it("demo logins on production are critical", () => {
    expect(find(configFindings({ ...good, showDemoLogins: true }), "demo-logins")?.severity).toBe("critical");
    expect(find(configFindings({ ...good, production: false, showDemoLogins: true }), "demo-logins")?.severity).toBe("ok");
  });
  it("demo seeding on a real database is a warning", () => {
    expect(find(configFindings({ ...good, seedDemo: true }), "demo-seed")?.severity).toBe("warning");
    expect(find(configFindings({ ...good, seedDemo: true, demoDatabase: true }), "demo-seed")).toBeUndefined();
  });
  it("weak or missing secrets and no SMTP", () => {
    expect(find(configFindings({ ...good, authSecretLength: 10 }), "auth-secret")?.severity).toBe("critical");
    expect(find(configFindings({ ...good, production: false, authSecretLength: 0 }), "auth-secret")?.severity).toBe("warning");
    expect(find(configFindings({ ...good, cronSecret: false }), "cron-secret")?.severity).toBe("warning");
    expect(find(configFindings({ ...good, smtp: false }), "smtp")?.severity).toBe("warning");
  });
  it("version finding is informational", () => {
    const v = versionFinding({ version: "0.1.0", commit: "abcdef123456", environment: "production" });
    expect(v.severity).toBe("ok");
    expect(v.title).toBe("App Version 0.1.0, build abcdef1, production environment");
  });
});

describe("status, email rules and recipients", () => {
  const ok = { key: "a", severity: "ok" as const, title: "A", detail: "a" };
  const warn = { key: "b", severity: "warning" as const, title: "B", detail: "b" };
  const crit = { key: "c", severity: "critical" as const, title: "C", detail: "c" };
  it("worst severity and problems order", () => {
    expect(worstSeverity([ok])).toBe("ok");
    expect(worstSeverity([ok, warn])).toBe("warning");
    expect(worstSeverity([warn, crit, ok])).toBe("critical");
    expect(problems([ok, warn, crit]).map((f) => f.key)).toEqual(["c", "b"]);
    expect(problemSignature([warn, ok, crit])).toBe("b:warning|c:critical");
  });
  it("emails problems once a day per result, all clear once a week", () => {
    expect(shouldEmail({ status: "warning", signature: "b:warning", emailedTodaySignatures: [], emailedThisWeek: true })).toBe("problems");
    expect(shouldEmail({ status: "warning", signature: "b:warning", emailedTodaySignatures: ["b:warning"], emailedThisWeek: true })).toBeNull();
    expect(shouldEmail({ status: "critical", signature: "b:warning|c:critical", emailedTodaySignatures: ["b:warning"], emailedThisWeek: true })).toBe("problems");
    expect(shouldEmail({ status: "ok", signature: "", emailedTodaySignatures: [], emailedThisWeek: false })).toBe("weekly");
    expect(shouldEmail({ status: "ok", signature: "", emailedTodaySignatures: [], emailedThisWeek: true })).toBeNull();
  });
  it("with the daily summary on, emails an all clear once every day and problems as before", () => {
    const daily = { dailySummary: true, emailedThisWeek: true };
    expect(shouldEmail({ ...daily, status: "ok", signature: "", emailedTodaySignatures: [] })).toBe("daily");
    expect(shouldEmail({ ...daily, status: "ok", signature: "", emailedTodaySignatures: [""] })).toBeNull();
    // a problem emailed earlier today does not stop the all clear once it is fixed
    expect(shouldEmail({ ...daily, status: "ok", signature: "", emailedTodaySignatures: ["b:warning"] })).toBe("daily");
    expect(shouldEmail({ ...daily, status: "warning", signature: "b:warning", emailedTodaySignatures: [""] })).toBe("problems");
    expect(shouldEmail({ ...daily, status: "warning", signature: "b:warning", emailedTodaySignatures: ["b:warning"] })).toBeNull();
    expect(shouldEmail({ dailySummary: false, status: "ok", signature: "", emailedTodaySignatures: [], emailedThisWeek: false })).toBe("weekly");
  });
  it("daily all clear email says today", () => {
    const e = securityEmail({ findings: [ok], ranAt: new Date(), companyName: "LBE", period: "daily" });
    expect(e.subject).toBe("LBE CRM security check: all clear today");
    expect(e.html).toContain("found nothing wrong today");
    expect(securityEmail({ findings: [warn], ranAt: new Date(), companyName: "LBE", period: "daily" }).subject).toBe("LBE CRM security check: 1 thing needs attention");
  });
  it("week starts on Monday", () => {
    expect(weekStart("2026-12-01")).toBe("2026-11-30"); // Tuesday
    expect(weekStart("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // Sunday
  });
  it("parses recipients", () => {
    expect(parseRecipients("A@x.in, b@y.in; a@x.in\nbad, ")).toEqual({ valid: ["a@x.in", "b@y.in"], invalid: ["bad"] });
    expect(parseRecipients(undefined)).toEqual({ valid: [], invalid: [] });
  });
  it("email subject and body", () => {
    const e = securityEmail({ findings: [ok, warn, crit], ranAt: new Date("2026-12-01T02:30:00Z"), companyName: "LBE" });
    expect(e.subject).toBe("LBE CRM security check: 2 things need attention");
    expect(e.html.indexOf("Urgent:")).toBeLessThan(e.html.indexOf("Check:"));
    expect(securityEmail({ findings: [ok], ranAt: new Date(), companyName: "LBE" }).subject).toBe("LBE CRM security check: all clear this week");
    expect(securityEmail({ findings: [warn], ranAt: new Date(), companyName: "LBE" }).subject).toBe("LBE CRM security check: 1 thing needs attention");
    expect(e.subject + e.html).not.toMatch(/[–—]/);
  });
});
