"use server";
/** v5: record the coordinator's day 1 / 5 / 15 follow-up calls (see src/lib/follow-up-cadence.ts). */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { followUps, quotations } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-diff";
import { FOLLOWUP_MODES } from "@/lib/constants";
import { publicError } from "@/lib/errors";
import { RECEIPT_OPTIONS, RECEIPT_TEXT, followUpPlanned, isIndependentRole } from "@/lib/follow-up-cadence";
import { todayIST } from "@/lib/format";
import { FOLLOWUP_OUTCOMES } from "@/lib/quotations";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date");

const schema = z.object({
  id: z.coerce.number().int().positive(),
  date: dateStr,
  mode: z.enum(FOLLOWUP_MODES, { message: "Choose how you followed up" }),
  outcome: z.enum(FOLLOWUP_OUTCOMES, { message: "Choose what the customer said" }),
  received: z.enum(RECEIPT_OPTIONS).default("unknown"),
  notes: z.string().trim().max(2000).nullish().transform((v) => (v ? v : null)),
});

function safeBack(v: FormDataEntryValue | null, fallback: string) {
  const s = typeof v === "string" ? v : "";
  return /^\/[a-z0-9/_\-?=&%.+#]*$/i.test(s) && !s.startsWith("//") ? s : fallback;
}
function withMsg(path: string, key: "ok" | "err", msg: string) {
  const [p, hash] = path.split("#");
  const clean = p.replace(/([?&])(ok|err)=[^&]*/g, "$1").replace(/[?&]+$/, "").replace(/\?&/, "?");
  return `${clean}${clean.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}${hash ? `#${hash}` : ""}`;
}

/** Records a planned cadence slot: what the customer said and whether they received the quote. Sets outcome_verified. */
export async function recordCadenceFollowUp(form: FormData) {
  const user = await requireWrite("followups");
  const back = safeBack(form.get("back"), "/follow-ups");
  let target: string;
  try {
    if (!isIndependentRole(user.role)) throw new Error("Only the coordinator, operations or the owner record the independent day 1, 5 and 15 calls");
    const p = schema.parse({
      id: form.get("id"), date: form.get("date") || todayIST(), mode: form.get("mode") || "call",
      outcome: form.get("outcome"), received: form.get("received") || "unknown", notes: form.get("notes"),
    });
    if (p.date > todayIST()) throw new Error("The call date cannot be in the future");
    const db = await getDb();
    const [slot] = await db.select().from(followUps).where(and(eq(followUps.id, p.id), followUpPlanned)).limit(1);
    if (!slot) throw new Error("This follow-up was already recorded or no longer exists");
    const [q] = await db.select({ number: quotations.number }).from(quotations).where(eq(quotations.id, slot.quotationId)).limit(1);
    const notes = [RECEIPT_TEXT[p.received], p.notes].filter(Boolean).join("\n");
    const patch = { date: p.date, mode: p.mode, outcome: p.outcome, notes, userId: user.id, independent: true, outcomeVerified: true };
    // conditional update: two people recording the same slot at once cannot both win
    const upd = await db.update(followUps).set(patch).where(and(eq(followUps.id, slot.id), followUpPlanned)).returning({ id: followUps.id });
    if (!upd.length) throw new Error("This follow-up was just recorded by someone else");
    await audit(db, user.id, "update", "follow_up", slot.id,
      { quotationId: slot.quotationId, dayOffset: slot.dayOffset, received: p.received, outcome: p.outcome, verified: true },
      diffFields(slot, patch, ["date", "mode", "outcome", "userId", "outcomeVerified"]));
    revalidatePath("/follow-ups");
    revalidatePath(`/quotations/${slot.quotationId}`);
    target = withMsg(back, "ok", `Day ${slot.dayOffset} follow-up recorded${q ? ` for ${q.number}` : ""}`);
  } catch (e) {
    target = withMsg(back, "err", publicError(e, "Could not record the follow-up"));
  }
  redirect(target);
}
