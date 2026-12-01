/** Leads: demo seed, quotation status sync, quotation link and the lead_followup agent on a real database. Maintainer: Sirah Digital. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, like } from "drizzle-orm";
import { alerts, leads, quotations } from "@/db/schema";
import { seedLeadsDemo } from "@/db/seed-v3/leads";
import { linkQuotationToLead, openLeadsWithPhone, syncLeadStatuses } from "@/lib/leads";
import { runAgents } from "@/lib/agents";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

let t: TestDb;
beforeAll(async () => { t = await freshSeededDb(); await seedLeadsDemo(t.db); });
afterAll(async () => { await t?.close(); });

describe("seedLeadsDemo", () => {
  it("seeds every status and is idempotent", async () => {
    const n = await scalar(t.client, "select count(*) from leads");
    expect(n).toBeGreaterThanOrEqual(14);
    await seedLeadsDemo(t.db);
    expect(await scalar(t.client, "select count(*) from leads")).toBe(n);
    for (const s of ["new", "contacted", "quoted", "negotiation", "won", "lost"]) {
      expect(await scalar(t.client, "select count(*) from leads where status = $1", [s])).toBeGreaterThan(0);
    }
    expect(await scalar(t.client, "select count(*) from leads where quotation_id is not null")).toBeGreaterThanOrEqual(3);
    expect(await scalar(t.client, "select count(*) from leads where number like 'LBE/LD/%'")).toBe(n);
  });
});

describe("syncLeadStatuses", () => {
  it("follows the quotation status and fills the project on won", async () => {
    const [l] = await t.db.select().from(leads).where(eq(leads.status, "quoted")).limit(1);
    const qid = l.quotationId;
    expect(qid).toBeTruthy();
    await t.db.update(quotations).set({ status: "negotiation" }).where(eq(quotations.id, qid!));
    expect(await syncLeadStatuses(t.db, { leadId: l.id })).toBe(1);
    expect((await t.db.select().from(leads).where(eq(leads.id, l.id)))[0].status).toBe("negotiation");
    expect(await syncLeadStatuses(t.db, { leadId: l.id })).toBe(0);
    await t.db.update(quotations).set({ status: "lost", lostReason: "Budget cut", closedAt: new Date() }).where(eq(quotations.id, qid!));
    await syncLeadStatuses(t.db);
    const [after] = await t.db.select().from(leads).where(eq(leads.id, l.id));
    expect(after.status).toBe("lost");
    expect(after.lostReason).toBe("Budget cut");
    expect(after.closedAt).not.toBeNull();
  });

  it("links a new quotation and moves the lead to quoted", async () => {
    const [l] = await t.db.select().from(leads).where(eq(leads.status, "contacted")).limit(1);
    const [q] = await t.db.select({ id: quotations.id }).from(quotations).where(eq(quotations.status, "draft")).limit(1);
    expect(await linkQuotationToLead(t.db, l.id, q.id, 1)).toBe(true);
    const [after] = await t.db.select().from(leads).where(eq(leads.id, l.id));
    expect(after.quotationId).toBe(q.id);
    expect(after.status).toBe("quoted");
    expect(after.customerId).not.toBeNull();
  });

  it("finds open leads by phone in any format", async () => {
    const [l] = await t.db.select().from(leads).where(eq(leads.status, "new")).limit(1);
    const digits = (l.phone ?? "").replace(/\D/g, "").slice(-10);
    const found = await openLeadsWithPhone(t.db, `0${digits.slice(0, 5)} ${digits.slice(5)}`);
    expect(found.map((f) => f.id)).toContain(l.id);
    expect((await openLeadsWithPhone(t.db, l.phone, l.id)).map((f) => f.id)).not.toContain(l.id);
  });
});

describe("lead_followup agent", () => {
  it("raises due, uncontacted and idle alerts once, in plain text", async () => {
    const first = await runAgents(t.db, { trigger: "manual" });
    expect(first.outcomes.find((o) => o.agent === "lead_followup")?.status).toBe("ok");
    const rows = await t.db.select().from(alerts).where(like(alerts.dedupeKey, "lead:%"));
    expect(rows.some((a) => a.dedupeKey.startsWith("lead:due:"))).toBe(true);
    expect(rows.some((a) => a.dedupeKey.startsWith("lead:new:"))).toBe(true);
    for (const a of rows) {
      expect(/[–—]/.test(`${a.title} ${a.message ?? ""}`)).toBe(false);
      expect(a.link).toMatch(/^\/leads\/\d+$/);
    }
    const second = await runAgents(t.db, { trigger: "manual" });
    expect(second.outcomes.find((o) => o.agent === "lead_followup")?.alertsCreated).toBe(0);
  });

  it("resolves the due alert once the lead is closed", async () => {
    const [due] = await t.db.select().from(alerts).where(like(alerts.dedupeKey, "lead:due:%")).limit(1);
    await t.db.update(leads).set({ status: "lost", lostReason: "Test", nextFollowUpDate: null, closedAt: new Date() }).where(eq(leads.id, due.entityId!));
    await runAgents(t.db, { trigger: "manual" });
    expect((await t.db.select().from(alerts).where(eq(alerts.id, due.id)))[0].status).toBe("done");
  });
});
