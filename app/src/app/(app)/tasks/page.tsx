import { CheckCircle2, ListTodo } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDateTime, todayIST } from "@/lib/format";
import { describeDue } from "@/lib/agents/rules";
import { bucketOf, canGiveTasks } from "@/lib/team-task-rules";
import { listTasks, taskAssignees, type TaskRow } from "@/lib/team-tasks";
import { Flash, Input, cx } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { FilterPills, ListPage, SectionCard, type FilterPillItem } from "@/components/patterns";
import { GiveTaskForm } from "./_components/give-task-form";
import { completeTaskAction } from "./actions";

export const metadata = { title: "Tasks" };
export const dynamic = "force-dynamic";

type SP = { status?: string; ok?: string; err?: string };

/** Team tasks: the owner gives and follows them; everyone else sees and finishes their own. */
export default async function TasksPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser("dashboard");
  const sp = await searchParams;
  const status = sp.status === "done" ? "done" : "open";
  const giver = canGiveTasks(user.role);
  const db = await getDb();
  const today = todayIST();
  const [rows, people] = await Promise.all([
    listTasks(db, { assigneeId: giver ? undefined : user.id, status, limit: status === "done" ? 100 : 300 }),
    giver ? taskAssignees(db, user.id) : Promise.resolve([]),
  ]);
  const back = status === "done" ? "/tasks?status=done" : "/tasks";
  const pills: FilterPillItem[] = [
    { label: "Open", href: "/tasks", active: status === "open" },
    { label: "Done", href: "/tasks?status=done", active: status === "done" },
  ];

  return (
    <ListPage
      eyebrow="Tasks"
      title={giver ? "Team tasks" : "My tasks"}
      subtitle={giver ? "Give a task to anyone in one step. It shows on their Home as a priority until they mark it done." : "Tasks the owner gave you. Mark each one done when it is finished, with a reply if you like."}
      back={{ href: "/", label: "Home" }}
      notices={<Flash ok={sp.ok} err={sp.err} />}
      filters={<FilterPills label="Show" items={pills} />}
    >
      <div className="space-y-4">
        {giver && (
          <SectionCard title="Give a task" icon={ListTodo} description="The due date is optional. A task without one still shows as a priority." dataHelp="tasks-give">
            <GiveTaskForm people={people} back={back} today={today} />
          </SectionCard>
        )}
        <SectionCard title={status === "open" ? (giver ? "Open tasks and who has them" : "To do") : "Done"} icon={CheckCircle2} count={rows.length} flush dataHelp="tasks-list"
          empty={rows.length === 0 && (status === "open" ? "No open tasks." : "Nothing marked done yet.")}>
          <ul className="divide-y divide-line">
            {rows.map((t) => <TaskItem key={t.id} t={t} today={today} showWho={giver} canFinish={status === "open" && (t.assigneeId === user.id || giver)} back={back} />)}
          </ul>
        </SectionCard>
      </div>
    </ListPage>
  );
}

function TaskItem({ t, today, showWho, canFinish, back }: { t: TaskRow; today: string; showWho: boolean; canFinish: boolean; back: string }) {
  const b = bucketOf(t.dueDate, today);
  const body = (t.message ?? "").trim();
  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">{t.title}</p>
          {body && body !== t.title && <p className="mt-0.5 whitespace-pre-line text-caption text-ink-soft">{body}</p>}
          <p className="mt-1 text-caption text-ink-soft">
            {showWho && <>For <b className="font-medium text-ink">{t.assignee ?? "-"}</b> · </>}
            {t.status === "done"
              ? <>Done {fmtDateTime(t.resolvedAt)}</>
              : t.dueDate
                ? <span className={cx(b === "overdue" && "font-medium text-danger", b === "today" && "font-medium text-warning")}>{describeDue(t.dueDate, today)}</span>
                : "No due date"}
            {" · "}Given {fmtDate(t.createdAt)}{t.giver ? ` by ${t.giver}` : ""}
          </p>
        </div>
        {canFinish && (
          <form action={completeTaskAction.bind(null, t.id)} className="flex shrink-0 items-center gap-2">
            <input type="hidden" name="back" value={back} />
            <Input name="reply" maxLength={1000} placeholder="Reply (optional)" aria-label="Reply (optional)" className="w-48" />
            <SubmitButton size="sm" variant="success" pendingText="Saving…"><CheckCircle2 className="icon-sm" aria-hidden /> Done</SubmitButton>
          </form>
        )}
      </div>
    </li>
  );
}
