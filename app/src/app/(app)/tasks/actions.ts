"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { publicError } from "@/lib/errors";
import { TaskInput, TaskReply } from "@/lib/team-task-rules";
import { TaskError, completeTask, createTask } from "@/lib/team-tasks";

/** Back to Home, Tasks or Alerts only, with an ok / err message. */
function backTo(form: FormData, kind: "ok" | "err", msg: string) {
  const raw = String(form.get("back") ?? "/tasks");
  const safe = raw === "/" || raw.startsWith("/tasks") || raw.startsWith("/alerts") ? raw : "/tasks";
  const url = new URL(safe, "http://x");
  url.searchParams.delete("ok");
  url.searchParams.delete("err");
  url.searchParams.set(kind, msg);
  return url.pathname + url.search + (kind === "err" && safe === "/" ? "#give-task" : "");
}

const message = (e: unknown) => (e instanceof z.ZodError ? e.issues[0]?.message ?? "Check the form" : e instanceof TaskError ? e.message : publicError(e, "Could not save the task"));

function refresh() {
  revalidatePath("/");
  revalidatePath("/tasks");
  revalidatePath("/alerts");
}

export async function giveTaskAction(form: FormData) {
  const user = await getSession();
  if (!user) redirect("/login");
  let target: string;
  try {
    const d = TaskInput.parse({ assigneeId: form.get("assigneeId"), note: form.get("note"), dueDate: form.get("dueDate") ?? undefined });
    await createTask(await getDb(), user, d);
    target = backTo(form, "ok", "Task given. It is on their Home now.");
  } catch (e) {
    target = backTo(form, "err", message(e));
  }
  refresh();
  redirect(target);
}

export async function completeTaskAction(rawId: unknown, form: FormData) {
  const user = await getSession();
  if (!user) redirect("/login");
  let target: string;
  try {
    const id = z.coerce.number().int().positive().parse(rawId);
    const { reply } = TaskReply.parse({ reply: form.get("reply") ?? undefined });
    await completeTask(await getDb(), user, id, reply);
    target = backTo(form, "ok", "Task marked done");
  } catch (e) {
    target = backTo(form, "err", message(e));
  }
  refresh();
  redirect(target);
}
