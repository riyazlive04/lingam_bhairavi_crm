/** Evening report email against a real (seeded) database: sends once a day, to the admins, and records the day. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const smtp = { on: true };
vi.mock("@/lib/email", async (orig) => {
  const real = await orig<typeof import("@/lib/email")>();
  return { ...real, smtpConfigured: () => smtp.on, flushOutbox: async () => ({ sent: 0, failed: 0 }) };
});

const { emailOutbox, settings } = await import("@/db/schema");
const { runEveningReport } = await import("@/lib/evening-report-server");
const { EVENING_REPORT_KEY } = await import("@/lib/evening-report");
const { freshSeededDb } = await import("./helpers");

let t: Awaited<ReturnType<typeof freshSeededDb>>;
beforeAll(async () => { t = await freshSeededDb(); }, 120_000);
afterAll(async () => { await t?.close(); });

const at = new Date("2026-12-17T14:05:00Z"); // 19:35 IST
const outbox = () => t.db.select().from(emailOutbox).where(eq(emailOutbox.agent, "evening_report"));

describe("runEveningReport", () => {
  it("does nothing while switched off", async () => {
    expect(await runEveningReport(t.db, { now: at })).toMatchObject({ sent: false, reason: "off" });
    expect(await outbox()).toHaveLength(0);
  });

  it("emails today's report to the chosen people once, after the time", async () => {
    const value = { enabled: true, time: "19:30", recipients: "owner@example.com, demo@lbe.local" };
    await t.db.insert(settings).values({ key: EVENING_REPORT_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    expect(await runEveningReport(t.db, { now: new Date("2026-12-17T13:50:00Z") })).toMatchObject({ sent: false, reason: "not_yet" });
    expect(await runEveningReport(t.db, { now: at })).toMatchObject({ sent: true, recipients: 1, date: "2026-12-17" });
    const rows = await outbox();
    expect(rows.map((r) => r.to)).toEqual(["owner@example.com"]);
    expect(rows[0].subject).toContain("Today's report");
    expect(rows[0].body).toContain("Where the business stands now");
    expect(await runEveningReport(t.db, { now: new Date("2026-12-17T14:20:00Z") })).toMatchObject({ sent: false, reason: "already_sent" });
    expect(await outbox()).toHaveLength(1);
  });

  it("sends nothing without email settings", async () => {
    smtp.on = false;
    try {
      expect(await runEveningReport(t.db, { now: new Date("2026-12-18T14:05:00Z") })).toMatchObject({ sent: false, reason: "no_smtp" });
      expect(await outbox()).toHaveLength(1);
    } finally { smtp.on = true; }
  });
});
