import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { alerts, auditLog, users } from "@/db/schema";
import { alertScope } from "@/lib/agents/scope";
import { addDays, todayIST } from "@/lib/format";
import { myPriorities } from "@/lib/my-priorities";
import { TEAM_TASK_DONE_AGENT } from "@/lib/team-task-rules";
import { completeTask, createTask, listTasks } from "@/lib/team-tasks";
import type { Role } from "@/lib/constants";
import { freshSeededDb, type TestDb } from "./helpers";

let t: TestDb;
beforeAll(async () => { t = await freshSeededDb(); });
afterAll(async () => { await t?.close(); });
const today = todayIST();

async function userOf(role: Role, skip = 0) {
  const rows = await t.db.select({ id: users.id, name: users.name, role: users.role }).from(users).where(and(eq(users.role, role), eq(users.active, true)));
  const u = rows[skip];
  return u ? { id: u.id, name: u.name, role: u.role as Role } : null;
}

describe("team tasks", () => {
  it("the owner gives a task; only that person sees it; done tells the owner", async () => {
    const owner = (await userOf("admin"))!;
    const sales = (await userOf("sales"))!;
    const other = await userOf("sales", 1) ?? (await userOf("accounts"))!;
    await expect(createTask(t.db, sales, { assigneeId: other.id, note: "Not allowed", dueDate: null })).rejects.toThrow(/owner/);

    const id = await createTask(t.db, owner, { assigneeId: sales.id, note: "Call Acme about the pending PO", dueDate: null });
    const seen = async (u: { id: number; role: Role }) => (await t.db.select({ id: alerts.id }).from(alerts).where(and(eq(alerts.id, id), alertScope(u)))).length;
    expect(await seen(sales)).toBe(1);
    expect(await seen(other)).toBe(0);
    expect(await seen(owner)).toBe(1);
    expect((await listTasks(t.db, { assigneeId: sales.id, status: "open" })).map((x) => x.id)).toContain(id);

    // undated task is still a priority on their Home
    const p = await myPriorities(t.db, sales, today);
    expect(p.items.find((i) => i.taskId === id)).toBeTruthy();

    await expect(completeTask(t.db, other, id, null)).rejects.toThrow(/not yours/);
    await completeTask(t.db, sales, id, "Called, PO coming Monday");
    const [done] = await t.db.select().from(alerts).where(eq(alerts.id, id));
    expect(done.status).toBe("done");
    expect(done.message).toContain("PO coming Monday");
    const notes = await t.db.select().from(alerts).where(and(eq(alerts.agent, TEAM_TASK_DONE_AGENT), eq(alerts.entityId, id)));
    expect(notes).toHaveLength(1);
    expect(notes[0].assignedUserId).toBe(owner.id);
    expect(notes[0].message).toContain("PO coming Monday");
    const trail = await t.db.select().from(auditLog).where(and(eq(auditLog.entityType, "team_task"), eq(auditLog.entityId, id)));
    expect(trail.map((a) => a.action).sort()).toEqual(["create", "update"]);
  });

  it("overdue tasks come before undated ones", async () => {
    const owner = (await userOf("admin"))!;
    const acc = (await userOf("accounts"))!;
    const undated = await createTask(t.db, owner, { assigneeId: acc.id, note: "Undated", dueDate: null });
    const late = await createTask(t.db, owner, { assigneeId: acc.id, note: "Late", dueDate: addDays(today, -2) });
    const p = await myPriorities(t.db, acc, today, 50);
    const ids = p.items.filter((i) => i.taskId).map((i) => i.taskId);
    expect(ids.indexOf(late)).toBeLessThan(ids.indexOf(undated));
  });
});

describe("priorities for every role", () => {
  it("runs for each role without error; the engineer gets no money", async () => {
    for (const role of ["admin", "sales", "accounts", "engineer", "store", "purchase", "operations", "coordinator"] as Role[]) {
      const u = await userOf(role);
      if (!u) continue;
      const p = await myPriorities(t.db, u, today);
      expect(p.items.length).toBeLessThanOrEqual(15);
      if (role === "engineer") expect(p.items.some((i) => i.kind === "To collect" || i.kind === "To pay" || i.kind === "Quote follow-up")).toBe(false);
    }
  });
});
