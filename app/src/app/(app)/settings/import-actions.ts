"use server";
/**
 * Settings › Imports: preview and import a masters sheet (customers, vendors, items, BOQ templates). Admin only on the
 * server (requireWrite("settings", "imports")). The import re-reads the uploaded file and re-matches it against a fresh read,
 * so what is written is exactly what the plan says now, never a stale preview. Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { MASTER_IMPORT_MAX_BYTES, isMasterKind, parseMasterGrid, planMasterImport, type MasterKind, type MasterPlan, type PlanRow, type PlanSkip } from "@/lib/master-import";
import { applyMasterPlan, loadExisting, type ImportResult } from "@/lib/master-import-apply";
import { errMsg } from "../projects/_lib/forms";
import { CreditFileError, readSheetFile } from "./_lib/credit-file";

/** Rows sent back for the preview table (the full plan can be 5,000 rows; the page shows the first ones). */
const PREVIEW_ROWS = 300;

export type MasterImportState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "preview"; token: string; kind: MasterKind; fileName: string; addOnly: boolean; counts: MasterPlan["counts"]; newTemplates: string[];
      rows: PlanRow[]; skipped: PlanSkip[]; more: number }
  | { status: "done"; token: string; kind: MasterKind; fileName: string; result: ImportResult };

async function planFrom(form: FormData): Promise<{ kind: MasterKind; fileName: string; addOnly: boolean; plan: MasterPlan }> {
  const kind = form.get("kind");
  if (!isMasterKind(kind)) throw new CreditFileError("Choose what to import.");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new CreditFileError("Choose the CSV or Excel file to upload.");
  if (file.size > MASTER_IMPORT_MAX_BYTES) throw new CreditFileError("The file is larger than 5 MB.");
  const fileName = file.name.replace(/[\\/]/g, "_").slice(0, 160) || "file";
  const grid = await readSheetFile(fileName, new Uint8Array(await file.arrayBuffer()), MASTER_IMPORT_MAX_BYTES);
  const sheet = parseMasterGrid(kind, grid);
  if ("error" in sheet) throw new CreditFileError(sheet.error);
  const addOnly = form.get("mode") === "add";
  const plan = planMasterImport(kind, sheet, await loadExisting(await getDb(), kind), { addOnly });
  return { kind, fileName, addOnly, plan };
}

const failure = (e: unknown): MasterImportState => {
  if (e instanceof CreditFileError) return { status: "error", message: e.message };
  if (e instanceof Error && /permission|signed in/i.test(e.message)) return { status: "error", message: e.message };
  return { status: "error", message: errMsg(e, "Could not read the file. Please try again.") };
};

export async function previewMasterImport(_prev: MasterImportState, form: FormData): Promise<MasterImportState> {
  try {
    await requireWrite("settings", "imports");
    const { kind, fileName, addOnly, plan } = await planFrom(form);
    // changes first, so the preview shows what will actually happen
    const order = { new: 0, update: 1, same: 2 } as const;
    const rows = [...plan.rows].sort((a, b) => order[a.action] - order[b.action] || a.row - b.row);
    return {
      status: "preview", token: `${Date.now()}`, kind, fileName, addOnly, counts: plan.counts, newTemplates: plan.newTemplates,
      rows: rows.slice(0, PREVIEW_ROWS), skipped: plan.skipped.slice(0, PREVIEW_ROWS), more: Math.max(0, rows.length - PREVIEW_ROWS),
    };
  } catch (e) {
    return failure(e);
  }
}

export async function applyMasterImport(_prev: MasterImportState, form: FormData): Promise<MasterImportState> {
  try {
    const user = await requireWrite("settings", "imports");
    const { kind, fileName, plan } = await planFrom(form);
    if (!plan.counts.new && !plan.counts.update) throw new CreditFileError("Nothing to import: every row is already saved or skipped.");
    const result = await applyMasterPlan(await getDb(), user.id, plan, fileName);
    for (const p of ["/customers", "/vendors", "/items", "/boq-templates", "/settings/imports"]) revalidatePath(p);
    return { status: "done", token: `${Date.now()}`, kind, fileName, result };
  } catch (e) {
    return failure(e);
  }
}
