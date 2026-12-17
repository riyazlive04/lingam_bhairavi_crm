import type { Metadata } from "next";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { getDb } from "@/db";
import { fmtDate, money } from "@/lib/format";
import { getInvoiceVerifyView } from "@/lib/invoice-verify";
import { getDocBranding, printLogos } from "@/lib/document-settings";
import { getPrintCompany } from "@/lib/print-company";
import { emails } from "@/lib/print-company";

/**
 * Public invoice check (the QR on a printed bill when no UPI ID is set). NO login: middleware lets /verify/* through.
 * Shows only number, date, masked customer, total and status. Any bad token gets the same "not found".
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Verify invoice",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

const STATUS = {
  issued: { label: "Genuine invoice", tone: "bg-success-soft text-success" },
  paid: { label: "Genuine invoice, paid in full", tone: "bg-success-soft text-success" },
  cancelled: { label: "This invoice has been cancelled", tone: "bg-danger-soft text-danger" },
} as const;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-muted px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-sm">{children}</div>
    </main>
  );
}

export default async function VerifyInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const v = await getInvoiceVerifyView(db, token);
  if (!v) {
    return (
      <Shell>
        <div className="flex items-center gap-2 text-ink"><ShieldAlert className="icon-md text-danger" aria-hidden /><h1 className="text-lg font-semibold">Invoice not found</h1></div>
        <p className="mt-2 text-sm text-ink-soft">This verification link is not valid. Please check the QR code on your bill, or contact our office directly.</p>
      </Shell>
    );
  }
  const [branding, company] = await Promise.all([getDocBranding(db, v.companyKey), getPrintCompany(db, v.companyKey)]);
  const s = STATUS[v.status];
  const rows: [string, string][] = [
    [v.billOfSupply ? "Bill no." : "Invoice no.", v.number],
    ["Date", fmtDate(v.date)],
    ["Customer", v.customer],
    ["Total", money(v.total)],
  ];
  return (
    <Shell>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small validated data URL from settings or a bundled brand file */}
      <img src={printLogos(branding, v.companyKey).letterhead} alt="" className="mb-2 h-12 w-auto max-w-[12rem] object-contain object-left" />
      <p className="text-caption font-semibold uppercase tracking-wider text-ink-faint">{company.name}</p>
      <div className="mt-1 flex items-center gap-2 text-ink">
        {v.status === "cancelled" ? <ShieldAlert className="icon-md text-danger" aria-hidden /> : <ShieldCheck className="icon-md text-success" aria-hidden />}
        <h1 className="text-lg font-semibold">Invoice verification</h1>
      </div>
      <p className={`mt-3 rounded-md px-3 py-2 text-sm font-medium ${s.tone}`}>{s.label}</p>
      <dl className="mt-4 divide-y divide-line text-sm">
        {rows.map(([k, val]) => (
          <div key={k} className="flex justify-between gap-4 py-2">
            <dt className="text-ink-soft">{k}</dt>
            <dd className="text-right font-medium text-ink">{val}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-caption text-ink-soft">
        This bill was issued by {company.name}. Pay only into the company&apos;s bank account printed on the bill, and confirm any change of account with our office.
      </p>
      {(company.phone || company.email) && <p className="mt-2 text-sm text-ink">{[company.phone && `Phone ${company.phone}`, emails(company)].filter(Boolean).join(" · ")}</p>}
    </Shell>
  );
}
