/** Counts for the Tally page: differences waiting for review and Tally documents not linked to a CRM order. Maintainer: Sirah Digital. */
import "server-only";
import { and, count, eq, isNull, ne } from "drizzle-orm";
import type { DB } from "@/db";
import { salesInvoices, tallyDiffs } from "@/db/schema";

/** Open differences between Tally masters and their CRM copies (see /integrations/tally/differences). */
export async function openDiffCount(db: Pick<DB, "select">): Promise<number> {
  const [r] = await db.select({ n: count() }).from(tallyDiffs).where(eq(tallyDiffs.status, "open"));
  return Number(r?.n ?? 0);
}

/** Sales invoices brought in from Tally that are not linked to a CRM order yet (see /integrations/tally/unlinked). */
export async function unlinkedInvoiceCount(db: Pick<DB, "select">): Promise<number> {
  const [r] = await db.select({ n: count() }).from(salesInvoices)
    .where(and(eq(salesInvoices.source, "tally"), isNull(salesInvoices.orderId), isNull(salesInvoices.amcContractId), ne(salesInvoices.status, "cancelled")));
  return Number(r?.n ?? 0);
}
