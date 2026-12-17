import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { alerts, users } from "@/db/schema";
import { audit } from "@/lib/audit";
import { fmtDate } from "@/lib/format";
import type { Role } from "@/lib/constants";
import { TEAM_TASK_AGENT, TEAM_TASK_DONE_AGENT, canGiveTasks, taskKey, taskTitle, type TaskInput } from "./team-task-rules";

/**
 * Team tasks (17 Dec): the owner gives a note to one person in one step; it shows on that person's Home as a
 * priority; they mark it done (with an optional reply) and the giver gets a bell note. Stored in `alerts`
 * (agent "team_task", assigned to the person only, giver in entityId with entityType "user"). Audited.
 * Not an automation agent, so the daily run never closes these. Maintainer: Sirah Digital.
 */

export class TaskError extends Error {}

type Actor = { id: number; name: string; role: Role };

export async function createTask(db: DB, giver: Actor, d: TaskInput): Promise<number> {
  if (!canGiveTasks(giver.role)) throw new TaskError("Only the owner can give tasks");
  const [who] = await db.select({ id: users.id, name: users.name, active: users.active }).from(users).where(eq(users.id, d.assigneeId));
  if (!who || !who.active) throw new TaskError("Pick an active team member");
  const [row] = await db.insert(alerts).values({
    agent: TEAM_TASK_AGENT, dedupeKey: taskKey(who.id), status: "open", severity: "warning",
    title: taskTitle(d.note), message: `${d.note}\n\nFrom ${giver.name}${d.dueDate ? `, due ${fmtDate(d.dueDate)}` : ""}.`,
    link: "/tasks", entityType: "user", entityId: giver.id, assignedRole: null, assignedUserId: who.id, dueDate: d.dueDate,
  }).returning({ id: alerts.id });
  await audit(db, giver.id, "create", "team_task", row.id, { assigneeId: who.id, assignee: who.name, dueDate: d.dueDate, note: d.note.slice(0, 500) });
  return row.id;
}

/** Tells the giver a task was done (one bell note per completion). */
async function notifyGiver(db: DB, task: { id: number; title: string; entityId: number | null }, doneBy: string, reply: string | null) {
  if (!task.entityId) return;
  await db.insert(alerts).values({
    agent: TEAM_TASK_DONE_AGENT, dedupeKey: `task-done:${task.id}:${Date.now()}`, status: "open", severity: "info",
    title: `${doneBy} finished: ${task.title}`.slice(0, 200), message: reply ? `Reply: ${reply}` : "Marked done without a reply.",
    link: "/tasks?status=done", entityType: "team_task", entityId: task.id, assignedRole: null, assignedUserId: task.entityId,
  }).onConflictDoNothing({ target: alerts.dedupeKey });
}

/** The person it was given to (or the admin) marks it done; the giver is told. */
export async function completeTask(db: DB, user: Actor, id: number, reply: string | null): Promise<void> {
  const [t] = await db.select().from(alerts).where(and(eq(alerts.id, id), eq(alerts.agent, TEAM_TASK_AGENT)));
  if (!t) throw new TaskError("Task not found");
  if (t.assignedUserId !== user.id && user.role !== "admin") throw new TaskError("This task is not yours");
  if (t.status === "done") throw new TaskError("This task is already done");
  const message = reply ? `${t.message ?? ""}\n\nReply from ${user.name}: ${reply}` : t.message;
  const r = await db.update(alerts).set({ status: "done", resolvedAt: new Date(), snoozedUntil: null, message })
    .where(and(eq(alerts.id, id), inArray(alerts.status, ["open", "snoozed"]))).returning({ id: alerts.id });
  if (!r.length) throw new TaskError("This task is already done");
  await audit(db, user.id, "update", "team_task", id, { status: "done", reply });
  if (t.entityId !== user.id) await notifyGiver(db, t, user.name, reply);
}

/** After a generic "Done" on the Alerts screen: tell the givers of any tasks among them. */
export async function notifyTasksDone(db: DB, user: Actor, ids: number[]) {
  if (!ids.length) return;
  const rows = await db.select().from(alerts).where(and(inArray(alerts.id, ids), eq(alerts.agent, TEAM_TASK_AGENT)));
  for (const t of rows) {
    await audit(db, user.id, "update", "team_task", t.id, { status: "done" });
    if (t.entityId !== user.id) await notifyGiver(db, t, user.name, null);
  }
}

export type TaskRow = Awaited<ReturnType<typeof listTasks>>[number];

/** Tasks for one person (assigneeId) or everyone (admin overview); open (incl. snoozed) or done. */
export async function listTasks(db: DB, opts: { assigneeId?: number; status: "open" | "done"; limit?: number }) {
  const assignee = sql<string | null>`(select ${users.name} from ${users} where ${users.id} = ${alerts.assignedUserId})`;
  const giver = sql<string | null>`(select u2.name from users u2 where u2.id = ${alerts.entityId})`;
  return db.select({
    id: alerts.id, title: alerts.title, message: alerts.message, dueDate: alerts.dueDate, status: alerts.status, createdAt: alerts.createdAt,
    resolvedAt: alerts.resolvedAt, assigneeId: alerts.assignedUserId, assignee, giverId: alerts.entityId, giver,
  }).from(alerts)
    .where(and(eq(alerts.agent, TEAM_TASK_AGENT), opts.status === "open" ? inArray(alerts.status, ["open", "snoozed"]) : eq(alerts.status, "done"),
      opts.assigneeId ? eq(alerts.assignedUserId, opts.assigneeId) : undefined))
    .orderBy(...(opts.status === "done" ? [desc(alerts.resolvedAt)] : [sql`${alerts.dueDate} asc nulls last`, desc(alerts.createdAt)]))
    .limit(opts.limit ?? 200);
}

/** Active people a task can go to (everyone except the giver). */
export async function taskAssignees(db: DB, exceptId: number) {
  const rows = await db.select({ id: users.id, name: users.name, role: users.role }).from(users).where(eq(users.active, true)).orderBy(users.name);
  return rows.filter((u) => u.id !== exceptId);
}
