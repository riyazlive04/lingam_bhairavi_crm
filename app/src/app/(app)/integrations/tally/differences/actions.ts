"use server";
/**
 * Differences to review: "Use Tally" copies the Tally value into the CRM, "Keep CRM" leaves the CRM as it is.
 * The CRM never writes into Tally. Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { publicError } from "@/lib/errors";
import { DiffError, diffFieldLabel, resolveDiff, resolveDiffs, type DiffEntity, type ResolvedDiff } from "@/lib/tally/pull/diffs";

const PAGE = "/integrations/tally/differences";
const back = (kind: "ok" | "err", msg: string) => `${PAGE}?${kind}=${encodeURIComponent(msg.slice(0, 400))}`;
const errMsg = (e: unknown) => publicError(e, "Could not save your choice. Please try again", [DiffError]);
const Id = z.coerce.number().int().positive();

const LIST_PAGE: Record<DiffEntity, string> = { customer: "/customers", vendor: "/vendors", item: "/items" };

function refresh(done: ResolvedDiff[]) {
  revalidatePath(PAGE);
  revalidatePath("/integrations/tally");
  for (const t of new Set(done.map((d) => d.entityType))) revalidatePath(LIST_PAGE[t], "layout");
}

// The id is bound per button (a formAction button cannot carry name/value); still validated, bound args come from the client.
export async function applyTallyValueAction(rawId: unknown, _form: FormData) {
  void _form;
  const user = await requireWrite("integrations");
  let target: string;
  const done: ResolvedDiff[] = [];
  try {
    const db = await getDb();
    const r = await resolveDiff(db, Id.parse(rawId), "use_tally", user.id);
    done.push(r);
    target = back("ok", `${diffFieldLabel(r.field)} of ${r.recordName} now matches Tally`);
  } catch (e) {
    target = back("err", e instanceof z.ZodError ? "Invalid request" : errMsg(e));
  }
  refresh(done);
  redirect(target);
}

export async function keepCrmValueAction(rawId: unknown, _form: FormData) {
  void _form;
  const user = await requireWrite("integrations");
  let target: string;
  try {
    const db = await getDb();
    const r = await resolveDiff(db, Id.parse(rawId), "keep_crm", user.id);
    target = back("ok", `Kept the CRM ${diffFieldLabel(r.field).toLowerCase()} of ${r.recordName}. It will not be listed again unless it changes in Tally`);
  } catch (e) {
    target = back("err", e instanceof z.ZodError ? "Invalid request" : errMsg(e));
  }
  refresh([]);
  redirect(target);
}

/** "Use Tally for selected": every ticked difference; one that cannot be copied does not stop the others. */
export async function applyTallySelectedAction(form: FormData) {
  const user = await requireWrite("integrations");
  let target: string;
  let done: ResolvedDiff[] = [];
  try {
    const ids = z.array(Id).max(500).parse(form.getAll("ids"));
    if (!ids.length) throw new DiffError("Tick at least one difference first");
    const db = await getDb();
    const r = await resolveDiffs(db, ids, "use_tally", user.id);
    done = r.done;
    const ok = r.done.length ? `${r.done.length} ${r.done.length === 1 ? "difference" : "differences"} now match Tally` : "";
    const bad = r.failed.length
      ? `${r.failed.length} could not be copied: ${[...new Set(r.failed.map((f) => f.message))].slice(0, 3).join("; ")}`
      : "";
    target = r.failed.length ? back("err", [ok, bad].filter(Boolean).join(". ")) : back("ok", ok);
  } catch (e) {
    target = back("err", e instanceof z.ZodError ? "Invalid request" : errMsg(e));
  }
  refresh(done);
  redirect(target);
}
