import { getDb } from "@/db";
import { getActiveCompany } from "@/lib/active-company";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getCompany, openPurchaseInvoices, vendorOutstanding } from "@/lib/billing";
import { todayIST } from "@/lib/format";
import { openDebitNotes } from "@/lib/returns";
import { parseOutstandingFilter } from "@/lib/outstanding-filter";
import { outstandingWorkbook } from "../xlsx";

export const dynamic = "force-dynamic";

/** GET /billing/export/payables → .xlsx (vendor ageing with debit notes and net due, unpaid posted bills, open debit notes). */
export async function GET(req: Request) {
  const user = await requireUser("billing", "payables");
  const db = await getDb();
  const today = todayIST();
  const co = await getActiveCompany(user); // v7: active company
  const f = { ...parseOutstandingFilter(Object.fromEntries(new URL(req.url).searchParams)), company: co };
  const inRange = (d: string) => (!f.from || d >= f.from) && (!f.to || d <= f.to);
  const [parties, allDocs, company, allDns] = await Promise.all([
    vendorOutstanding(db, today, f), openPurchaseInvoices(db, { today, from: f.from, to: f.to, company: co }), getCompany(db, co), openDebitNotes(db, { company: co }),
  ]);
  const names = new Map(parties.map((p) => [p.partyId, p.name]));
  // same filters as the screen: only listed vendors, debit notes dated in the range
  const docs = allDocs.filter((d) => names.has(d.partyId));
  const dns = allDns.filter((d) => names.has(d.vendorId) && inRange(d.date));
  const credits = dns.map((d) => ({ party: names.get(d.vendorId) ?? "-", kind: "Debit note", number: d.number, date: d.date, total: d.total, used: d.adjustedAmount, balance: d.balance }));
  await audit(db, user.id, "export", "payables", null, { rows: docs.length, debitNotes: dns.length });
  return outstandingWorkbook("Payables", parties, docs, company.name, credits);
}
