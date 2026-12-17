"use server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { changeOwnPassword, reissueSession } from "@/lib/account";
import { SET_PASSWORD_PATH } from "@/lib/session";
import { flashUrl } from "../projects/_lib/forms";

/**
 * Changes your own password, from My account or from the first sign in screen (form field "from" = "first").
 * Works while a password change is pending (it is the one action allowed then), so it uses getSession, not requireUser.
 */
export async function updateMyPassword(form: FormData) {
  const first = form.get("from") === "first";
  const back = first ? SET_PASSWORD_PATH : "/account";
  const u = await getSession();
  if (!u) redirect("/login");
  const str = (k: string) => (typeof form.get(k) === "string" ? String(form.get(k)) : "");
  const db = await getDb();
  const problem = await changeOwnPassword(db, u.id, { current: str("current"), next: str("next"), confirm: str("confirm") });
  if (problem) redirect(flashUrl(back, "err", problem));
  // keep this browser signed in with the new session version; other devices are signed out
  await reissueSession(db, u.id);
  redirect(first ? flashUrl("/", "ok", "Password set. Welcome") : flashUrl("/account", "ok", "Password changed. Other devices signed in to your account are signed out"));
}
