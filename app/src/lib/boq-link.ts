/**
 * Linking BOQ template lines to the item master. Maintainer: Sirah Digital.
 *
 * A linked line carries the item's cost, stock and budget into every quotation made from the template;
 * a free text line is priced by hand. The linking page suggests items (./item-match); a person accepts,
 * picks another, types a code, or makes a new item from the line. Nothing is deleted.
 */
import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { auditLog, boqTemplateLines, boqTemplates, items } from "@/db/schema";
import { groupFromSection, itemNameFromLine, suggestItemsForText, autoPick, type ItemSuggestion, type MatchItem } from "./item-match";
import { nextItemCodes } from "./master-import-apply";

export type LinkChoice = { lineId: number; choice: string; code?: string };
export type LinkResult = { linked: number; created: number; left: number; errors: string[] };

export async function loadMatchItems(db: DB): Promise<MatchItem[]> {
  return db.select({ id: items.id, code: items.code, name: items.name, groupName: items.groupName, size: items.size, make: items.make, uom: items.uom })
    .from(items).where(eq(items.active, true)).orderBy(asc(items.code));
}

export type UnlinkedLine = { id: number; boqRef: string | null; section: string | null; description: string; uom: string; suggestions: ItemSuggestion[]; pick: number | null };

/** The template's free text lines with up to five suggestions each and the one to pre-select. */
export async function unlinkedWithSuggestions(db: DB, templateId: number): Promise<UnlinkedLine[]> {
  const lines = await db.select().from(boqTemplateLines)
    .where(and(eq(boqTemplateLines.templateId, templateId), isNull(boqTemplateLines.itemId)))
    .orderBy(asc(boqTemplateLines.sortOrder), asc(boqTemplateLines.id));
  if (!lines.length) return [];
  const list = await loadMatchItems(db);
  return lines.map((l) => {
    const suggestions = suggestItemsForText(l.description, list, 5);
    return { id: l.id, boqRef: l.boqRef, section: l.section, description: l.description, uom: l.uom, suggestions, pick: autoPick(suggestions)?.item.id ?? null };
  });
}

/**
 * Applies the choices in one transaction. choice: "" = leave as free text, "new" = make an item from the line,
 * otherwise an item id. A typed code wins over the choice. createItems = the user may add items.
 */
export async function applyLinkChoices(db: DB, userId: number, templateId: number, choices: LinkChoice[], opts: { createItems: boolean }): Promise<LinkResult> {
  const [t] = await db.select({ id: boqTemplates.id, system: boqTemplates.system, name: boqTemplates.name }).from(boqTemplates).where(eq(boqTemplates.id, templateId));
  if (!t) throw new Error("Template not found");
  const ids = choices.map((c) => c.lineId);
  const lines = ids.length
    ? await db.select().from(boqTemplateLines).where(and(eq(boqTemplateLines.templateId, templateId), inArray(boqTemplateLines.id, ids), isNull(boqTemplateLines.itemId)))
    : [];
  const byId = new Map(lines.map((l) => [l.id, l]));
  const codes = [...new Set(choices.map((c) => c.code?.trim().toUpperCase()).filter((c): c is string => !!c))];
  const pickedIds = [...new Set(choices.map((c) => Number(c.choice)).filter((n) => Number.isInteger(n) && n > 0))];
  const known = codes.length || pickedIds.length
    ? await db.select({ id: items.id, code: items.code }).from(items)
      .where(sql`${items.active} = true and (${codes.length ? sql`upper(${items.code}) in (${sql.join(codes.map((c) => sql`${c}`), sql`, `)})` : sql`false`} or ${pickedIds.length ? inArray(items.id, pickedIds) : sql`false`})`)
    : [];
  const idByCode = new Map(known.map((k) => [k.code.toUpperCase(), k.id]));
  const validIds = new Set(known.map((k) => k.id));

  const errors: string[] = [];
  const links: { lineId: number; itemId: number }[] = [];
  const toCreate: (typeof lines)[number][] = [];
  let left = 0;
  for (const c of choices) {
    const l = byId.get(c.lineId);
    if (!l) continue; // already linked or not in this template
    const ref = l.boqRef ? `Line ${l.boqRef}` : `Line ${l.id}`;
    const code = c.code?.trim().toUpperCase();
    if (code) {
      const id = idByCode.get(code);
      if (id) links.push({ lineId: l.id, itemId: id });
      else { errors.push(`${ref}: no active item with code ${code}`); left++; }
    } else if (c.choice === "new") {
      if (opts.createItems) toCreate.push(l);
      else { errors.push(`${ref}: you cannot add items, so it was left as free text`); left++; }
    } else if (c.choice) {
      const id = Number(c.choice);
      if (validIds.has(id)) links.push({ lineId: l.id, itemId: id });
      else { errors.push(`${ref}: that item is no longer active`); left++; }
    } else left++;
  }

  return db.transaction(async (tx) => {
    const created: { lineId: number; itemId: number; code: string }[] = [];
    if (toCreate.length) {
      const newCodes = await nextItemCodes(tx as unknown as DB, toCreate.length);
      const rows = await tx.insert(items).values(toCreate.map((l, i) => ({
        code: newCodes[i], name: itemNameFromLine(l.description), system: t.system, groupName: groupFromSection(l.section),
        uom: l.uom || "Nos", description: l.description.slice(0, 4000),
      }))).returning({ id: items.id, code: items.code });
      rows.forEach((r, i) => created.push({ lineId: toCreate[i].id, itemId: r.id, code: r.code }));
    }
    const all = [...links, ...created];
    for (const a of all) {
      await tx.update(boqTemplateLines).set({ itemId: a.itemId }).where(and(eq(boqTemplateLines.id, a.lineId), isNull(boqTemplateLines.itemId)));
    }
    const audits = [
      ...created.map((c) => ({ userId, action: "create", entityType: "item", entityId: c.itemId, details: { code: c.code, fromTemplateLine: c.lineId, template: t.name } as never })),
      ...(all.length ? [{ userId, action: "update", entityType: "boq_template", entityId: t.id, details: { linkedLines: all.length, itemsCreated: created.length } as never }] : []),
    ];
    if (audits.length) await tx.insert(auditLog).values(audits);
    return { linked: all.length, created: created.length, left, errors };
  });
}
