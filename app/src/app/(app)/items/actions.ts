"use server";
import { normalizeUom } from "@/lib/units";
import { publicError } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { items, priceHistory } from "@/db/schema";
import { getSession, requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { SYSTEMS, type Role } from "@/lib/constants";
import { canEditItemHsn, canSeeBuyingCost } from "@/lib/rbac";
import { hsnProblem, normalizeHsn } from "@/lib/hsn";
import { fmtDate, round2, todayIST } from "@/lib/format";
import { recordLatestCost } from "@/lib/items";
import { loadMatchItems } from "@/lib/boq-link";
import { similarItems } from "@/lib/item-match";

const optStr = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const optNum = z.union([z.literal(""), z.coerce.number().min(0)]).optional().transform((v) => (v === "" || v === undefined ? null : v));

const itemSchema = z.object({
  code: z.string().trim().min(1, "Code is required").max(40).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(1, "Name is required").max(200),
  system: z.enum(Object.keys(SYSTEMS) as [keyof typeof SYSTEMS, ...(keyof typeof SYSTEMS)[]]),
  groupName: z.string().trim().min(1, "Group is required").max(120),
  size: optStr(40),
  make: optStr(80),
  uom: z.string().trim().min(1).max(20).transform((u) => normalizeUom(u)),
  hsn: optStr(20),
  gstRate: z.coerce.number().min(0).max(28),
  // optional: the field is shown only to roles that may see markup (canSeeBuyingCost)
  markupPct: z.preprocess((v) => (v === undefined || v === "" ? undefined : v), z.coerce.number().min(0).max(500).optional()),
  erectionRate: z.coerce.number().min(0).default(0),
  reorderLevel: z.coerce.number().min(0).default(0),
  description: optStr(4000),
});

function parse(fd: FormData, role?: Role) {
  const raw = Object.fromEntries(fd.entries());
  const r = itemSchema.safeParse(raw);
  // a role that cannot see markup cannot set it either: create uses the default, update keeps the current value
  if (r.success && (!canSeeBuyingCost(role) || r.data.markupPct === undefined)) delete r.data.markupPct;
  return r;
}
const firstErr = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input";

export async function createItem(fd: FormData) {
  const user = await requireWrite("items");
  const p = parse(fd, user.role);
  if (!p.success) redirect("/items/new?err=" + encodeURIComponent(firstErr(p.error)));
  const listPrice = optNum.safeParse(fd.get("listPrice") ?? "");
  const db = await getDb();
  let target: string;
  try {
    const dup = await db.select({ id: items.id }).from(items).where(sql`upper(${items.code}) = ${p.data.code}`);
    if (dup.length) throw new Error(`Item code ${p.data.code} already exists`);
    const lp = listPrice.success && listPrice.data != null ? round2(listPrice.data) : null;
    const [row] = await db.insert(items).values({ ...p.data, listPrice: lp, volatilePrice: fd.get("volatilePrice") === "on" }).returning({ id: items.id });
    if (lp != null) {
      await db.insert(priceHistory).values({ itemId: row.id, kind: "list", rate: lp, date: todayIST(), refType: "manual" });
    }
    await audit(db, user.id, "create", "item", row.id, { code: p.data.code, name: p.data.name });
    target = `/items/${row.id}?ok=` + encodeURIComponent("Item created");
  } catch (e) {
    target = "/items/new?err=" + encodeURIComponent(publicError(e, "Could not create item"));
  }
  revalidatePath("/items");
  redirect(target);
}

export async function updateItem(id: number, fd: FormData) {
  const user = await requireWrite("items");
  const p = parse(fd, user.role);
  if (!p.success) redirect(`/items/${id}/edit?err=` + encodeURIComponent(firstErr(p.error)));
  const db = await getDb();
  let target: string;
  try {
    const dup = await db.select({ id: items.id }).from(items).where(and(sql`upper(${items.code}) = ${p.data.code}`, ne(items.id, id)));
    if (dup.length) throw new Error(`Item code ${p.data.code} is used by another item`);
    const res = await db.update(items).set({ ...p.data, volatilePrice: fd.get("volatilePrice") === "on", active: fd.get("active") === "on" })
      .where(eq(items.id, id)).returning({ id: items.id });
    if (!res.length) throw new Error("Item not found");
    await audit(db, user.id, "update", "item", id, p.data);
    target = `/items/${id}?ok=` + encodeURIComponent("Item updated");
  } catch (e) {
    target = `/items/${id}/edit?err=` + encodeURIComponent(publicError(e, "Could not update item"));
  }
  revalidatePath("/items");
  redirect(target);
}

const listPriceSchema = z.object({
  listPrice: z.coerce.number().positive("List price must be greater than zero"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Manual "Update list price": sets items.listPrice and records price_history kind 'list'. */
export async function updateListPrice(id: number, fd: FormData) {
  const user = await requireWrite("items");
  const p = listPriceSchema.safeParse({ listPrice: fd.get("listPrice"), date: fd.get("date") || undefined });
  if (!p.success) redirect(`/items/${id}?err=` + encodeURIComponent(firstErr(p.error)));
  const db = await getDb();
  let target: string;
  try {
    const [it] = await db.select({ listPrice: items.listPrice }).from(items).where(eq(items.id, id));
    if (!it) throw new Error("Item not found");
    const rate = round2(p.data.listPrice);
    const date = p.data.date ?? todayIST();
    const usedForQuotes = await db.transaction(async (tx) => {
      await tx.update(items).set({ listPrice: rate }).where(eq(items.id, id));
      await tx.insert(priceHistory).values({ itemId: id, kind: "list", rate, date, refType: "manual" });
      return recordLatestCost(tx, id, rate, date, null);
    });
    await audit(db, user.id, "update", "item", id, { listPrice: { from: it.listPrice, to: rate }, usedForQuotes });
    target = `/items/${id}?ok=` + encodeURIComponent(usedForQuotes
      ? `Price updated. New quotations use this price from ${fmtDate(date)}.`
      : "Price saved. A newer purchase price is still used for quotations.");
  } catch (e) {
    target = `/items/${id}?err=` + encodeURIComponent(publicError(e, "Could not update list price"));
  }
  revalidatePath(`/items/${id}`);
  revalidatePath("/items");
  redirect(target);
}

/** Items that look like the one being typed on the item form (name, size, make), for the duplicate warning. */
export async function findSimilarItems(input: { name: string; size?: string; make?: string; excludeId?: number }): Promise<{ id: number; code: string; name: string; size: string | null; make: string | null; reason: string }[]> {
  await requireWrite("items");
  const name = String(input.name ?? "").trim().slice(0, 200);
  if (name.length < 3) return [];
  const db = await getDb();
  const list = await loadMatchItems(db);
  return similarItems({ name, size: input.size?.slice(0, 40) || null, make: input.make?.slice(0, 80) || null }, list, input.excludeId)
    .map((s) => ({ id: s.item.id, code: s.item.code, name: s.item.name, size: s.item.size, make: s.item.make, reason: s.reason }));
}

// ---------------------------------------------------------------- v9: HSN and GST % only (Accounts)
// Accounts keeps the HSN and GST rate of items up to date without editing anything else on the item
// (rbac canEditItemHsn). Admins can use it too; the full item form stays admin only.

/** Like requireWrite, for the HSN and GST % edit: signed in, password set, and allowed by canEditItemHsn. */
async function requireItemTaxEditor() {
  const u = await getSession();
  if (!u) throw new Error("Not signed in");
  if (u.mustChangePassword) throw new Error("Set a new password first");
  if (!canEditItemHsn(u)) throw new Error("You do not have permission for this action");
  return u;
}

/** Fields of the full item form: refused here, so this action cannot change anything but HSN and GST %. */
const OTHER_ITEM_FIELDS = ["code", "name", "system", "groupName", "size", "make", "uom", "markupPct", "erectionRate", "reorderLevel", "description", "listPrice", "active", "volatilePrice"] as const;

const itemTaxSchema = z.object({
  id: z.coerce.number().int().positive("Item not found"),
  hsn: z.preprocess((v) => normalizeHsn(typeof v === "string" ? v : ""), z.string().refine((v) => !hsnProblem(v), { message: "HSN/SAC is 4 to 8 digits, for example 8424 or 998719" })),
  gstRate: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().min(0, "GST % cannot be negative").max(28, "GST % is at most 28").optional()),
});
/** Only back to an items page. */
const itemsBack = (v: FormDataEntryValue | null, id: number) => {
  const s = typeof v === "string" ? v : "";
  return /^\/items(\/\d+)?(\?[\w=&%.-]*)?$/.test(s) ? s : `/items/${id}`;
};

/** Saves an item's HSN (and GST % when sent). Audited with before and after. */
export async function updateItemTax(fd: FormData) {
  const user = await requireItemTaxEditor();
  const id = Number(fd.get("id")) || 0;
  const back = itemsBack(fd.get("back"), id);
  const sep = back.includes("?") ? "&" : "?";
  let target: string;
  try {
    const extra = OTHER_ITEM_FIELDS.filter((k) => fd.has(k));
    if (extra.length) throw new Error("Only the HSN and GST % can be changed here. Use Edit item for the rest");
    const p = itemTaxSchema.parse({ id: fd.get("id"), hsn: fd.get("hsn") ?? "", gstRate: fd.has("gstRate") ? fd.get("gstRate") : undefined });
    const db = await getDb();
    const [it] = await db.select({ id: items.id, code: items.code, hsn: items.hsn, gstRate: items.gstRate }).from(items).where(eq(items.id, p.id));
    if (!it) throw new Error("Item not found");
    const next = { hsn: p.hsn || null, ...(p.gstRate !== undefined ? { gstRate: p.gstRate } : {}) };
    const changes: Record<string, [unknown, unknown]> = {};
    if ((it.hsn ?? null) !== next.hsn) changes.hsn = [it.hsn ?? null, next.hsn];
    if (next.gstRate !== undefined && Number(it.gstRate) !== next.gstRate) changes.gstRate = [Number(it.gstRate), next.gstRate];
    if (!Object.keys(changes).length) {
      target = `${back}${sep}ok=` + encodeURIComponent(`Nothing changed on ${it.code}`);
    } else {
      await db.update(items).set(next).where(eq(items.id, it.id));
      await audit(db, user.id, "update", "item", it.id, { code: it.code, via: "hsn_gst_edit" }, changes);
      target = `${back}${sep}ok=` + encodeURIComponent(`${it.code}: ${changes.hsn ? `HSN ${next.hsn ?? "cleared"}` : ""}${changes.hsn && changes.gstRate ? ", " : ""}${changes.gstRate ? `GST ${next.gstRate}%` : ""} saved`);
    }
  } catch (e) {
    target = `${back}${sep}err=` + encodeURIComponent(e instanceof z.ZodError ? firstErr(e) : publicError(e, "Could not save the HSN"));
  }
  revalidatePath("/items");
  if (id) revalidatePath(`/items/${id}`);
  redirect(target);
}
