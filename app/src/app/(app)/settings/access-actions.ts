"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { reissueSession } from "@/lib/account";
import { AccessError, saveUserAccess, ticksFromForm } from "@/lib/user-access";
import { errMsg, flashUrl, zId } from "../projects/_lib/forms";

/** Settings > Users > Access: save ticks, apply a preset or reset to role defaults (form field "intent"). */
export async function saveAccess(form: FormData) {
  const actor = await requireWrite("users");
  const id = zId.parse(form.get("userId"));
  const back = `/settings/users/${id}/access`;
  const intent = String(form.get("intent") ?? "save");
  const db = await getDb();
  let target: string;
  try {
    const input = intent === "reset" ? { mode: "reset" as const }
      : intent.startsWith("preset:") ? { mode: "preset" as const, key: intent.slice(7) }
      : { mode: "ticks" as const, ticks: ticksFromForm(form) };
    const r = await saveUserAccess(db, actor.id, id, input);
    if (r.self) await reissueSession(db, actor.id);
    target = flashUrl(back, "ok", r.self ? "Your access is saved" : `Access saved for ${r.name}. It applies when they next sign in (they are signed out now)`);
  } catch (e) {
    target = flashUrl(back, "err", e instanceof AccessError ? e.message : errMsg(e));
  }
  revalidatePath("/settings/users");
  redirect(target);
}
