"use server";
/**
 * v10 vendor supply (meeting 31 Dec 2026): the categories a vendor supplies, and a price list Excel upload
 * (preview, then save). Vendors master editors only. Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { items, vendorCategories, vendors } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { publicError } from "@/lib/errors";
import { todayIST } from "@/lib/format";
import {
  PurchaseError, VENDOR_CATEGORY_KINDS, applyPriceList, categoryItemsWhere, categoryLabel, matchPriceList, normCategoryValue,
} from "@/lib/purchasing";
import { PriceListFileError, readPriceListFile } from "./_lib/price-list-file";
import type { PriceListPreviewState } from "./_lib/price-list-types";

const categorySchema = z.object({
  category: z.string().min(1, "Choose a category").transform((v, ctx) => {
    const at = v.indexOf("|");
    const kind = v.slice(0, at);
    const value = normCategoryValue(v.slice(at + 1));
    if (at < 1 || !(VENDOR_CATEGORY_KINDS as readonly string[]).includes(kind) || !value || value.length > 120) {
      ctx.addIssue({ code: "custom", message: "Choose a category" });
      return z.NEVER;
    }
    return { kind: kind as (typeof VENDOR_CATEGORY_KINDS)[number], value };
  }),
  note: z.string().trim().max(300).optional().transform((v) => (v ? v : null)),
});

/** Add a category (item group, BOQ category or system) this vendor supplies: every item in it lists the vendor. */
export async function addVendorCategory(vendorId: number, fd: FormData) {
  const user = await requireWrite("vendors");
  const p = categorySchema.safeParse({ category: String(fd.get("category") ?? ""), note: String(fd.get("note") ?? "") });
  let target: string;
  if (!p.success) target = `/vendors/${vendorId}?err=` + encodeURIComponent(p.error.issues[0]?.message ?? "Choose a category");
  else {
    try {
      const db = await getDb();
      const { kind, value } = p.data.category;
      const [v] = await db.select({ id: vendors.id }).from(vendors).where(eq(vendors.id, vendorId));
      if (!v) throw new Error("Vendor not found");
      const [{ n }] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(items).where(and(categoryItemsWhere(kind, value), eq(items.active, true)));
      if (!Number(n)) throw new Error("No items are in this category");
      const dup = await db.select({ id: vendorCategories.id }).from(vendorCategories)
        .where(and(eq(vendorCategories.vendorId, vendorId), eq(vendorCategories.kind, kind), sql`lower(${vendorCategories.value}) = lower(${value})`));
      if (dup.length) throw new Error("This vendor already has that category");
      const [row] = await db.insert(vendorCategories).values({ vendorId, kind, value, note: p.data.note, createdBy: user.id }).returning({ id: vendorCategories.id });
      await audit(db, user.id, "create", "vendor_category", vendorId, { id: row.id, kind, value, note: p.data.note, items: Number(n) });
      target = `/vendors/${vendorId}?ok=` + encodeURIComponent(`${categoryLabel(kind, value)} added. ${n} item${Number(n) === 1 ? "" : "s"} now suggest this vendor.`);
    } catch (e) {
      target = `/vendors/${vendorId}?err=` + encodeURIComponent(publicError(e, "Could not add the category"));
    }
  }
  revalidatePath(`/vendors/${vendorId}`);
  redirect(target);
}

export async function removeVendorCategory(vendorId: number, categoryId: number) {
  const user = await requireWrite("vendors");
  const db = await getDb();
  const [row] = await db.delete(vendorCategories)
    .where(and(eq(vendorCategories.id, categoryId), eq(vendorCategories.vendorId, vendorId)))
    .returning({ kind: vendorCategories.kind, value: vendorCategories.value });
  if (row) await audit(db, user.id, "delete", "vendor_category", vendorId, { id: categoryId, kind: row.kind, value: row.value });
  revalidatePath(`/vendors/${vendorId}`);
  redirect(`/vendors/${vendorId}?ok=` + encodeURIComponent(row ? `${categoryLabel(row.kind, row.value)} removed from this vendor` : "Category already removed"));
}

// ------------------------------------------------------------------ price list Excel
/** Step 1: read the file and match its rows to items. Nothing is saved. */
export async function previewPriceList(vendorId: number, _prev: PriceListPreviewState, fd: FormData): Promise<PriceListPreviewState> {
  try {
    await requireWrite("vendors");
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) return { status: "error", message: "Choose the price list file first" };
    const parsed = await readPriceListFile(file.name, new Uint8Array(await file.arrayBuffer()));
    if (parsed.headerRow == null) return { status: "error", message: parsed.problems[0] ?? "We could not read this file" };
    const db = await getDb();
    const m = await matchPriceList(db, vendorId, parsed.rows);
    return {
      status: "ready", fileName: file.name.slice(0, 120), sheet: parsed.sheet,
      matched: m.matched, unmatched: m.unmatched.slice(0, 500), problems: parsed.problems.slice(0, 100), duplicates: m.duplicates,
    };
  } catch (e) {
    return { status: "error", message: publicError(e, "We could not read this file", [PriceListFileError]) };
  }
}

const applyRow = z.object({
  itemId: z.number().int().positive(),
  rate: z.number().finite().positive().max(1e9),
  leadTimeDays: z.number().int().min(0).max(365).nullable(),
});

/** Step 2: save the previewed rates as this vendor's rates (today's date). */
export async function applyPriceListAction(vendorId: number, fd: FormData) {
  let target: string;
  try {
    const user = await requireWrite("vendors");
    const rows = z.array(applyRow).min(1, "Nothing to save").max(5000).parse(JSON.parse(String(fd.get("rows") ?? "[]")));
    const useForQuotes = fd.get("useForQuotes") === "on";
    const db = await getDb();
    const today = todayIST();
    const r = await applyPriceList(db, vendorId, rows, today, { useForQuotes });
    await audit(db, user.id, "update", "vendor_item", vendorId, { priceList: String(fd.get("fileName") ?? "").slice(0, 120), saved: r.saved, latestCost: r.latestCost, date: today });
    target = `/vendors/${vendorId}?ok=` + encodeURIComponent(`Price list saved: ${r.saved} rate${r.saved === 1 ? "" : "s"}${useForQuotes ? `, ${r.latestCost} now used for new quotations` : ""}`);
  } catch (e) {
    target = `/vendors/${vendorId}?tab=upload&err=` + encodeURIComponent(e instanceof SyntaxError ? "The preview was damaged. Upload the file again" : publicError(e, "Could not save the price list", [PurchaseError]));
  }
  revalidatePath(`/vendors/${vendorId}`);
  redirect(target);
}
