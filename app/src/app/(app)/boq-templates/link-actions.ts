"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { applyLinkChoices, type LinkChoice } from "@/lib/boq-link";
import { publicError } from "@/lib/errors";
import { canWrite } from "@/lib/rbac";

/** Saves the linking page: each free text line is linked, made into a new item, or left as it is. */
export async function saveTemplateLinks(templateId: number, fd: FormData) {
  const user = await requireWrite("boq");
  const ids = String(fd.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  const choices: LinkChoice[] = ids.map((id) => ({
    lineId: id,
    choice: String(fd.get(`c_${id}`) ?? ""),
    code: String(fd.get(`code_${id}`) ?? "").slice(0, 40),
  }));
  let target: string;
  try {
    const db = await getDb();
    const r = await applyLinkChoices(db, user.id, templateId, choices, { createItems: canWrite(user.role, "items") });
    const parts = [`${r.linked} line${r.linked === 1 ? "" : "s"} linked`];
    if (r.created) parts.push(`${r.created} new item${r.created === 1 ? "" : "s"} made`);
    if (r.left) parts.push(`${r.left} left as free text`);
    target = r.errors.length
      ? `/boq-templates/${templateId}/link?err=` + encodeURIComponent(`${parts.join(", ")}. ${r.errors.slice(0, 3).join("; ")}${r.errors.length > 3 ? ` and ${r.errors.length - 3} more` : ""}`)
      : `/boq-templates/${templateId}?ok=` + encodeURIComponent(parts.join(", "));
  } catch (e) {
    target = `/boq-templates/${templateId}/link?err=` + encodeURIComponent(publicError(e, "Could not save the links"));
  }
  revalidatePath(`/boq-templates/${templateId}`);
  revalidatePath("/items");
  redirect(target);
}
