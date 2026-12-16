"use server";
/**
 * v5 lost verification (Quotation Reference Pack: "Mark lead lost → independent verification or management exception
 * required"). Sales marks a lead or quotation lost → lost_verification_status = 'pending'. The coordinator,
 * operations or the owner calls the customer and records verified or exception with a note. Sales never verifies.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { leads, quotations } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-diff";
import { publicError } from "@/lib/errors";
import { canVerifyLost } from "@/lib/rbac";

const schema = z.object({
  entity: z.enum(["lead", "quotation"]),
  id: z.coerce.number().int().positive(),
  decision: z.enum(["verified", "exception"], { message: "Choose verified or exception" }),
  note: z.string().trim().min(3, "Write what the customer told you").max(1000),
});

function safeBack(v: FormDataEntryValue | null, fallback: string) {
  const s = typeof v === "string" ? v : "";
  return /^\/[a-z0-9/_\-?=&%.+]*$/i.test(s) && !s.startsWith("//") ? s : fallback;
}
function withMsg(path: string, key: "ok" | "err", msg: string) {
  const clean = path.replace(/([?&])(ok|err)=[^&]*/g, "$1").replace(/[?&]+$/, "").replace(/\?&/, "?");
  return `${clean}${clean.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(msg)}`;
}

/** Verify a loss, or flag it as an exception for the owner. Coordinator writes leads and follow-ups, never quotations. */
export async function verifyLost(form: FormData) {
  const entity = form.get("entity") === "quotation" ? "quotation" : "lead";
  const user = await requireWrite(entity === "lead" ? "leads" : "followups");
  const back = safeBack(form.get("back"), "/leads/lost-review");
  let target: string;
  try {
    if (!canVerifyLost(user.role)) throw new Error("Only the coordinator, operations or the owner can verify a lost lead or quotation");
    const p = schema.parse({ entity, id: form.get("id"), decision: form.get("decision"), note: form.get("note") });
    const db = await getDb();
    const cols = (t: typeof leads | typeof quotations) => ({
      number: t.number, status: t.status, lostVerificationStatus: t.lostVerificationStatus,
      lostVerifiedBy: t.lostVerifiedBy, lostVerificationNote: t.lostVerificationNote,
    });
    const [row] = p.entity === "lead"
      ? await db.select(cols(leads)).from(leads).where(eq(leads.id, p.id)).limit(1)
      : await db.select(cols(quotations)).from(quotations).where(eq(quotations.id, p.id)).limit(1);
    if (!row) throw new Error(p.entity === "lead" ? "Lead not found" : "Quotation not found");
    if (row.status !== "lost") throw new Error(`${row.number} is not marked lost`);
    if (row.lostVerificationStatus === "verified" && p.decision === "verified") throw new Error(`${row.number} is already verified`);
    const patch = { lostVerificationStatus: p.decision, lostVerifiedBy: user.id, lostVerifiedAt: new Date(), lostVerificationNote: p.note };
    // only while it is still lost (a reopen in between wins)
    const upd = p.entity === "lead"
      ? await db.update(leads).set(patch).where(and(eq(leads.id, p.id), eq(leads.status, "lost"))).returning({ id: leads.id })
      : await db.update(quotations).set(patch).where(and(eq(quotations.id, p.id), eq(quotations.status, "lost"))).returning({ id: quotations.id });
    if (!upd.length) throw new Error(`${row.number} was reopened before you saved`);
    await audit(db, user.id, "update", p.entity, p.id, { lostVerification: p.decision, note: p.note },
      diffFields(row, patch, ["lostVerificationStatus", "lostVerifiedBy", "lostVerificationNote"]));
    revalidatePath("/leads/lost-review");
    revalidatePath(p.entity === "lead" ? `/leads/${p.id}` : `/quotations/${p.id}`);
    revalidatePath("/");
    target = withMsg(back, "ok", p.decision === "verified" ? `${row.number}: loss verified` : `${row.number}: flagged as an exception for the owner`);
  } catch (e) {
    target = withMsg(back, "err", publicError(e, "Could not save the verification"));
  }
  redirect(target);
}
