"use server";
/** Popup check for the new-invoice form: Tally-pulled invoices that look like the one being entered (lib/tally-duplicates.ts). */
import { getDb } from "@/db";
import { requireWrite } from "@/lib/auth";
import { findTallySalesDuplicates, salesInvoiceTotal, type TallyCheckResult } from "@/lib/tally-duplicates";

export async function checkSalesTallyDuplicates(fd: FormData): Promise<TallyCheckResult> {
  try {
    await requireWrite("billing", "invoices");
    const customerId = Number(fd.get("customerId"));
    const invoiceDate = String(fd.get("invoiceDate") ?? "");
    const raw: unknown = JSON.parse(String(fd.get("lines") ?? "[]"));
    if (!Array.isArray(raw)) return { matches: [] };
    const lines = raw.map((l: { qty?: unknown; rate?: unknown; gstRate?: unknown }) => ({ qty: Number(l?.qty) || 0, rate: Number(l?.rate) || 0, gstRate: Number(l?.gstRate) || 0 }));
    const total = salesInvoiceTotal(lines, fd.get("docType") === "bill_of_supply");
    return { matches: await findTallySalesDuplicates(await getDb(), { customerId, invoiceDate, total }) };
  } catch {
    // the server checks again when saving, so a failed check never lets a duplicate through
    return { matches: [] };
  }
}
