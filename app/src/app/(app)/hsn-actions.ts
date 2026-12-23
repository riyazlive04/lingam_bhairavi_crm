"use server";
/** HSN/SAC suggestions for free-text lines, asked by the line editors while the user types (lib/hsn-server). */
import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { suggestHsn, suggestHsnMany } from "@/lib/hsn-server";
import type { HsnSuggestion } from "@/lib/hsn";

/** Signed in and allowed to use at least one line editor (invoices, quotations, purchase orders, orders). */
async function mayAsk(): Promise<boolean> {
  const user = await getSession();
  if (!user || user.mustChangePassword) return false;
  return (["billing", "quotations", "purchaseOrders", "orders"] as const).some((m) => canWrite(user, m));
}

/** The suggestion for one line, or null (nothing found, not signed in, or no line editor this person may use). Never throws. */
export async function suggestHsnForLine(description: string): Promise<HsnSuggestion | null> {
  try {
    if (!(await mayAsk())) return null;
    return await suggestHsn(await getDb(), String(description ?? "").slice(0, 2000));
  } catch (e) {
    console.error("[hsn] suggestion failed", e);
    return null;
  }
}

/** Suggestions for up to 100 lines in one call, same order (null where nothing was found). Never throws. */
export async function suggestHsnForLines(descriptions: string[]): Promise<(HsnSuggestion | null)[]> {
  const list = Array.isArray(descriptions) ? descriptions.slice(0, 100).map((d) => String(d ?? "").slice(0, 2000)) : [];
  try {
    if (!list.length || !(await mayAsk())) return list.map(() => null);
    return await suggestHsnMany(await getDb(), list);
  } catch (e) {
    console.error("[hsn] suggestions failed", e);
    return list.map(() => null);
  }
}
