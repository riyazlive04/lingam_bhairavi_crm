"use server";
/** Site visits (v6, REQ-092): server actions. Maintainer: Sirah Digital. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { errMsg, flashUrl, zDate, zId, zOptId, zOptText } from "../projects/_lib/forms";
import { assignVisit, cancelVisit, markVisited, rescheduleVisit } from "./_lib/visits";

/** Only same-app paths are allowed as the page to come back to. */
const backTo = (v: FormDataEntryValue | null, fallback = "/site-visits") => {
  const s = String(v ?? "");
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
};

function done(path: string) {
  revalidatePath("/site-visits");
  revalidatePath("/");
  revalidatePath(path.split("?")[0]);
}

const AssignInput = z.object({
  leadId: zOptId, customerId: zOptId, projectId: zOptId,
  engineerId: z.coerce.number({ message: "Choose a site engineer" }).int().positive("Choose a site engineer"),
  visitDate: zDate, timeSlot: z.string().default("any"),
  siteName: zOptText(200), address: zOptText(1000), contactName: zOptText(120), phone: zOptText(30), mapLink: zOptText(500), notes: zOptText(2000),
});

export async function assignSiteVisit(form: FormData) {
  const user = await requireUser("surveys", "visits");
  const back = backTo(form.get("back"));
  let target = back;
  try {
    const d = AssignInput.parse(Object.fromEntries(form));
    const db = await getDb();
    await assignVisit(db, user, { ...d, systems: form.getAll("systems").map(String) }, todayIST());
    target = flashUrl(back, "ok", "Site visit assigned. The engineer has been alerted.");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  done(back);
  redirect(target);
}

export async function rescheduleSiteVisit(form: FormData) {
  const user = await requireUser("surveys", "visits");
  const back = backTo(form.get("back"));
  let target = back;
  try {
    const id = zId.parse(form.get("id"));
    const d = z.object({ visitDate: zDate, timeSlot: z.string().default("any"), engineerId: zOptId, reason: zOptText(500) }).parse(Object.fromEntries(form));
    await rescheduleVisit(await getDb(), user, id, d, todayIST());
    target = flashUrl(back, "ok", "Visit moved");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  done(back);
  redirect(target);
}

export async function cancelSiteVisit(form: FormData) {
  const user = await requireUser("surveys", "visits");
  const back = backTo(form.get("back"));
  let target = back;
  try {
    const id = zId.parse(form.get("id"));
    await cancelVisit(await getDb(), user, id, String(form.get("reason") ?? ""));
    target = flashUrl(back, "ok", "Visit cancelled");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  done(back);
  redirect(target);
}

export async function markSiteVisited(form: FormData) {
  const user = await requireUser("surveys", "visits");
  const back = backTo(form.get("back"));
  let target = back;
  try {
    const id = zId.parse(form.get("id"));
    await markVisited(await getDb(), user, id, zOptText(1000).parse(form.get("outcome") ?? undefined));
    target = flashUrl(back, "ok", "Marked visited");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  done(back);
  redirect(target);
}
