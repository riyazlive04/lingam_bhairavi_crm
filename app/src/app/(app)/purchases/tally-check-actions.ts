"use server";
/** Popup check for the purchase bill form: Tally-pulled bills of the vendor that look like this one (lib/tally-duplicates.ts). */
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { computePurchaseTotals, duplicateInvoiceNo } from "@/lib/purchasing";
import { findTallyPurchaseDuplicates, type TallyCheckResult } from "@/lib/tally-duplicates";

export async function checkPurchaseTallyDuplicates(fd: FormData): Promise<TallyCheckResult> {
  try {
    await requireWrite("purchases");
    const exceptId = Number(fd.get("invoiceId")) || undefined;
    const vendorId = Number(fd.get("vendorId"));
    const invoiceNo = String(fd.get("invoiceNo") ?? "").trim();
    const invoiceDate = String(fd.get("invoiceDate") ?? "");
    const db = await getDb();
    // the same number from the same vendor is refused outright when saving; let that message speak instead of the popup
    if (vendorId && invoiceNo && await duplicateInvoiceNo(db, vendorId, invoiceNo, exceptId)) return { matches: [] };
    const raw: unknown = JSON.parse(String(fd.get("lines") ?? "[]"));
    if (!Array.isArray(raw)) return { matches: [] };
    const lines = raw.map((l: { qty?: unknown; rate?: unknown; gstRate?: unknown }) => ({ qty: Number(l?.qty) || 0, rate: Number(l?.rate) || 0, gstRate: Number(l?.gstRate) || 0 }))
      .filter((l) => l.qty > 0);
    const { total } = computePurchaseTotals(lines);
    return { matches: await findTallyPurchaseDuplicates(db, { vendorId, invoiceNo, invoiceDate, total, exceptId }) };
  } catch {
    // the server checks again when saving, so a failed check never lets a duplicate through
    return { matches: [] };
  }
}
