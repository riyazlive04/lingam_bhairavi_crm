"use server";
/**
 * Rule table: owner approval of the TNFRS (Tamil Nadu) rows. Admin only (checked here, not only in the UI).
 * Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { activateTnfrsRows } from "@/db/seed-tnfrs";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publicError } from "@/lib/errors";

const PAGE = "/site-surveys/rules";
const withMsg = (key: "ok" | "err", msg: string) => `${PAGE}?${key}=${encodeURIComponent(msg)}`;

export async function approveTnfrsRows() {
  const user = await requireWrite("surveys", "surveys");
  let target: string;
  try {
    if (user.role !== "admin") throw new Error("Only the owner (admin) can do this");
    const db = await getDb();
    const { activated, demoOff } = await activateTnfrsRows(db);
    if (!activated.length && !demoOff.length) throw new Error("Nothing to turn on: the TNFRS rows the survey can match are already in use");
    await audit(db, user.id, "update", "nbc_rule", null, { action: "tnfrs_activate", activated, demoTurnedOff: demoOff });
    revalidatePath(PAGE);
    revalidatePath("/site-surveys");
    target = withMsg("ok", `Turned on ${activated.length} TNFRS row${activated.length === 1 ? "" : "s"}` +
      (demoOff.length ? ` and turned off ${demoOff.length} demo Tamil Nadu row${demoOff.length === 1 ? "" : "s"}` : "") +
      ". Rows that need a fact the survey does not record stay off.");
  } catch (e) {
    target = withMsg("err", publicError(e, "Something went wrong. Please try again."));
  }
  redirect(target);
}
