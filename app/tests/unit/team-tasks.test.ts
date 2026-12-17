import { describe, expect, it } from "vitest";
import { TaskInput, bucketOf, canGiveTasks, sortPriorities, taskTitle } from "@/lib/team-task-rules";
import { canActOnAlert } from "@/lib/agents/scope";

const today = "2026-12-17";

describe("team tasks: input", () => {
  it("due date is optional", () => {
    expect(TaskInput.parse({ assigneeId: "4", note: "Call Acme", dueDate: "" })).toEqual({ assigneeId: 4, note: "Call Acme", dueDate: null });
    expect(TaskInput.parse({ assigneeId: 4, note: "Call Acme", dueDate: "2026-12-20" }).dueDate).toBe("2026-12-20");
  });
  it("needs a person and a note, and a real date when given", () => {
    expect(() => TaskInput.parse({ assigneeId: "", note: "Call Acme" })).toThrow();
    expect(() => TaskInput.parse({ assigneeId: 4, note: " " })).toThrow();
    expect(() => TaskInput.parse({ assigneeId: 4, note: "Call Acme", dueDate: "tomorrow" })).toThrow();
  });
  it("title is the first line, at most 200 letters", () => {
    expect(taskTitle("Call Acme\nabout the PO")).toBe("Call Acme");
    expect(taskTitle("x".repeat(300))).toHaveLength(200);
  });
  it("only the owner gives tasks", () => {
    expect(canGiveTasks("admin")).toBe(true);
    expect(canGiveTasks("sales")).toBe(false);
    expect(canGiveTasks("accounts")).toBe(false);
  });
});

describe("priorities order", () => {
  it("buckets by due date", () => {
    expect(bucketOf("2026-12-10", today)).toBe("overdue");
    expect(bucketOf(today, today)).toBe("today");
    expect(bucketOf(null, today)).toBe("undated");
    expect(bucketOf("2026-12-30", today)).toBe("upcoming");
  });
  it("overdue, then today, then undated tasks newest first, then other undated, then upcoming", () => {
    const items = [
      { key: "up", due: "2026-12-20", task: true },
      { key: "alert-undated", due: null, severity: "critical" },
      { key: "task-old", due: null, task: true, createdAt: 1 },
      { key: "today", due: today },
      { key: "task-new", due: null, task: true, createdAt: 5 },
      { key: "over2", due: "2026-12-15" },
      { key: "over1", due: "2026-12-01" },
      { key: "over-task", due: "2026-12-16", task: true },
    ];
    expect(sortPriorities(items, today).map((i) => i.key)).toEqual(["over-task", "over1", "over2", "today", "task-new", "task-old", "alert-undated", "up"]);
  });
});

describe("personal alerts", () => {
  it("a task given to one person is only theirs (and the admin's)", () => {
    const task = { assignedRole: null, assignedUserId: 7 };
    expect(canActOnAlert({ id: 7, role: "sales" }, task)).toBe(true);
    expect(canActOnAlert({ id: 8, role: "sales" }, task)).toBe(false);
    expect(canActOnAlert({ id: 1, role: "admin" }, task)).toBe(true);
    expect(canActOnAlert({ id: 8, role: "sales" }, { assignedRole: null, assignedUserId: null })).toBe(true);
    expect(canActOnAlert({ id: 8, role: "sales" }, { assignedRole: "sales", assignedUserId: 7 })).toBe(true);
  });
});
