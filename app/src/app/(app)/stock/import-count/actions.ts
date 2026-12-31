"use server";
/**
 * Physical stock count import (client, 31 Dec 2026): upload the count sheet, preview, apply. Stock writers only
 * (rbac stock write); adding unmatched rows as new items also needs item master write.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { publicError } from "@/lib/errors";
import { todayIST } from "@/lib/format";
import { canWrite } from "@/lib/rbac";
import { COUNT_MAX_DESCRIPTION, COUNT_MAX_ROWS } from "@/lib/stock-count";
import { StockCountError, applyStockCount, checkCountDate, previewStockCount, readStockCountWorkbook } from "@/lib/stock-count-server";
import type { CountPreviewState } from "./types";

export async function previewStockCountAction(_prev: CountPreviewState, form: FormData): Promise<CountPreviewState> {
  try {
    const user = await requireWrite("stock");
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return { status: "error", message: "Choose the stock count Excel file first" };
    const date = checkCountDate(String(form.get("date") || todayIST()));
    const parsed = await readStockCountWorkbook(file.name, new Uint8Array(await file.arrayBuffer()));
    const db = await getDb();
    const preview = await previewStockCount(db, parsed.rows, date);
    return { status: "ready", fileName: file.name.slice(0, 120), date, canCreate: canWrite(user, "items"), sheets: parsed.sheets, warnings: parsed.warnings, ...preview };
  } catch (e) {
    return { status: "error", message: publicError(e, "We could not read this file", [StockCountError]) };
  }
}

const text = (max: number) => z.string().trim().min(1).max(max);
const rowSchema = z.object({
  sheet: z.string().max(60),
  rowNo: z.number().int().min(1),
  code: z.string().trim().max(40).nullable(),
  description: text(COUNT_MAX_DESCRIPTION),
  make: z.string().trim().max(80).nullable(),
  qty: z.number().finite().min(0).max(1e9),
  uom: text(20),
  choice: z.union([z.enum(["auto", "create", "skip"]), z.number().int().positive()]),
});
const applySchema = z.object({
  date: z.string(),
  fileName: z.string().max(120).default(""),
  rows: z.array(rowSchema).min(1, "Nothing to import").max(COUNT_MAX_ROWS),
});

export async function applyStockCountAction(form: FormData) {
  let target: string;
  try {
    const user = await requireWrite("stock");
    const p = applySchema.parse({ date: String(form.get("date") ?? ""), fileName: String(form.get("fileName") ?? ""), rows: JSON.parse(String(form.get("rows") ?? "[]")) });
    const db = await getDb();
    const r = await applyStockCount(db, user.id, { ...p, canCreate: canWrite(user, "items") });
    revalidatePath("/stock");
    revalidatePath("/items");
    const parts = [`${r.adjusted} adjusted`, `${r.opening} opening stock`, `${r.unchanged} already matching`];
    if (r.created) parts.push(`${r.created} new items`);
    if (r.skipped) parts.push(`${r.skipped} rows skipped`);
    target = `/stock?ok=${encodeURIComponent(`Stock count of ${p.date} applied: ${parts.join(", ")}`)}`;
  } catch (e) {
    target = `/stock/import-count?err=${encodeURIComponent(e instanceof SyntaxError ? "The preview was damaged. Upload the file again" : publicError(e, "Could not apply the stock count", [StockCountError]))}`;
  }
  redirect(target);
}
