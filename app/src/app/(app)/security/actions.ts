"use server";
/** Security check actions (admin only). Maintainer: Sirah Digital. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { settings } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publicError } from "@/lib/errors";
import { runAgents } from "@/lib/agents";
import { SECURITY_AGENT_KEY } from "@/lib/agents/security";
import { SECURITY_RECIPIENTS_KEY, parseRecipients } from "@/lib/agents/security-rules";

const back = (kind: "ok" | "err", msg: string) => `/security?${kind}=${encodeURIComponent(msg)}`;

const Recipients = z
  .string()
  .max(2000, "The list is too long")
  .transform((raw, ctx) => {
    const { valid, invalid } = parseRecipients(raw);
    if (invalid.length) ctx.addIssue({ code: "custom", message: `Not a valid email: ${invalid.slice(0, 3).join(", ")}` });
    if (valid.length > 10) ctx.addIssue({ code: "custom", message: "Add at most 10 email addresses" });
    return valid;
  });

export async function runSecurityCheckAction() {
  const user = await requireWrite("security");
  let target: string;
  try {
    const db = await getDb();
    const r = await runAgents(db, { trigger: "manual", only: SECURITY_AGENT_KEY });
    const o = r.outcomes[0];
    await audit(db, user.id, "run", "agent", null, { agent: SECURITY_AGENT_KEY, outcome: o?.status });
    target = o?.status === "error" ? back("err", "The check could not finish. Please try again.") : back("ok", "Security check finished");
  } catch (e) {
    target = back("err", publicError(e));
  }
  revalidatePath("/security");
  revalidatePath("/alerts");
  redirect(target);
}

export async function saveSecurityRecipientsAction(form: FormData) {
  const user = await requireWrite("security");
  let target: string;
  try {
    const emails = Recipients.parse(String(form.get("recipients") ?? ""));
    const value = emails.join(", ");
    const db = await getDb();
    await db.insert(settings).values({ key: SECURITY_RECIPIENTS_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    await audit(db, user.id, "update", "settings", null, { key: SECURITY_RECIPIENTS_KEY, recipients: emails });
    target = back("ok", emails.length ? "Recipients saved" : "Recipients cleared. Reports will go to the company email");
  } catch (e) {
    target = back("err", e instanceof z.ZodError ? e.issues.map((i) => i.message).join("; ") : publicError(e));
  }
  revalidatePath("/security");
  redirect(target);
}
