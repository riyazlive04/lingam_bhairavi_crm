import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { alerts, auditLog, customers, fittingEntries, leads, projects, salesOrderLines, salesOrders, siteSurveys, siteVisits, users } from "@/db/schema";
import { alertScope } from "@/lib/agents/scope";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser | null = null;
vi.mock("@/db", () => ({ getDb: async () => t.db }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session }));
const V = await import("@/app/(app)/site-visits/_lib/visits");
const F = await import("@/app/(app)/projects/_lib/fitting");
const SF = await import("@/app/(app)/site-surveys/_lib/files");
const { GET } = await import("@/app/(app)/site-surveys/[id]/files/[fileId]/route");

const TODAY = "2026-12-17";
type U = { id: number; role: "admin" | "sales" | "engineer"; name: string };
let admin: U, sales: U, eng1: U, eng2: U;
let leadId: number;

beforeAll(async () => {
  t = await freshSeededDb();
  const us = await t.db.select({ id: users.id, role: users.role, name: users.name, email: users.email }).from(users);
  const pick = (email: string) => { const u = us.find((x) => x.email === email)!; return { id: u.id, role: u.role, name: u.name } as U; };
  admin = { ...us.find((u) => u.role === "admin")!, role: "admin" } as U;
  sales = { ...us.find((u) => u.role === "sales")!, role: "sales" } as U;
  eng1 = pick("engineer@lbe.demo");
  eng2 = pick("engineer2@lbe.demo");
  await t.db.update(users).set({ systems: ["fire_alarm", "pa_system"] }).where(eq(users.id, eng2.id));
  const [l] = await t.db.insert(leads).values({ number: "L/T/1", name: "Ravi", company: "Sri Murugan Hall", phone: "9442000999", city: "Hosur", source: "phone" }).returning({ id: leads.id });
  leadId = l.id;
});
afterAll(async () => { await t?.close(); });

describe("site visits (REQ-092)", () => {
  let visitId: number;

  it("lists engineers with their system tags", async () => {
    const list = await V.listEngineers(t.db, TODAY);
    expect(list.find((e) => e.id === eng2.id)?.systems).toEqual(["fire_alarm", "pa_system"]);
    expect(list.every((e) => e.openVisitsOnDay === 0)).toBe(true);
  });

  it("Sales assigns from a lead: details come from the lead, the engineer is alerted, and it is audited", async () => {
    visitId = await V.assignVisit(t.db, sales, { leadId, engineerId: eng2.id, visitDate: TODAY, timeSlot: "morning", systems: ["fire_alarm", "bogus"], notes: "Ask for Ravi" }, TODAY);
    const [v] = await t.db.select().from(siteVisits).where(eq(siteVisits.id, visitId));
    expect(v).toMatchObject({ siteName: "Sri Murugan Hall", phone: "9442000999", address: "Hosur", contactName: "Ravi", systems: ["fire_alarm"], status: "scheduled", assignedBy: sales.id });
    const [a] = await t.db.select().from(alerts).where(eq(alerts.dedupeKey, V.visitAlertKey(visitId)));
    expect(a).toMatchObject({ status: "open", assignedUserId: eng2.id, assignedRole: "admin", dueDate: TODAY });
    const audits = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "site_visit"), eq(auditLog.entityId, visitId)));
    expect(audits.map((x) => x.action)).toContain("create");
  });

  it("only the assigned engineer (and the owner) see the visit alert", async () => {
    const visible = async (u: U) => (await t.db.select({ id: alerts.id }).from(alerts)
      .where(and(eq(alerts.dedupeKey, V.visitAlertKey(visitId)), alertScope(u)))).length;
    expect(await visible(eng2)).toBe(1);
    expect(await visible(eng1)).toBe(0);
    expect(await visible(admin)).toBe(1);
  });

  it("refuses engineers assigning, past dates and non-engineers", async () => {
    await expect(V.assignVisit(t.db, eng1, { leadId, engineerId: eng1.id, visitDate: TODAY, timeSlot: "any", systems: [] }, TODAY)).rejects.toThrow(/Only Sales, Operations or the Owner/);
    await expect(V.assignVisit(t.db, sales, { leadId, engineerId: eng1.id, visitDate: "2026-12-01", timeSlot: "any", systems: [] }, TODAY)).rejects.toThrow(/past/);
    await expect(V.assignVisit(t.db, sales, { leadId, engineerId: sales.id, visitDate: TODAY, timeSlot: "any", systems: [] }, TODAY)).rejects.toThrow(/site engineer/);
  });

  it("shows today's visit in the engineer's due list", async () => {
    expect((await V.dueVisitsFor(t.db, eng2.id, TODAY)).map((v) => v.id)).toEqual([visitId]);
    expect(await V.dueVisitsFor(t.db, eng1.id, TODAY)).toEqual([]);
  });

  it("the engineer reschedules; another engineer cannot touch it", async () => {
    await expect(V.rescheduleVisit(t.db, eng1, visitId, { visitDate: "2026-12-18", timeSlot: "any" }, TODAY)).rejects.toThrow(/cannot change/);
    await V.rescheduleVisit(t.db, eng2, visitId, { visitDate: "2026-12-18", timeSlot: "afternoon", reason: "Customer asked" }, TODAY);
    const [v] = await t.db.select().from(siteVisits).where(eq(siteVisits.id, visitId));
    expect(v).toMatchObject({ visitDate: "2026-12-18", timeSlot: "afternoon", rescheduled: 1 });
    expect(v.outcome).toMatch(/Customer asked/);
    const [a] = await t.db.select().from(alerts).where(eq(alerts.dedupeKey, V.visitAlertKey(visitId)));
    expect(a.dueDate).toBe("2026-12-18");
  });

  it("starting a survey from the visit links it and marks it visited", async () => {
    const [s] = await t.db.insert(siteSurveys).values({ number: "SS/T/9", projectName: "Hall", leadId }).returning({ id: siteSurveys.id });
    await V.linkVisitSurvey(t.db, eng2.id, visitId, s.id);
    const [v] = await t.db.select().from(siteVisits).where(eq(siteVisits.id, visitId));
    expect(v).toMatchObject({ status: "visited", surveyId: s.id });
    const [a] = await t.db.select().from(alerts).where(eq(alerts.dedupeKey, V.visitAlertKey(visitId)));
    expect(a.status).toBe("done");
    await expect(V.cancelVisit(t.db, sales, visitId, "No longer needed")).rejects.toThrow(/Only a scheduled visit/);
  });

  it("cancel needs a reason; mark visited works on a fresh one", async () => {
    const [c] = await t.db.select({ id: customers.id }).from(customers).limit(1);
    const id2 = await V.assignVisit(t.db, admin, { customerId: c.id, engineerId: eng1.id, visitDate: TODAY, timeSlot: "any", systems: [] }, TODAY);
    await expect(V.cancelVisit(t.db, eng1, id2, "")).rejects.toThrow(/why/);
    await V.markVisited(t.db, eng1, id2, "Measured the pump room");
    const [v] = await t.db.select().from(siteVisits).where(eq(siteVisits.id, id2));
    expect(v).toMatchObject({ status: "visited", outcome: "Measured the pump room" });
    expect(v.visitedAt).toBeTruthy();
  });
});

describe("engineer alerts without refills (REQ-093)", () => {
  it("hides refill_due alerts from the engineer, not from sales or the owner", async () => {
    await t.db.insert(alerts).values({ agent: "refill_due", severity: "warning", title: "Refill due", dedupeKey: "rf:test:1", assignedRole: null, status: "open" });
    const count = async (u: U) => (await t.db.select({ id: alerts.id }).from(alerts).where(and(eq(alerts.dedupeKey, "rf:test:1"), alertScope(u)))).length;
    expect(await count(eng1)).toBe(0);
    expect(await count(sales)).toBe(1);
    expect(await count(admin)).toBe(1);
  });
});

describe("fitting line by line", () => {
  let projectId: number, l1: number, l2: number;
  beforeAll(async () => {
    const [c] = await t.db.select({ id: customers.id }).from(customers).limit(1);
    const [p] = await t.db.insert(projects).values({ code: "PRJ/T/1", name: "Fit test", customerId: c.id, engineerId: eng1.id }).returning({ id: projects.id });
    projectId = p.id;
    const [o] = await t.db.insert(salesOrders).values({ number: "SO/T/1", customerId: c.id, projectId, orderDate: TODAY, status: "open" }).returning({ id: salesOrders.id });
    const lines = await t.db.insert(salesOrderLines).values([
      { orderId: o.id, sortOrder: 1, description: "GI pipe 80 NB", qty: 100, uom: "Mtr", rate: 900 },
      { orderId: o.id, sortOrder: 2, description: "Hydrant valve", qty: 4, uom: "Nos", rate: 5000 },
    ]).returning({ id: salesOrderLines.id });
    [l1, l2] = lines.map((x) => x.id);
  });

  it("records fitted to date, keeps history, and gives progress without rates", async () => {
    const r = await F.recordFitting(t.db, eng1.id, projectId, TODAY, [{ lineId: l1, qtyToDate: 50, remarks: "Ground floor done" }, { lineId: l2, qtyToDate: 4 }]);
    expect(r).toEqual({ saved: 2, warnings: [] });
    const f = await F.loadFitting(t.db, projectId);
    expect(f.lines.map((l) => [l.description, l.fittedQty, l.pct])).toEqual([["GI pipe 80 NB", 50, 50], ["Hydrant valve", 4, 100]]);
    expect(f.overall).toBe(75);
    expect(f.lines[0]).toMatchObject({ lastRemarks: "Ground floor done", lastDate: TODAY });
    expect(Object.keys(f.lines[0])).not.toContain("rate");
  });

  it("warns on over-fitting but still saves; unchanged lines are skipped", async () => {
    const r = await F.recordFitting(t.db, eng1.id, projectId, TODAY, [{ lineId: l1, qtyToDate: 110 }, { lineId: l2, qtyToDate: 4 }]);
    expect(r.saved).toBe(1);
    expect(r.warnings[0]).toMatch(/GI pipe 80 NB: Fitted 10 Mtr more than ordered/);
    expect((await t.db.select().from(fittingEntries).where(eq(fittingEntries.orderLineId, l1))).length).toBe(2);
  });

  it("refuses lines of another project and negative quantities", async () => {
    await expect(F.recordFitting(t.db, eng1.id, projectId + 999, TODAY, [{ lineId: l1, qtyToDate: 1 }])).rejects.toThrow(/does not belong/);
    await expect(F.recordFitting(t.db, eng1.id, projectId, TODAY, [{ lineId: l1, qtyToDate: -1 }])).rejects.toThrow(/0 or more/);
  });
});

describe("CAD drawings on a survey", () => {
  it("a DWG is stored and served as a download", async () => {
    const [s] = await t.db.insert(siteSurveys).values({ number: "SS/T/CAD", projectName: "CAD" }).returning({ id: siteSurveys.id });
    const dwg = new Uint8Array([...Buffer.from("AC1027"), 0, 0, 0, 1]);
    const fid = await SF.addSurveyFile(t.db, eng1.id, s.id, "layout.dwg", dwg);
    session = { id: eng1.id, role: "engineer", name: eng1.name, email: "engineer@lbe.demo" } as SessionUser;
    const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: String(s.id), fileId: String(fid) }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/acad");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment;/);
  });
});
