/**
 * HSN/SAC on document lines, database side (see lib/hsn.ts for the rules). Maintainer: Sirah Digital.
 *
 * - suggestHsn: for a free-text line, the HSN of the newest line with the same or a very similar description
 *   (tax invoices, bills, quotations, proformas) or an item with that exact name, else the keyword list.
 * - prefillHsn: the HSN for lines built on the server (an invoice or proforma from an order): item first.
 * - saveHsnToItems: the "Also save to the item master" tick. Only for people who may edit HSN on items
 *   (rbac canEditItemHsn); each change is audited on the item with before and after.
 */
import "server-only";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db";
import { items, proformaInvoiceLines, proformaInvoices, quotationLines, quotations, salesInvoiceLines, salesInvoices } from "@/db/schema";
import { audit } from "@/lib/audit";
import { canEditItemHsn, type AccessOverrides } from "@/lib/rbac";
import type { Role } from "@/lib/constants";
import type { Tx } from "@/lib/orders";
import { descriptionKey, hsnProblem, normalizeHsn, suggestFrom, type HsnCandidate, type HsnSource, type HsnSuggestion } from "./hsn";

/** Zod field for a line's HSN: normalised, blank becomes null, otherwise 4 to 8 digits. */
export const lineHsnField = z.preprocess(
  (v) => (typeof v === "string" && normalizeHsn(v) ? normalizeHsn(v) : null),
  z.string().refine((v) => !hsnProblem(v), { message: "HSN/SAC is 4 to 8 digits, for example 8424 or 998719" }).nullable(),
).optional();

/** "Also save to the item master" on a line (sent only for item lines whose HSN differs from the item's). */
export const hsnToItemField = z.preprocess((v) => v === true || v === "on" || v === "1" || v === "true", z.boolean()).optional();

/** How many recent lines per document type are compared for a similar description. */
const HISTORY_ROWS = 1500;

/** Recent lines that had an HSN, newest first, plus items whose name is exactly one of the texts. */
async function candidates(db: DB | Tx, texts: string[] = []): Promise<HsnCandidate[]> {
  const names = [...new Set(texts.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 200);
  const [inv, quo, pro, its] = await Promise.all([
    db.select({ description: salesInvoiceLines.description, hsn: salesInvoiceLines.hsn, ref: salesInvoices.number, date: salesInvoices.invoiceDate, id: salesInvoiceLines.id })
      .from(salesInvoiceLines).innerJoin(salesInvoices, eq(salesInvoices.id, salesInvoiceLines.invoiceId))
      .where(and(isNotNull(salesInvoiceLines.hsn), sql`${salesInvoices.status} <> 'cancelled'`)).orderBy(desc(salesInvoiceLines.id)).limit(HISTORY_ROWS),
    db.select({ description: quotationLines.description, hsn: quotationLines.hsn, ref: quotations.number, date: quotations.quoteDate, id: quotationLines.id })
      .from(quotationLines).innerJoin(quotations, eq(quotations.id, quotationLines.quotationId))
      .where(isNotNull(quotationLines.hsn)).orderBy(desc(quotationLines.id)).limit(HISTORY_ROWS),
    db.select({ description: proformaInvoiceLines.description, hsn: proformaInvoiceLines.hsn, ref: proformaInvoices.number, date: proformaInvoices.proformaDate, id: proformaInvoiceLines.id })
      .from(proformaInvoiceLines).innerJoin(proformaInvoices, eq(proformaInvoices.id, proformaInvoiceLines.proformaId))
      .where(isNotNull(proformaInvoiceLines.hsn)).orderBy(desc(proformaInvoiceLines.id)).limit(HISTORY_ROWS),
    names.length
      ? db.select({ description: items.name, hsn: items.hsn, ref: items.code }).from(items)
        .where(and(isNotNull(items.hsn), inArray(sql`lower(trim(${items.name}))`, names))).limit(names.length * 3)
      : Promise.resolve([] as { description: string; hsn: string | null; ref: string }[]),
  ]);
  const dated = [...inv, ...quo, ...pro].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
  return [
    ...its.map((i) => ({ description: i.description, hsn: i.hsn ?? "", ref: `item ${i.ref}` })),
    ...dated.map((r) => ({ description: r.description, hsn: r.hsn ?? "", ref: r.ref })),
  ];
}

/** The HSN to suggest for a free-text description, or null. */
export async function suggestHsn(db: DB | Tx, text: string): Promise<HsnSuggestion | null> {
  const t = String(text ?? "").slice(0, 2000);
  if (descriptionKey(t).length < 3) return null;
  return suggestFrom(t, await candidates(db, [t]));
}

/** Suggestions for many free-text lines at once (the line editors ask in one go), same order; at most 100. */
export async function suggestHsnMany(db: DB | Tx, texts: string[]): Promise<(HsnSuggestion | null)[]> {
  const list = texts.slice(0, 100).map((t) => String(t ?? "").slice(0, 2000));
  const asked = list.filter((t) => descriptionKey(t).length >= 3);
  if (!asked.length) return list.map(() => null);
  const pool = await candidates(db, asked);
  return list.map((t) => (descriptionKey(t).length >= 3 ? suggestFrom(t, pool) : null));
}

/** HSN for lines made on the server: the item's HSN, else a suggestion. Same order as the lines given. */
export async function prefillHsn(db: DB | Tx, lines: { itemId: number | null; description: string }[]): Promise<({ hsn: string; source: Exclude<HsnSource, "typed">; note?: string } | null)[]> {
  const ids = [...new Set(lines.map((l) => l.itemId).filter((x): x is number => x != null))];
  const itemHsn = new Map((ids.length ? await db.select({ id: items.id, hsn: items.hsn }).from(items).where(inArray(items.id, ids)) : []).map((r) => [r.id, normalizeHsn(r.hsn)]));
  let pool: HsnCandidate[] | null = null;
  const out: ({ hsn: string; source: Exclude<HsnSource, "typed">; note?: string } | null)[] = [];
  for (const l of lines) {
    const ih = l.itemId != null ? itemHsn.get(l.itemId) : "";
    if (ih && !hsnProblem(ih)) { out.push({ hsn: ih, source: "item" }); continue; }
    pool ??= await candidates(db, lines.map((x) => x.description));
    out.push(suggestFrom(l.description, pool));
  }
  return out;
}

export type HsnToItem = { itemId: number | null; hsn?: string | null; hsnToItem?: boolean };

/**
 * Writes the HSN of ticked item lines to the item master, for people allowed to (canEditItemHsn); for anyone else
 * nothing changes. Items that already have that HSN are skipped. Audited per item ({ hsn: [before, after] }).
 * @returns how many items changed
 */
export async function saveHsnToItems(db: DB, who: { id: number; role: Role; access?: AccessOverrides | null }, lines: HsnToItem[], via: { type: string; id: number; number?: string | null }): Promise<number> {
  if (!canEditItemHsn(who)) return 0;
  const want = new Map<number, string>();
  for (const l of lines) {
    const h = normalizeHsn(l.hsn);
    if (l.hsnToItem && l.itemId != null && h && !hsnProblem(h)) want.set(l.itemId, h);
  }
  if (!want.size) return 0;
  const rows = await db.select({ id: items.id, code: items.code, hsn: items.hsn }).from(items).where(inArray(items.id, [...want.keys()]));
  let n = 0;
  for (const r of rows) {
    const h = want.get(r.id)!;
    if (normalizeHsn(r.hsn) === h) continue;
    await db.update(items).set({ hsn: h }).where(eq(items.id, r.id));
    await audit(db, who.id, "update", "item", r.id, { code: r.code, hsnFrom: via.type, refId: via.id, refNumber: via.number ?? null }, { hsn: [r.hsn ?? null, h] });
    n++;
  }
  return n;
}
