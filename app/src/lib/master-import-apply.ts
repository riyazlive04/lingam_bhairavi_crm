/**
 * Database side of the masters import: loads what is saved (for matching) and writes a plan from ./master-import in
 * one transaction. Inserts go in chunks; only rows marked new or update are written; nothing is deleted.
 * Every created or updated record gets an audit row against the importing user. Maintainer: Sirah Digital.
 */
import "server-only";
import { asc, inArray, like, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { auditLog, boqTemplateLines, boqTemplates, customers, items, priceHistory, vendors } from "@/db/schema";
import { getCustomerDefaults } from "./document-settings";
import { todayIST } from "./format";
import type { Cell, ExistingSets, MasterKind, MasterPlan } from "./master-import";

const CHUNK = 500;
const chunks = <T,>(list: T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

/** Saved records the plan is matched against (only the fields the import can change, so "same" is exact). */
export async function loadExisting(db: DB, kind: MasterKind): Promise<ExistingSets> {
  if (kind === "customers" || kind === "vendors") {
    const t = kind === "customers" ? customers : vendors;
    const rows = await db.select().from(t);
    return { [kind]: rows.map((r) => ({ ...r, gstin: r.gstin })) } as ExistingSets;
  }
  const its = await db.select({
    id: items.id, code: items.code, name: items.name, size: items.size, make: items.make, system: items.system, groupName: items.groupName,
    uom: items.uom, hsn: items.hsn, gstRate: items.gstRate, listPrice: items.listPrice, erectionRate: items.erectionRate,
    markupPct: items.markupPct, reorderLevel: items.reorderLevel, volatilePrice: items.volatilePrice, description: items.description,
  }).from(items);
  if (kind === "items") return { items: its };
  const tpls = await db.select({ id: boqTemplates.id, name: boqTemplates.name }).from(boqTemplates);
  const lines = await db.select({
    id: boqTemplateLines.id, templateId: boqTemplateLines.templateId, description: boqTemplateLines.description, section: boqTemplateLines.section,
    boqRef: boqTemplateLines.boqRef, uom: boqTemplateLines.uom, defaultQty: boqTemplateLines.defaultQty, itemId: boqTemplateLines.itemId,
  }).from(boqTemplateLines).orderBy(asc(boqTemplateLines.sortOrder));
  return {
    items: its,
    templates: tpls.map((t) => ({ ...t, lines: lines.filter((l) => l.templateId === t.id) })),
  };
}

const pick = (set: Record<string, Cell>, keys: readonly string[]) => {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (set[k] !== undefined) out[k] = set[k];
  return out;
};
const PARTY_FIELDS = ["name", "contactPerson", "phone", "email", "gstin", "address", "city", "paymentTermsDays", "notes"] as const;
const CUSTOMER_FIELDS = [...PARTY_FIELDS, "state", "type", "creditLimit"] as const;
const VENDOR_FIELDS = [...PARTY_FIELDS, "systems"] as const;
const ITEM_FIELDS = ["code", "name", "size", "make", "system", "groupName", "uom", "hsn", "gstRate", "listPrice", "erectionRate", "markupPct", "reorderLevel", "volatilePrice", "description"] as const;
const LINE_FIELDS = ["section", "boqRef", "uom", "defaultQty"] as const;

export type ImportResult = { created: number; updated: number; unchanged: number; skipped: number; templatesCreated: number };

/** Next free automatic item codes: ITM-00001, ITM-00002, ... after the highest one in use. */
export async function nextItemCodes(db: DB, n: number): Promise<string[]> {
  const used = await db.select({ code: items.code }).from(items).where(like(items.code, "ITM-%"));
  let max = 0;
  for (const u of used) { const m = /^ITM-(\d+)$/.exec(u.code); if (m) max = Math.max(max, Number(m[1])); }
  return Array.from({ length: n }, (_, i) => `ITM-${String(max + 1 + i).padStart(5, "0")}`);
}

export async function applyMasterPlan(db: DB, userId: number, plan: MasterPlan, fileName: string): Promise<ImportResult> {
  const news = plan.rows.filter((r) => r.action === "new");
  const ups = plan.rows.filter((r) => r.action === "update");
  const audits: { action: string; entityType: string; entityId: number; details: unknown }[] = [];
  const details = (row: number) => ({ bulkImport: plan.kind, file: fileName, row });
  let templatesCreated = 0;
  const today = todayIST();

  await db.transaction(async (tx) => {
    if (plan.kind === "customers") {
      const defaults = await getCustomerDefaults(tx as unknown as DB);
      for (const part of chunks(news)) {
        const ids = await tx.insert(customers).values(part.map((r) => ({
          creditLimit: defaults.creditLimit, ...pick(r.set, CUSTOMER_FIELDS), name: String(r.set.name),
        }) as typeof customers.$inferInsert)).returning({ id: customers.id });
        ids.forEach((x, i) => audits.push({ action: "create", entityType: "customer", entityId: x.id, details: details(part[i].row) }));
      }
      for (const r of ups) {
        await tx.update(customers).set(pick(r.set, CUSTOMER_FIELDS)).where(sql`${customers.id} = ${r.id!}`);
        audits.push({ action: "update", entityType: "customer", entityId: r.id!, details: { ...details(r.row), fields: r.changes } });
      }
    } else if (plan.kind === "vendors") {
      for (const part of chunks(news)) {
        const ids = await tx.insert(vendors).values(part.map((r) => ({ ...pick(r.set, VENDOR_FIELDS), name: String(r.set.name) }) as typeof vendors.$inferInsert))
          .returning({ id: vendors.id });
        ids.forEach((x, i) => audits.push({ action: "create", entityType: "vendor", entityId: x.id, details: details(part[i].row) }));
      }
      for (const r of ups) {
        await tx.update(vendors).set(pick(r.set, VENDOR_FIELDS)).where(sql`${vendors.id} = ${r.id!}`);
        audits.push({ action: "update", entityType: "vendor", entityId: r.id!, details: { ...details(r.row), fields: r.changes } });
      }
    } else if (plan.kind === "items") {
      const codes = await nextItemCodes(tx as unknown as DB, news.filter((r) => !r.set.code).length);
      let c = 0;
      const prices: (typeof priceHistory.$inferInsert)[] = [];
      for (const part of chunks(news)) {
        const ids = await tx.insert(items).values(part.map((r) => ({
          system: "general", groupName: "General", uom: "Nos",
          ...pick(r.set, ITEM_FIELDS),
          code: r.set.code ? String(r.set.code) : codes[c++],
          name: String(r.set.name),
        }) as typeof items.$inferInsert)).returning({ id: items.id });
        ids.forEach((x, i) => {
          audits.push({ action: "create", entityType: "item", entityId: x.id, details: details(part[i].row) });
          if (part[i].set.listPrice !== undefined) prices.push({ itemId: x.id, kind: "list", rate: Number(part[i].set.listPrice), date: today, refType: "manual" });
        });
      }
      for (const r of ups) {
        await tx.update(items).set(pick(r.set, ITEM_FIELDS)).where(sql`${items.id} = ${r.id!}`);
        audits.push({ action: "update", entityType: "item", entityId: r.id!, details: { ...details(r.row), fields: r.changes } });
        if (r.changes.includes("listPrice")) prices.push({ itemId: r.id!, kind: "list", rate: Number(r.set.listPrice), date: today, refType: "manual" });
      }
      for (const part of chunks(prices)) await tx.insert(priceHistory).values(part);
    } else {
      // BOQ templates: create the new templates first, then add or update their lines
      const tplIds = new Map<string, number>();
      for (const name of plan.newTemplates) {
        const first = news.find((r) => r.templateId === undefined && r.templateName === name)!;
        const [t] = await tx.insert(boqTemplates).values({ name, system: String(first.set.system), description: "Imported" }).returning({ id: boqTemplates.id });
        tplIds.set(name, t.id);
        templatesCreated++;
        audits.push({ action: "create", entityType: "boq_template", entityId: t.id, details: details(first.row) });
      }
      const touched = [...new Set(news.map((r) => r.templateId).filter((x): x is number => x != null))];
      const maxSort = new Map<number, number>();
      if (touched.length) {
        const mx = await tx.select({ templateId: boqTemplateLines.templateId, m: sql<number>`max(${boqTemplateLines.sortOrder})` })
          .from(boqTemplateLines).where(inArray(boqTemplateLines.templateId, touched)).groupBy(boqTemplateLines.templateId);
        for (const x of mx) maxSort.set(x.templateId, Number(x.m ?? 0));
      }
      const newLines = news.map((r) => {
        const templateId = r.templateId ?? tplIds.get(r.templateName!)!;
        const sortOrder = (maxSort.get(templateId) ?? 0) + 1;
        maxSort.set(templateId, sortOrder);
        return { templateId, sortOrder, description: String(r.set.description), itemId: r.itemId ?? null, uom: "Nos", defaultQty: 0, ...pick(r.set, LINE_FIELDS) } as typeof boqTemplateLines.$inferInsert;
      });
      for (const part of chunks(newLines)) await tx.insert(boqTemplateLines).values(part);
      for (const r of ups) {
        await tx.update(boqTemplateLines).set({ ...pick(r.set, LINE_FIELDS), ...(r.itemId !== undefined ? { itemId: r.itemId } : {}) })
          .where(sql`${boqTemplateLines.id} = ${r.id!}`);
      }
      for (const id of new Set([...touched, ...ups.map((r) => r.templateId!)])) {
        audits.push({ action: "update", entityType: "boq_template", entityId: id, details: { bulkImport: "boq", file: fileName } });
      }
    }
    for (const part of chunks(audits)) {
      await tx.insert(auditLog).values(part.map((a) => ({ userId, action: a.action, entityType: a.entityType, entityId: a.entityId, details: a.details as never })));
    }
  });
  return { created: news.length, updated: ups.length, unchanged: plan.counts.same, skipped: plan.counts.skipped, templatesCreated };
}
