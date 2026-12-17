"use server";
/** Fitting, line by line (v6): server action. Maintainer: Sirah Digital. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canRecordFitting } from "@/lib/rbac";
import { todayIST } from "@/lib/format";
import { UserError, errMsg, flashUrl, zDate, zId } from "./_lib/forms";
import { projectAccess } from "./_lib/access";
import { recordFitting, type FittingUpdate } from "./_lib/fitting";

export async function saveFitting(form: FormData) {
  const user = await requireUser("projects");
  const id = Number(form.get("projectId")) || 0;
  const back = `/projects/${id}?tab=fitting`;
  let target = back;
  try {
    const projectId = zId.parse(id);
    const db = await getDb();
    const [p] = await db.select({ id: projects.id, engineerId: projects.engineerId }).from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!p) throw new UserError("Project not found");
    if (!canRecordFitting(user.role) || !projectAccess(user, p).edit) throw new UserError("Only the project's site engineer or the Owner can record fitting");
    const date = zDate.parse(form.get("date") || todayIST());
    if (date > todayIST()) throw new UserError("The fitting date cannot be in the future");
    const updates: FittingUpdate[] = [];
    for (const [k, v] of form.entries()) {
      const m = /^fit_(\d+)$/.exec(k);
      if (!m || String(v).trim() === "") continue;
      const lineId = Number(m[1]);
      updates.push({ lineId, qtyToDate: Number(v), remarks: String(form.get(`remarks_${lineId}`) ?? "").slice(0, 500) || undefined });
    }
    const r = await recordFitting(db, user.id, projectId, date, updates);
    target = r.warnings.length
      ? flashUrl(back, "err", `Saved ${r.saved} line${r.saved === 1 ? "" : "s"}, but check: ${r.warnings.join(" ")}`)
      : flashUrl(back, "ok", r.saved ? `Fitting saved for ${r.saved} line${r.saved === 1 ? "" : "s"}` : "Nothing changed");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  revalidatePath(`/projects/${id}`);
  redirect(target);
}
