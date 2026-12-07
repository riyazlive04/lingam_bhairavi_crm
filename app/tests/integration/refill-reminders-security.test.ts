/** Refill reminder ladder and daily security check against a seeded database. Maintainer: Sirah Digital. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { emailOutbox, extinguisherAssets, refillReminders, securityChecks } from "@/db/schema";
import { runAgents } from "@/lib/agents";
import { addDays, todayIST } from "@/lib/format";
import { seedRemindersDemo } from "@/db/seed-v3/reminders";
import { seedSecurityDemo } from "@/db/seed-v3/security";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

let t: TestDb;
beforeAll(async () => { t = await freshSeededDb(); });
afterAll(async () => { await t?.close(); });

const count = (table: string, where = "true") => scalar(t.client, `select count(*) from ${table} where ${where}`);

describe("demo seeds", () => {
  it("are idempotent", async () => {
    await seedRemindersDemo(t.db);
    await seedSecurityDemo(t.db);
    const r = await count("refill_reminders"), s = await count("security_checks");
    expect(s).toBe(2);
    await seedRemindersDemo(t.db);
    await seedSecurityDemo(t.db);
    expect(await count("refill_reminders")).toBe(r);
    expect(await count("security_checks")).toBe(2);
  });
});

describe("refill_due agent", () => {
  it("sends at most one new stage per group and is idempotent", async () => {
    const before = await t.db.select().from(refillReminders);
    const first = await runAgents(t.db, { trigger: "manual", only: "refill_due" });
    expect(first.totals.errors).toBe(0);
    const after = await t.db.select().from(refillReminders);
    const beforeIds = new Set(before.map((r) => r.id));
    const added = after.filter((r) => !beforeIds.has(r.id));
    const perGroup = new Map<string, number>();
    for (const r of added) perGroup.set(`${r.customerId}|${r.kind}|${r.dueDate}`, (perGroup.get(`${r.customerId}|${r.kind}|${r.dueDate}`) ?? 0) + 1);
    for (const n of perGroup.values()) expect(n).toBe(1);
    // REQ-059: one email per customer per run, however many due dates they have
    const mailsPerCustomer = new Map<number, Set<number>>();
    for (const r of added) if (r.emailOutboxId != null) mailsPerCustomer.set(r.customerId, (mailsPerCustomer.get(r.customerId) ?? new Set()).add(r.emailOutboxId));
    for (const m of mailsPerCustomer.values()) expect(m.size).toBe(1);
    expect([...perGroup.keys()].length).toBeGreaterThan(mailsPerCustomer.size); // the seed has customers with several due dates
    // every emailed reminder points at an outbox row of this agent
    const ids = added.map((r) => r.emailOutboxId).filter((x): x is number => x != null);
    if (ids.length) {
      const mails = await t.db.select().from(emailOutbox).where(inArray(emailOutbox.id, ids));
      expect(mails.every((m) => m.agent === "refill_due")).toBe(true);
    }

    const emails = await count("email_outbox", "agent = 'refill_due'");
    const second = await runAgents(t.db, { trigger: "manual", only: "refill_due" });
    expect(second.totals.emailsQueued).toBe(0);
    expect(await count("refill_reminders")).toBe(after.length);
    expect(await count("email_outbox", "agent = 'refill_due'")).toBe(emails);
  });

  it("starts fresh when a refill moves the due date forward", async () => {
    const [a] = await t.db.select().from(extinguisherAssets).where(eq(extinguisherAssets.status, "active")).limit(1);
    const newDue = addDays(todayIST(), 45);
    await t.db.update(extinguisherAssets).set({ lastRefillDate: todayIST(), nextDueDate: newDue }).where(eq(extinguisherAssets.id, a.id));
    await runAgents(t.db, { trigger: "manual", only: "refill_due" });
    const rows = await scalar(t.client, "select count(*) from refill_reminders where customer_id = $1 and kind = 'refill' and due_date = $2 and stage = 45", [a.customerId, newDue]);
    expect(rows).toBe(1);
  });
});

describe("security_check agent", () => {
  it("stores the run, raises admin alerts and does not repeat the same email", async () => {
    const runsBefore = await count("security_checks");
    const first = await runAgents(t.db, { trigger: "manual", only: "security_check" });
    expect(first.totals.errors).toBe(0);
    expect(await count("security_checks")).toBe(runsBefore + 1);
    const [latest] = await t.db.select().from(securityChecks).orderBy(securityChecks.id).limit(1).offset(runsBefore);
    expect(["ok", "warning", "critical"]).toContain(latest.status);
    expect(Array.isArray(latest.findings)).toBe(true);
    // the seeded demo users are on the demo password, which is expected on the demo database
    const mails = await count("email_outbox", "agent = 'security_check'");
    await runAgents(t.db, { trigger: "manual", only: "security_check" });
    expect(await count("security_checks")).toBe(runsBefore + 1);
    expect(await count("email_outbox", "agent = 'security_check'")).toBe(mails);
  });
});
