"use server";
/**
 * Quotation editor: bring the lines of another BOQ template (sample template or Master BOQ category) into the grid
 * while editing. Read-only: nothing is saved until the quotation itself is saved.
 */
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { boqTemplates } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { canSeeBuyingCost } from "@/lib/rbac";
import { getPricingSettings } from "@/lib/pricing";
import { templateGridLines } from "./_lib/grid";
import type { GridLine } from "./_components/quote-editor";

export async function loadTemplateLines(templateId: number, markupPct: number): Promise<{ name: string; lines: GridLine[] } | { error: string }> {
  try {
    const user = await requireWrite("quotations", "quotations");
    if (!Number.isInteger(templateId) || templateId <= 0) return { error: "Choose a template" };
    const db = await getDb();
    const [t] = await db.select({ id: boqTemplates.id, name: boqTemplates.name }).from(boqTemplates)
      .where(and(eq(boqTemplates.id, templateId), eq(boqTemplates.active, true)));
    if (!t) return { error: "That template is no longer available" };
    const showCost = canSeeBuyingCost(user.role);
    // markup is a buying-cost figure: only cost-visible roles choose it, everyone else prices at the default
    const markup = showCost && Number.isFinite(markupPct) && markupPct >= 0 && markupPct <= 500 ? markupPct : (await getPricingSettings(db)).defaultMarkupPct;
    return { name: t.name, lines: await templateGridLines(db, t.id, markup, showCost) };
  } catch {
    return { error: "Could not load the template lines. Please try again." };
  }
}
