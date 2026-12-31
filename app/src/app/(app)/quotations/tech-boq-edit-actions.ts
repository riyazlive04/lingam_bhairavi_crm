"use server";
/**
 * v6: the site engineer builds the BOQ. On the Technical BOQ page (no prices) the engineer, the owner and quotation
 * writers can change quantities, descriptions, units and remarks, remove lines and add new ones. Sales then prices
 * the new lines on the quotation. Rates already on a line are kept; totals are worked out again, and a price approval
 * that no longer matches goes back for approval (same rule as editing the quotation).
 *
 * v10 (client meeting, 26 Dec 2026): the save no longer redirects. A redirect navigated to the page again, which
 * scrolled to the top, and React reset the form (every typed value back to the stored one, even when the save failed).
 * The editor now calls this through useActionState: the page data is refreshed in place (revalidatePath) and the
 * result comes back as a message, so the engineer stays where they were. Category lines come in with no remark.
 *
 * 31 Dec 2026 (client): a ticked "New master list" category (mastercat) adds every active item of that category from the
 * imported master list, numbered on after the category's existing refs (B.17, B.18 ...) and linked to the item, so the
 * master prices are filled for Sales after the save. Old Master BOQ categories (templates) work as before.
 */
import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { boqTemplateLines, boqTemplates, items, quotationLines, quotations } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publicError } from "@/lib/errors";
import { round2 } from "@/lib/format";
import { measuredRemark } from "@/lib/boq-measure";
import { approvalAfterChange, computeQuoteTotals, getPricingSettings, parseApprovalStatus } from "@/lib/pricing";
import { isQuoteLocked, quoteApprovalReasons } from "@/lib/price-controls";
import { canApproveTechBoq, canWrite } from "@/lib/rbac";
import { assertQuoteInScope } from "@/lib/record-scope-server";
import { notifyBoqReady } from "../tech-boq/_lib/boq-ready";
import { fillMasterPrices } from "@/lib/master-boq-server"; // v10 master BOQ hook
import { isMasterCategory, masterCategory, masterSection } from "@/lib/master-boq";

const num = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").trim());
  return Number.isFinite(n) ? n : NaN;
};
const text = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max);
const idSchema = z.coerce.number().int().positive();

/** Result of a BOQ save. `savedAt` changes only when the save succeeded, so the editor can clear its new-line rows. */
export type TechBoqSaveState = { ok?: string; err?: string; at: number; savedAt: number };

export async function saveTechBoqLines(prev: TechBoqSaveState | null, form: FormData): Promise<TechBoqSaveState> {
  const savedAt = prev?.savedAt ?? 0;
  const done = (ok: string): TechBoqSaveState => ({ ok, at: Date.now(), savedAt: Date.now() });
  let id: number;
  try { id = idSchema.parse(form.get("id")); } catch { return { err: "That BOQ was not found", at: Date.now(), savedAt }; }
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
    const before = await db.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(asc(quotationLines.sortOrder), asc(quotationLines.id));

    // existing lines: keep rates, take quantity / description / unit / remarks from the form
    const kept = [];
    let removed = 0;
    for (const l of before) {
      if (form.get(`del_${l.id}`)) { removed++; continue; }
      const qty = num(form.get(`qty_${l.id}`));
      if (!Number.isFinite(qty) || qty < 0) throw new Error(`Enter a quantity of 0 or more for "${l.description.slice(0, 60)}"`);
      const description = text(form.get(`desc_${l.id}`), 2000) || l.description;
      const remarks = measuredRemark(text(form.get(`rem_${l.id}`), 1000) || null, Number(l.qty), round2(qty));
      kept.push({ ...l, qty: round2(qty), description, uom: text(form.get(`uom_${l.id}`), 20) || l.uom, remarks });
    }
    // new lines: matched to the item master by name when possible (so Sales gets the item's rates)
    const names = form.getAll("new_desc").map((v) => text(v, 2000));
    const qtys = form.getAll("new_qty");
    const uoms = form.getAll("new_uom");
    const rems = form.getAll("new_rem");
    type NewLine = { description: string; qty: number; uom: string; remarks: string | null; itemId: number | null; erectionRate: number; boqRef: string | null; section: string | null };
    const added: NewLine[] = [];
    for (let i = 0; i < names.length; i++) {
      const description = names[i];
      if (!description) continue;
      const qty = num(qtys[i] ?? null);
      if (!Number.isFinite(qty) || qty <= 0) throw new Error(`Enter a quantity above 0 for the new line "${description.slice(0, 60)}"`);
      const [item] = await db.select({ id: items.id, uom: items.uom, erectionRate: items.erectionRate }).from(items).where(eq(items.name, description)).limit(1);
      added.push({
        description, qty: round2(qty), uom: text(uoms[i] ?? null, 20) || item?.uom || "Nos", remarks: text(rems[i] ?? null, 1000) || null,
        itemId: item?.id ?? null, erectionRate: item?.erectionRate ?? 0, boqRef: null, section: null,
      });
    }

    // BOQ categories (Master BOQ) / templates: every line of each ticked one is added, to be measured
    const tplIds = [...new Set(form.getAll("template").map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0))];
    const fromTemplate: NewLine[] = [];
    const tplNames: string[] = [];
    for (const tplId of tplIds) {
      const [tpl] = await db.select({ name: boqTemplates.name }).from(boqTemplates).where(eq(boqTemplates.id, tplId));
      if (!tpl) throw new Error("That BOQ category was not found");
      tplNames.push(tpl.name.replace(/^Master BOQ: /, ""));
      const tl = await db.select({ l: boqTemplateLines, erectionRate: items.erectionRate }).from(boqTemplateLines)
        .leftJoin(items, eq(items.id, boqTemplateLines.itemId))
        .where(eq(boqTemplateLines.templateId, tplId)).orderBy(asc(boqTemplateLines.sortOrder), asc(boqTemplateLines.id));
      for (const { l, erectionRate } of tl) {
        // a line is never saved with qty 0: kept at 1 for the engineer to measure. v10: remarks stay empty (client)
        const def = Number(l.defaultQty) || 0;
        fromTemplate.push({ description: l.description, qty: def > 0 ? round2(def) : 1, uom: l.uom, remarks: null, itemId: l.itemId, erectionRate: erectionRate ?? 0, boqRef: l.boqRef, section: l.section });
      }
    }
    added.push(...fromTemplate);

    // New master list categories: every active item of each ticked category, at quantity 1 to be measured
    const catKeys = [...new Set(form.getAll("mastercat").map((v) => String(v)))].filter(isMasterCategory);
    const fromMaster: NewLine[] = [];
    const catNames: string[] = [];
    if (catKeys.length) {
      const lastRef = new Map<string, number>();
      for (const r of [...kept, ...added]) {
        const m = /^([A-Z])\.(\d+)$/.exec(r.boqRef ?? "");
        if (m) lastRef.set(m[1], Math.max(lastRef.get(m[1]) ?? 0, Number(m[2])));
      }
      for (const key of catKeys) {
        const cat = masterCategory(key)!;
        const its = await db.select({ id: items.id, name: items.name, description: items.description, uom: items.uom }).from(items)
          .where(and(eq(items.active, true), eq(items.boqCategory, key))).orderBy(asc(items.boqSort), asc(items.id));
        if (!its.length) throw new Error(`The new master list has no ${cat.label} items. Import the master list first`);
        catNames.push(`${cat.label} (new)`);
        for (const it of its) {
          const n = (lastRef.get(cat.letter) ?? 0) + 1;
          lastRef.set(cat.letter, n);
          fromMaster.push({ description: it.description || it.name, qty: 1, uom: it.uom, remarks: null, itemId: it.id, erectionRate: 0, boqRef: `${cat.letter}.${n}`, section: masterSection(cat) });
        }
      }
    }
    added.push(...fromMaster);

    const rows = [
      ...kept.map((l, i) => ({ ...l, sortOrder: i + 1 })),
      ...added.map((a, j) => ({
        quotationId: id, sortOrder: kept.length + j + 1, boqRef: a.boqRef, section: a.section, itemId: a.itemId, description: a.description, qty: a.qty, uom: a.uom,
        costRate: 0, costDate: null, costVendorId: null, costSource: null, supplyRate: 0, erectionRate: a.erectionRate, remarks: a.remarks,
        specToConfirm: false, lineFloor: null, categoryId: null,
      })),
    ];
    const t = computeQuoteTotals(rows, q.discountPct, q.gstPct);
    const pricing = await getPricingSettings(db);
    const needs = quoteApprovalReasons(rows, pricing, q).length > 0;
    const changed = removed > 0 || added.length > 0 || kept.some((l) => {
      const b = before.find((x) => x.id === l.id)!;
      return b.qty !== l.qty || b.description !== l.description || b.uom !== l.uom || (b.remarks ?? null) !== l.remarks;
    });
    if (!changed) {
      if (u.role === "engineer") {
        try { await notifyBoqReady(db, id, u.name); } catch (e) { console.error("[tech-boq] sales notice failed", e); }
        revalidatePath("/");
        revalidatePath(back);
        return done("No changes. Sales has been told the BOQ is ready to price");
      }
      return done("No changes to save");
    }
    const prev = parseApprovalStatus(q.approvalStatus);
    const nextApproval = approvalAfterChange(prev, needs);
    const approvalPatch = nextApproval === prev ? {} : nextApproval === "pending"
      ? { approvalStatus: nextApproval, approvalRequestedAt: new Date(), approvalRequestedBy: u.id, approvedBy: null, approvedAt: null, approvalNote: "BOQ changed after approval, needs a fresh approval" }
      : { approvalStatus: nextApproval, approvedBy: null, approvedAt: null };
    // the engineer's own change counts as engineering-checked; anyone else's change goes back to the engineer if specs are flagged
    const techPatch = !canApproveTechBoq(u.role) && q.techBoqStatus === "approved" ? { techBoqStatus: "pending", techBoqApprovedBy: null, techBoqApprovedAt: null } : {};

    await db.transaction(async (tx) => {
      await tx.update(quotations).set({
        subtotalSupply: t.supply, subtotalErection: t.erection, costTotal: t.cost, taxAmount: t.tax, grandTotal: t.grand, ...approvalPatch, ...techPatch,
      }).where(eq(quotations.id, id));
      await tx.delete(quotationLines).where(eq(quotationLines.quotationId, id));
      if (rows.length) await tx.insert(quotationLines).values(rows.map(({ id: _drop, ...r }: { id?: number } & Record<string, unknown>) => { void _drop; return { ...r, quotationId: id }; }) as (typeof quotationLines.$inferInsert)[]);
    });
    await audit(db, u.id, "update", "quotation", id, { techBoqEdit: { kept: kept.length, removed, added: added.length, templates: tplIds, masterCategories: catKeys }, by: u.role });
    // v10 master BOQ hook: lines with a master item get its customer / supplier price for Sales (empty rates only; never shown here)
    try { await fillMasterPrices(db, id, u.id); } catch (e) { console.error("[tech-boq] master price fill failed", e); }
    // hand-off: the engineer's save sends the BOQ to Sales to price (a failed notice must not undo the save)
    let told = "";
    if (u.role === "engineer") {
      try { await notifyBoqReady(db, id, u.name); told = ". Sales has been told to price it"; } catch (e) { console.error("[tech-boq] sales notice failed", e); }
      revalidatePath("/alerts");
      revalidatePath("/");
    }
    revalidatePath(back);
    revalidatePath(`/quotations/${id}`);
    revalidatePath("/tech-boq");
    const unpriced = added.filter((a) => a.itemId == null).length;
    return done(`BOQ saved: ${kept.length + added.length} line${kept.length + added.length === 1 ? "" : "s"}${removed ? `, ${removed} removed` : ""}${added.length ? `, ${added.length} added${unpriced ? ` (${unpriced} not in the item master, Sales will price them)` : ""}` : ""}${tplNames.length || catNames.length ? `, from ${[...tplNames, ...catNames].join(", ")} (${fromTemplate.length + fromMaster.length} lines, enter the measured quantities)` : ""}${told}`);
  } catch (e) {
    return { err: publicError(e), at: Date.now(), savedAt };
  }
}
