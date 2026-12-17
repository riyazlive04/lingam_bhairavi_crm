import type { Metadata } from "next";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { getDb } from "@/db";
import { fmtDate, money, todayIST } from "@/lib/format";
import { getVerifyView, VERIFY_STATUS_LABEL, type VerifyStatus } from "@/lib/verify-token";
import { getDocBranding } from "@/lib/document-settings";

/**
 * Public quotation verification (v5). NO login: middleware lets /verify/* through. Shows only the facts in
 * VerifyView (brand, number, revision, issue date, masked customer, grand total, status, central contact).
 * Unknown or malformed tokens get the same generic "not found" so tokens cannot be probed.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Verify quotation",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

const TONE: Record<VerifyStatus, string> = {
  valid: "bg-success-soft text-success",
  accepted: "bg-success-soft text-success",
  superseded: "bg-warning-soft text-warning",
  expired: "bg-warning-soft text-warning",
  cancelled: "bg-danger-soft text-danger",
  not_issued: "bg-danger-soft text-danger",
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-muted px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-sm">{children}</div>
    </main>
  );
}

export default async function VerifyQuotationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const v = await getVerifyView(db, token, todayIST());

  if (!v) {
    return (
      <Shell>
        <div className="flex items-center gap-2 text-ink"><ShieldAlert className="icon-md text-danger" aria-hidden /><h1 className="text-lg font-semibold">Quotation not found</h1></div>
        <p className="mt-2 text-sm text-ink-soft">This verification link is not valid. Please check the link or QR code on your quotation, or contact our office directly.</p>
      </Shell>
    );
  }

  const good = v.status === "valid" || v.status === "accepted";
  const rows: [string, string][] = [
    ["Quotation no.", v.number],
    ["Revision", v.revision ? `R${v.revision}` : "Original"],
    ["Issued on", fmtDate(v.issueDate)],
    ["Valid until", fmtDate(v.validUntil)],
    ["Customer", v.customer],
    ["Grand total (incl. GST)", money(v.grandTotal)],
  ];
  const { logo } = await getDocBranding(db, v.companyKey);
  const contact = [v.contact.centralContact, v.contact.phone && `Phone ${v.contact.phone}`, v.contact.email, v.contact.website].filter(Boolean);

  return (
    <Shell>
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element -- a small validated data URL from settings
        <img src={logo} alt="" className="mb-2 h-12 w-auto max-w-[12rem] object-contain object-left" />
      )}
      <p className="text-caption font-semibold uppercase tracking-wider text-ink-faint">{v.brand}</p>
      <div className="mt-1 flex items-center gap-2 text-ink">
        {good ? <ShieldCheck className="icon-md text-success" aria-hidden /> : <ShieldAlert className="icon-md text-warning" aria-hidden />}
        <h1 className="text-lg font-semibold">Quotation verification</h1>
      </div>
      <p className={`mt-3 rounded-md px-3 py-2 text-sm font-medium ${TONE[v.status]}`}>
        {VERIFY_STATUS_LABEL[v.status]}
        {v.supersededBy && <> · latest revision {v.supersededBy}</>}
      </p>
      <dl className="mt-4 divide-y divide-line text-sm">
        {rows.map(([k, val]) => (
          <div key={k} className="flex justify-between gap-4 py-2">
            <dt className="text-ink-soft">{k}</dt>
            <dd className="text-right font-medium text-ink">{val}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-caption text-ink-soft">
        This quotation was issued by {v.companyName}. Confirm any revision, discount or payment only through the official contact below.
        Payments are accepted only into the company&apos;s verified bank account.
      </p>
      {contact.length > 0 && <p className="mt-2 text-sm text-ink">{contact.join(" · ")}</p>}
    </Shell>
  );
}
