/**
 * Team tasks and the personal priority list on Home: pure rules (unit-tested). Maintainer: Sirah Digital.
 * A task is a note the owner gives to one person, with an optional due date. It is stored as an alert
 * (agent "team_task", assigned to that person only), so no new table is needed.
 */
import { z } from "zod";
import type { Role } from "./constants";

export const TEAM_TASK_AGENT = "team_task";
/** The bell note the giver gets when a task is done. */
export const TEAM_TASK_DONE_AGENT = "team_task_done";

/** Who may give tasks: the owner / admin. */
export const canGiveTasks = (role: Role | undefined) => role === "admin";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
export const TaskInput = z.object({
  assigneeId: z.coerce.number({ error: "Pick a person" }).int().positive("Pick a person"),
  note: z.string().trim().min(3, "Write the task (at least 3 letters)").max(2000, "Keep the task under 2000 letters"),
  dueDate: z.string().trim().optional().transform((v) => (v ? v : null))
    .refine((v) => v == null || isoDate.test(v), "Pick a valid due date"),
});
export type TaskInput = z.infer<typeof TaskInput>;

export const TaskReply = z.object({ reply: z.string().trim().max(1000, "Keep the reply under 1000 letters").optional().transform((v) => v || null) });

/** Title shown in lists and the bell: the first line of the note, at most 200 letters. */
export function taskTitle(note: string): string {
  const first = note.trim().split(/\r?\n/)[0].trim();
  return first.length > 200 ? `${first.slice(0, 199)}…` : first;
}

export type PriorityBucket = "overdue" | "today" | "undated" | "upcoming";

/** Where an item falls: overdue, due today, no due date, or later. */
export function bucketOf(due: string | null | undefined, today: string): PriorityBucket {
  if (!due) return "undated";
  if (due < today) return "overdue";
  if (due === today) return "today";
  return "upcoming";
}

const BUCKET_ORDER: Record<PriorityBucket, number> = { overdue: 0, today: 1, undated: 2, upcoming: 3 };
const SEV: Record<string, number> = { critical: 0, warning: 1, info: 2 };

export type PriorityItem = {
  key: string;
  due: string | null;
  /** tasks come first inside a bucket */
  task?: boolean;
  severity?: string;
  /** for newest-first among undated items (ms since epoch) */
  createdAt?: number;
};

/**
 * Overdue first (oldest due first), then due today, then items with no due date (tasks first, newest first,
 * then by severity), then upcoming (soonest first). A task without a due date is still a priority.
 */
export function sortPriorities<T extends PriorityItem>(items: T[], today: string): T[] {
  return items.slice().sort((a, b) => {
    const ba = bucketOf(a.due, today), bb = bucketOf(b.due, today);
    if (ba !== bb) return BUCKET_ORDER[ba] - BUCKET_ORDER[bb];
    if (!!a.task !== !!b.task) return a.task ? -1 : 1;
    if (ba === "undated") {
      const s = (SEV[a.severity ?? "info"] ?? 2) - (SEV[b.severity ?? "info"] ?? 2);
      if (!a.task && s) return s;
      return (b.createdAt ?? 0) - (a.createdAt ?? 0);
    }
    if (a.due !== b.due) return (a.due ?? "").localeCompare(b.due ?? "");
    return (SEV[a.severity ?? "info"] ?? 2) - (SEV[b.severity ?? "info"] ?? 2);
  });
}

/** Unique key for a new task alert. */
export const taskKey = (assigneeId: number, now = Date.now(), rand = Math.random()) => `task:${assigneeId}:${now}:${Math.floor(rand * 1e6)}`;
