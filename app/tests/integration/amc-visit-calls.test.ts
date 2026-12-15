/**
 * AMC visit follow-up (Dec 2026): Not OK items on a visit report raise one service call for the visit,
 * under the contract (not chargeable, due within the contract's response time). Correcting the report
 * updates that call while it is open; a resolved call is left alone; an all-OK report raises nothing.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { amcContracts, amcVisits, customers, serviceCalls, users } from "@/db/schema";
import { addDays, todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let session: SessionUser;

vi.mock("@/db", () => ({ getDb: async () => t.db, isDemoDatabase: () => true }));
vi.mock("@/lib/auth", () => ({ getSession: async () => session, requireWrite: async () => session, requireUser: async () => session }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const { recordVisit } = await import("@/app/(app)/amc/actions");

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { const m = String((e as Error).message); if (m.startsWith("REDIRECT ")) return decodeURIComponent(m.slice(9)); throw e; }
  throw new Error("expected a redirect");
}

const today = todayIST();
let contractId: number;
let adminId: number;
let engineerId: number;

async function newVisit() {
  const [v] = await t.db.insert(amcVisits).values({ contractId, scheduledDate: today, status: "scheduled" }).returning({ id: amcVisits.id });
  return v.id;
}
function report(visitId: number, checklist: { item: string; ok: boolean; remark?: string }[]) {
  const f = new FormData();
  f.set("visitId", String(visitId));
  f.set("contractId", String(contractId));
  f.set("doneDate", today);
  f.set("checklist", JSON.stringify(checklist));
  return f;
}
const callsFor = (visitId: number) => t.db.select().from(serviceCalls).where(eq(serviceCalls.amcVisitId, visitId));

beforeAll(async () => {
  t = await freshSeededDb();
  [{ id: adminId }] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  [{ id: engineerId }] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "engineer")).limit(1);
  session = { id: adminId, role: "admin", name: "Owner", email: "owner@x" };
  const [c] = await t.db.select({ id: customers.id }).from(customers).limit(1);
  const [k] = await t.db.insert(amcContracts).values({
    number: "AMC-VISIT-1", customerId: c.id, startDate: addDays(today, -30), endDate: addDays(today, 335), value: 50000,
    status: "active", responseHours: 24, systems: ["fire_alarm"],
  }).returning({ id: amcContracts.id });
  contractId = k.id;
});
afterAll(async () => { await t?.close(); });

describe("Not OK items on an AMC visit raise a service call", () => {
  let visitId: number;

  it("raises one call for the visit, under the contract, listing the Not OK items", async () => {
    visitId = await newVisit();
    const url = await redirectOf(recordVisit(report(visitId, [
      { item: "Fire alarm: Panel battery", ok: false, remark: "Battery swollen" },
      { item: "Fire alarm: Hooters", ok: true },
      { item: "Fire alarm: Smoke detectors", ok: false },
    ])));
    const calls = await callsFor(visitId);
    expect(calls).toHaveLength(1);
    const sc = calls[0];
    expect(url).toContain(`2 items need attention: service call ${sc.number} raised`);
    expect(sc.contractId).toBe(contractId);
    expect(sc.chargeable).toBe(false);
    expect(sc.status).toBe("open");
    expect(sc.description).toContain("AMC-VISIT-1");
    expect(sc.description).toContain("- Fire alarm: Panel battery: Battery swollen");
    expect(sc.description).toContain("- Fire alarm: Smoke detectors");
    expect(sc.description).not.toContain("Hooters");
    expect(sc.dueBy!.getTime() - sc.raisedAt.getTime()).toBe(24 * 3600_000);
  });

  it("correcting the report updates the same open call instead of raising another", async () => {
    const url = await redirectOf(recordVisit(report(visitId, [
      { item: "Fire alarm: Panel battery", ok: false, remark: "Battery swollen, replace" },
      { item: "Fire alarm: Smoke detectors", ok: true },
    ])));
    const calls = await callsFor(visitId);
    expect(calls).toHaveLength(1);
    expect(url).toContain(`service call ${calls[0].number} updated`);
    expect(calls[0].description).toContain("Battery swollen, replace");
    expect(calls[0].description).not.toContain("Smoke detectors");
  });

  it("a resolved call is left as it is when the report is saved again", async () => {
    const [sc] = await callsFor(visitId);
    await t.db.update(serviceCalls).set({ status: "resolved", resolution: "Battery replaced" }).where(eq(serviceCalls.id, sc.id));
    const url = await redirectOf(recordVisit(report(visitId, [{ item: "Fire alarm: Panel battery", ok: false, remark: "changed text" }])));
    const after = await callsFor(visitId);
    expect(after).toHaveLength(1);
    expect(after[0].status).toBe("resolved");
    expect(after[0].description).not.toContain("changed text");
    expect(url).toContain(`service call ${sc.number} is already resolved`);
  });

  it("an all-OK report raises no call", async () => {
    const v = await newVisit();
    const url = await redirectOf(recordVisit(report(v, [{ item: "Fire alarm: Panel battery", ok: true }])));
    expect(await callsFor(v)).toHaveLength(0);
    expect(url).not.toContain("service call");
  });

  it("an engineer's report assigns the call to that engineer", async () => {
    session = { id: engineerId, role: "engineer", name: "Engineer", email: "eng@x" };
    const v = await newVisit();
    await redirectOf(recordVisit(report(v, [{ item: "Fire alarm: Hooters", ok: false }])));
    const [sc] = await callsFor(v);
    expect([sc.engineerId, sc.status]).toEqual([engineerId, "assigned"]);
    session = { id: adminId, role: "admin", name: "Owner", email: "owner@x" };
  });
});
