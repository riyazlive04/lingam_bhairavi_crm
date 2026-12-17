import { getDb } from "@/db";
import { getActiveCompany } from "@/lib/active-company";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { creditSalespeople, customerAdvances, customerOutstanding, getCompany, openSalesInvoices, receiptNumber } from "@/lib/billing";
import { canFilterBySalesperson } from "@/lib/salesperson";
import { todayIST } from "@/lib/format";
import { openCreditNotes } from "@/lib/returns";
import { parseOutstandingFilter } from "@/lib/outstanding-filter";
import { outstandingWorkbook } from "../xlsx";

export const dynamic = "force-dynamic";

/** GET /billing/export/receivables → .xlsx (customer ageing with credit notes, advances and net due, open invoices, open credits). */
export async function GET(req: Request) {
  const user = await requireUser("billing", "receivables");
  const db = await getDb();
  const today = todayIST();
  const co = await getActiveCompany(user); // v7: active company
  const f = { ...parseOutstandingFilter(Object.fromEntries(new URL(req.url).searchParams)), company: co };
  if (!canFilterBySalesperson(user.role)) f.salesperson = user.id; // v9: Sales sees only their own
  const inRange = (d: string) => (!f.from || d >= f.from) && (!f.to || d <= f.to);
  const [parties, allDocs, company, allCns, allAdvs] = await Promise.all([
    customerOutstanding(db, today, f), openSalesInvoices(db, { today, from: f.from, to: f.to, company: co, salesperson: f.salesperson }), getCompany(db, co), openCreditNotes(db, { company: co }), customerAdvances(db, { openOnly: true, company: co }),
  ]);
  const names = new Map(parties.map((p) => [p.partyId, p.name]));
  // same filters as the screen: only listed customers, credits dated in the range
  const docs = allDocs.filter((d) => names.has(d.partyId));
  const spOf = await creditSalespeople(db, f.salesperson, allCns.map((c) => c.id), allAdvs.map((a) => a.orderId)); // v9
  const cns = allCns.filter((c) => names.has(c.customerId) && inRange(c.date) && spOf.creditNote(c.id));
  const advs = allAdvs.filter((a) => names.has(a.customerId) && inRange(a.date) && spOf.advance(a.orderId));
  const credits = [
    ...cns.map((c) => ({ party: names.get(c.customerId) ?? "-", kind: "Credit note", number: c.number, date: c.date, total: c.total, used: c.adjustedAmount, balance: c.balance })),
    ...advs.map((a) => ({ party: a.customerName, kind: "Advance", number: a.reference || receiptNumber(a), date: a.date, total: a.amount, used: a.allocatedAmount, balance: a.balance })),
  ].sort((a, b) => a.party.localeCompare(b.party) || (a.date < b.date ? -1 : 1));
  await audit(db, user.id, "export", "receivables", null, { rows: docs.length, credits: credits.length });
  return outstandingWorkbook("Receivables", parties, docs, company.name, credits);
}
