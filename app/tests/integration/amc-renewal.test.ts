import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { desc, eq } from "drizzle-orm";
import { amcContracts, users } from "@/db/schema";
import { runAgents } from "@/lib/agents";
import { addDays, todayIST } from "@/lib/format";
import type { SessionUser } from "@/lib/session";
import { insertContract } from "@/app/(app)/amc/_lib/contracts";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
let admin: SessionUser;
vi.mock("@/db", () => ({ getDb: async () => t.db }));
vi.mock("@/lib/auth", () => ({ getSession: async () => admin, requireWrite: async () => admin, requireUser: async () => admin }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); } }));
const { renewContract } = await import("@/app/(app)/amc/actions");

const renew = (id: number) => { const fd = new FormData(); fd.set("id", String(id)); return renewContract(fd); };
const statusOf = async (id: number) => (await t.db.select({ s: amcContracts.status }).from(amcContracts).where(eq(amcContracts.id, id)))[0].s;

let running: number;
beforeAll(async () => {
  t = await freshSeededDb();
  const [u] = await t.db.select({ id: users.id }).from(users).where(eq(users.role, "admin")).limit(1);
  admin = { id: u.id, role: "admin", name: "a", email: "a@x" };
  const [c] = await t.db.select().from(amcContracts).limit(1);
  const today = todayIST();
  running = (await t.db.transaction((tx) => insertContract(tx, {
    customerId: c.customerId, projectId: null, siteAddress: null, systems: ["fire_alarm"], scope: null,
    startDate: addDays(today, -330), endDate: addDays(today, 30), value: 40000, billingFrequency: "quarterly", visitsPerYear: 4,
    coverage: "non_comprehensive", responseHours: 24, engineerId: null, notes: null,
  }, u.id))).id;
});
afterAll(async () => { await t?.close(); });

describe("amc renewal (REQ-050/051): renewing early keeps the paid term running", () => {
  it("an early renewal leaves the current contract active and links the new one", async () => {
    await expect(renew(running)).rejects.toThrow(/REDIRECT \/amc\/\d+\?ok=/);
    expect(await statusOf(running)).toBe("active");
    const [n] = await t.db.select().from(amcContracts).orderBy(desc(amcContracts.id)).limit(1);
    expect(n.renewalOf).toBe(running);
  });

  it("a second renewal of the same contract is refused", async () => {
    await expect(renew(running)).rejects.toThrow(/err=.*already\+renewed|err=.*already%20renewed/);
    expect(await t.db.select().from(amcContracts).where(eq(amcContracts.renewalOf, running))).toHaveLength(1);
  });

  it("after its end date the agent marks it renewed, not expired", async () => {
    await t.db.update(amcContracts).set({ endDate: addDays(todayIST(), -1) }).where(eq(amcContracts.id, running));
    await runAgents(t.db, { trigger: "manual" });
    expect(await statusOf(running)).toBe("renewed");
  });
});
