"use server";
/**
 * v10 master BOQ import (client meeting 26 Dec 2026): upload the client's master Excel, preview what changes, then apply.
 * Item master editors only (rbac items write). Old master items not in the new file are switched off, never deleted.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { publicError } from "@/lib/errors";
import { MASTER_CATEGORIES, type MasterRow } from "@/lib/master-boq";
import { MasterFileError, applyMasterImport, planMasterImportFor, readMasterWorkbook } from "@/lib/master-boq-server";
import type { MasterPreviewState } from "./types";

export async function previewMasterImport(_prev: MasterPreviewState, form: FormData): Promise<MasterPreviewState> {
  try {
    await requireWrite("items");
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return { status: "error", message: "Choose the master BOQ Excel file first" };
    const replace = form.get("replace") === "on";
    const parsed = await readMasterWorkbook(file.name, new Uint8Array(await file.arrayBuffer()));
    const db = await getDb();
    const plan = await planMasterImportFor(db, parsed.rows, replace);
    const updates = new Map(plan.updates.map((u) => [`${u.row.sheet}#${u.row.rowNo}`, u]));
    return {
      status: "ready", fileName: file.name.slice(0, 120), replace, sheets: parsed.sheets, warnings: parsed.warnings,
      rows: parsed.rows.map((r) => {
        const u = updates.get(`${r.sheet}#${r.rowNo}`);
        return { ...r, action: u ? "update" : "new", oldCode: u?.newCode ? u.code : null };
      }),
      counts: {
        create: plan.creates.length, update: plan.updates.length, priceChanges: plan.updates.filter((u) => u.priceChanged).length, archive: plan.archives.length,
        partNos: plan.updates.filter((u) => u.newCode).length, partNoConflicts: plan.codeConflicts.length,
      },
      archives: plan.archives.slice(0, 300),
      codeConflicts: plan.codeConflicts.slice(0, 300),
    };
  } catch (e) {
    return { status: "error", message: publicError(e, "We could not read this file", [MasterFileError]) };
  }
}

const money = z.number().finite().min(0).max(1e10).nullable();
const rowSchema = z.object({
  category: z.enum(MASTER_CATEGORIES.map((c) => c.key) as [MasterRow["category"], ...MasterRow["category"][]]),
  sheet: z.string().max(60), rowNo: z.number().int().min(1), sort: z.number().int().min(1),
  code: z.string().trim().max(40).nullable(), description: z.string().trim().min(1).max(4000), name: z.string().trim().min(1).max(200),
  groupName: z.string().trim().min(1).max(120), make: z.string().trim().max(80).nullable(), uom: z.string().trim().min(1).max(20),
  supplierPrice: money, customerPrice: money, erectionRate: money,
});

export async function applyMasterImportAction(form: FormData) {
  let target: string;
  try {
    const user = await requireWrite("items");
    const rows = z.array(rowSchema).min(1, "Nothing to import").max(5000).parse(JSON.parse(String(form.get("rows") ?? "[]")));
    const replace = form.get("replace") === "on";
    const db = await getDb();
    const r = await applyMasterImport(db, user.id, rows, replace);
    revalidatePath("/items");
    revalidatePath("/tech-boq");
    const partNos = r.partNos ? `, ${r.partNos} part number${r.partNos === 1 ? "" : "s"} updated` : "";
    const conflicts = r.partNoConflicts ? `, ${r.partNoConflicts} part number${r.partNoConflicts === 1 ? "" : "s"} not used (already on another item)` : "";
    target = `/items/master-import?ok=${encodeURIComponent(`Master BOQ imported: ${r.created} new, ${r.updated} updated (${r.priceChanges} with new prices)${partNos}${conflicts}${replace ? `, ${r.archived} old items archived` : ""}`)}`;
  } catch (e) {
    target = `/items/master-import?err=${encodeURIComponent(e instanceof SyntaxError ? "The preview was damaged. Upload the file again" : publicError(e))}`;
  }
  redirect(target);
}
