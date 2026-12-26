"use server";
/**
 * v10 (client meeting 26 Dec 2026): the site engineer picks BOQ lines from the master item list, one category at a time.
 * Description, make and unit come from the item; no price is shown or returned. The item's master prices (customer price
 * as supply rate, supplier price as cost) are filled into the new lines on the server for Sales (lib/master-boq-server).
 */
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { quotations } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publicError } from "@/lib/errors";
import { isQuoteLocked } from "@/lib/price-controls";
import { canApproveTechBoq, canWrite } from "@/lib/rbac";
import { assertQuoteInScope } from "@/lib/record-scope-server";
import { addMasterLines, fillMasterPrices } from "@/lib/master-boq-server";
import { notifyBoqReady } from "../tech-boq/_lib/boq-ready";

const idSchema = z.coerce.number().int().positive();

/** Result shown under the picker. No redirect: the page refreshes in place (revalidatePath), so unsaved edits in the
 * BOQ editor above stay and the page does not jump to the top. */
export type MasterPickState = { ok?: string; err?: string; at: number };

export async function addMasterItemsToBoq(_prev: MasterPickState | null, form: FormData): Promise<MasterPickState> {
  let id: number;
  try { id = idSchema.parse(form.get("id")); } catch { return { err: "That BOQ was not found", at: Date.now() }; }
  const back = `/tech-boq/${id}`;
  try {
    const u = await getSession();
    if (!u) throw new Error("Not signed in");
    if (!canWrite(u, "quotations") && !canApproveTechBoq(u.role)) throw new Error("Only the site engineer, Sales, Operations or the owner can change the BOQ");
    const db = await getDb();
    const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
    if (!q) throw new Error("Quotation not found");
    await assertQuoteInScope(q);
    if (isQuoteLocked(q)) throw new Error("This quotation has been issued and is locked. Ask Sales to revise it first");
    const itemIds = [...new Set(form.getAll("item").map((v) => idSchema.parse(v)))];
    if (!itemIds.length) throw new Error("Tick at least one item to add");
    if (itemIds.length > 500) throw new Error("Add at most 500 items at a time");
    const picks = itemIds.map((itemId) => {
      const raw = String(form.get(`qty_${itemId}`) ?? "").trim();
      const qty = raw === "" ? 1 : Number(raw);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1e7) throw new Error("Enter a quantity above 0 for each ticked item");
      return { itemId, qty };
    });
    const added = await addMasterLines(db, id, picks);
    // the master prices go to Sales now; the engineer's page never shows them
    await fillMasterPrices(db, id, u.id);
    // a change by anyone but the engineer sends an approved technical BOQ back to the engineer (same rule as the BOQ editor)
    if (!canApproveTechBoq(u.role) && q.techBoqStatus === "approved") {
      await db.update(quotations).set({ techBoqStatus: "pending", techBoqApprovedBy: null, techBoqApprovedAt: null }).where(eq(quotations.id, id));
    }
    await audit(db, u.id, "update", "quotation", id, { masterItemsAdded: added, by: u.role });
    let told = "";
    if (u.role === "engineer") {
      try { await notifyBoqReady(db, id, u.name); told = ". Sales has been told to price it"; } catch (e) { console.error("[tech-boq] sales notice failed", e); }
      revalidatePath("/alerts");
      revalidatePath("/");
    }
    revalidatePath(back);
    revalidatePath(`/quotations/${id}`);
    revalidatePath("/tech-boq");
    return { ok: `${added} master item${added === 1 ? "" : "s"} added${told}`, at: Date.now() };
  } catch (e) {
    return { err: publicError(e), at: Date.now() };
  }
}
