/** Evening report email: settings, recipients, timing, the HTML, and the cron endpoint's bearer gate. Maintainer: Sirah Digital. */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EVENING_DEFAULTS, eveningDecision, eveningRecipients, eveningReportEmail, istClock, parseEveningSettings, validEveningTime,
} from "@/lib/evening-report";
import { cronAuthorized } from "@/lib/cron-auth";
import type { OwnerReport } from "@/lib/owner-report";

const report = (over: Partial<OwnerReport> = {}): OwnerReport => ({
  range: { from: "2026-12-17", to: "2026-12-17" },
  leads: { created: 2, lost: 0, open: 14, followOverdue: 3, list: [
    { id: 1, number: "LBE/LD/2026-27/0101", name: "Ravi", company: "Kavya <Textiles>", source: "website", status: "new" },
  ] },
  visits: { done: 1, planned: 2, missed: 1 },
  surveys: 1,
  quotes: { sent: 3, sentValue: 450000, won: 1, wonValue: 125000, lost: 0, lostValue: 0, awaitingApproval: 2, wonList: [
    { id: 7, number: "LBE/Q/2026-27/0019", customer: "Hosur Foods", project: "Warehouse hydrant", value: 125000 },
  ] },
  orders: { count: 1, value: 125000, list: [{ id: 4, number: "LBE/SO/2026-27/0004", customer: "Hosur Foods", value: 125000, po: "PO-88" }] },
  invoiced: { count: 2, value: 236000 },
  received: { count: 1, value: 100000 },
  paidOut: { count: 1, value: 40000 },
  expenses: { count: 2, value: 5000, pending: 1 },
  bills: { count: 1, value: 40000 },
  deliveries: 1,
  position: {
    pipeline: 1800000, pipelineCount: 9, receivable: 950000, receivableOverdue: 300000, receivableOver90: 50000, payable: 200000, payableOverdue: 0,
    topDebtors: [{ id: 11, name: "Sri Balaji Mills", netDue: 400000, overdue: 150000 }],
  },
  ...over,
});

describe("evening report settings", () => {
  it("defaults to off at 19:30 with no typed recipients", () => {
    expect(parseEveningSettings(undefined)).toEqual(EVENING_DEFAULTS);
    expect(parseEveningSettings({ enabled: "yes", time: "03:00", recipients: 5 })).toEqual(EVENING_DEFAULTS);
    expect(parseEveningSettings({ enabled: true, time: "20:15", recipients: "a@b.com" })).toEqual({ enabled: true, time: "20:15", recipients: "a@b.com" });
  });
  it("accepts times inside the evening window only", () => {
    expect(validEveningTime("19:30")).toBe(true);
    expect(validEveningTime("17:00")).toBe(true);
    expect(validEveningTime("23:45")).toBe(true);
    expect(validEveningTime("16:59")).toBe(false);
    expect(validEveningTime("23:50")).toBe(false);
    expect(validEveningTime("7:30")).toBe(false);
  });
});

describe("eveningRecipients", () => {
  const admins = [
    { email: "jagan@lbe.in", active: true },
    { email: "admin@lbe.local", active: true },
    { email: "JAGAN@lbe.in", active: true },
    { email: "old@lbe.in", active: false },
    { email: null, active: true },
  ];
  it("defaults to active admins with a real email, skipping .local and duplicates", () => {
    expect(eveningRecipients({ recipients: "" }, admins)).toEqual({ emails: ["jagan@lbe.in"], fromDefault: true });
  });
  it("uses the typed list when there is one, still skipping .local", () => {
    expect(eveningRecipients({ recipients: "owner@lbe.in, demo@lbe.local; accounts@lbe.in" }, admins))
      .toEqual({ emails: ["owner@lbe.in", "accounts@lbe.in"], fromDefault: false });
  });
  it("falls back to the admins when every typed address is unusable", () => {
    expect(eveningRecipients({ recipients: "demo@lbe.local" }, admins).fromDefault).toBe(true);
  });
});

describe("eveningDecision", () => {
  // 14:00 UTC = 19:30 IST
  const at = (utc: string) => new Date(`2026-12-17T${utc}:00Z`);
  const on = { ...EVENING_DEFAULTS, enabled: true };
  const base = { settings: on, lastSentDate: null, recipients: 1, smtp: true };
  it("reads the IST clock", () => {
    expect(istClock(at("14:00"))).toEqual({ date: "2026-12-17", time: "19:30" });
    expect(istClock(new Date("2026-12-17T19:00:00Z"))).toEqual({ date: "2026-12-18", time: "00:30" });
  });
  it("sends once a day after the chosen time, when switched on", () => {
    expect(eveningDecision({ ...base, now: at("14:00") })).toEqual({ send: true, date: "2026-12-17" });
    expect(eveningDecision({ ...base, now: at("13:45") })).toMatchObject({ send: false, reason: "not_yet" });
    expect(eveningDecision({ ...base, now: at("14:15"), lastSentDate: "2026-12-17" })).toMatchObject({ send: false, reason: "already_sent" });
    expect(eveningDecision({ ...base, now: at("14:15"), lastSentDate: "2026-12-16" })).toMatchObject({ send: true });
  });
  it("does nothing when off, with nobody to send to, or without email settings", () => {
    expect(eveningDecision({ ...base, settings: EVENING_DEFAULTS, now: at("14:00") })).toMatchObject({ send: false, reason: "off" });
    expect(eveningDecision({ ...base, recipients: 0, now: at("14:00") })).toMatchObject({ send: false, reason: "no_recipients" });
    expect(eveningDecision({ ...base, smtp: false, now: at("14:00") })).toMatchObject({ send: false, reason: "no_smtp" });
  });
  it("a manual send ignores the switch, the time and today's earlier send, but still needs email settings", () => {
    expect(eveningDecision({ ...base, settings: EVENING_DEFAULTS, lastSentDate: "2026-12-17", now: at("06:00"), force: true })).toMatchObject({ send: true });
    expect(eveningDecision({ ...base, smtp: false, now: at("06:00"), force: true })).toMatchObject({ send: false, reason: "no_smtp" });
  });
});

describe("eveningReportEmail", () => {
  const mail = eveningReportEmail(report(), { companyName: "Linga Bhairavi Enterprise", date: "2026-12-17", appUrl: "https://crm.example.com/" });
  it("puts the day's money in the subject", () => {
    expect(mail.subject).toContain("Today's report");
    expect(mail.subject).toContain("Linga Bhairavi Enterprise");
    expect(mail.subject).toMatch(/collected ₹1,00,000/);
    expect(mail.subject).toMatch(/invoiced ₹2,36,000/);
  });
  it("carries the same sections and figures as the screen", () => {
    for (const s of ["Money", "Sales", "Leads and site work", "Where the business stands now", "Cash in less cash out", "Needs you"]) expect(mail.html).toContain(s);
    expect(mail.html).toContain("₹55,000"); // 1,00,000 in less 40,000 paid and 5,000 expenses
    expect(mail.html).toContain("LBE/Q/2026-27/0019, Hosur Foods");
    expect(mail.html).toContain("PO PO-88");
    expect(mail.html).toContain("Sri Balaji Mills");
    expect(mail.html).toContain("2 quote approvals, 3 late follow-ups, 1 missed visits");
    expect(mail.html).toContain("1 waiting for approval");
  });
  it("escapes names and links to the report screen", () => {
    expect(mail.html).toContain("Kavya &lt;Textiles&gt;");
    expect(mail.html).not.toContain("<Textiles>");
    expect(mail.html).toContain('href="https://crm.example.com/reports/owner"');
  });
  it("reads well on a quiet day and without an app address", () => {
    const quiet = eveningReportEmail(report({
      leads: { created: 0, lost: 0, open: 0, followOverdue: 0, list: [] },
      quotes: { sent: 0, sentValue: 0, won: 0, wonValue: 0, lost: 0, lostValue: 0, awaitingApproval: 0, wonList: [] },
      orders: { count: 0, value: 0, list: [] },
    }), { companyName: "LBE", date: "2026-12-17" });
    expect(quiet.html).not.toContain("Quotes won");
    expect(quiet.html).toContain("Open Reports, then Owner's report");
  });
  it("uses plain wording: no em dashes", () => {
    expect(mail.html).not.toContain("—");
    expect(mail.subject).not.toContain("—");
  });
});

describe("cron bearer gate", () => {
  it("accepts only the exact bearer secret", () => {
    expect(cronAuthorized("Bearer s3cret", "s3cret")).toBe(true);
    expect(cronAuthorized("Bearer wrong", "s3cret")).toBe(false);
    expect(cronAuthorized("s3cret", "s3cret")).toBe(false);
    expect(cronAuthorized(null, "s3cret")).toBe(false);
  });
  it("refuses everything when the server has no CRON_SECRET", () => {
    expect(cronAuthorized("Bearer ", "")).toBe(false);
    expect(cronAuthorized("Bearer undefined", undefined)).toBe(false);
  });
});

describe("GET /api/cron/evening-report", () => {
  const run = vi.fn(async () => ({ sent: false as const, date: "2026-12-17", reason: "off", note: "The evening report is switched off" }));
  vi.doMock("@/db", () => ({ getDb: async () => ({}) }));
  vi.doMock("@/lib/evening-report-server", () => ({ runEveningReport: run }));
  const call = async (auth?: string) => {
    const { GET } = await import("@/app/api/cron/evening-report/route");
    const { NextRequest } = await import("next/server");
    return GET(new NextRequest("http://app:3000/api/cron/evening-report", { headers: auth ? { authorization: auth } : {} }));
  };
  afterEach(() => { vi.unstubAllEnvs(); run.mockClear(); });

  it("returns 401 without the bearer secret and never runs", async () => {
    vi.stubEnv("CRON_SECRET", "cron-test-secret");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer nope")).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });
  it("returns 401 when the server has no CRON_SECRET", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
  });
  it("runs the check with the right secret and reports the outcome", async () => {
    vi.stubEnv("CRON_SECRET", "cron-test-secret");
    const res = await call("Bearer cron-test-secret");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, sent: false, reason: "off" });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
