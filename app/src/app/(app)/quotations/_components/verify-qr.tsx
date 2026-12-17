import "server-only";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { getDb } from "@/db";
import { ensureVerifyToken, publicBaseUrl, shouldShowVerifyQr, verifyUrl } from "@/lib/verify-token";

/** SVG markup of a QR code for `url` (server-side, no client JS). */
export async function verifyQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, { type: "svg", margin: 2, errorCorrectionLevel: "M" });
}

/**
 * "Scan to verify" block on the customer print (v5). Creates the quotation's verification token on first print
 * (ensureVerifyToken) and points the QR at APP_URL (or the request origin) + /verify/<token>. Drafts get nothing
 * unless `always` (the printed quotation always carries a QR; the check page then says it is not issued yet).
 */
export async function VerifyQr({ quotation, always }: { quotation: { id: number; status: string; issuedAt?: Date | null }; always?: boolean }) {
  if (!always && !shouldShowVerifyQr(quotation)) return null;
  const db = await getDb();
  const token = await ensureVerifyToken(db, quotation.id);
  if (!token) return null;
  const url = verifyUrl(publicBaseUrl(await headers()), token);
  const svg = await verifyQrSvg(url);
  return (
    <section className="doc-avoid-break flex items-center gap-3 text-[0.75rem] text-[var(--doc-soft)]" data-help="quote-verify-qr">
      {/* qrcode emits a self-contained <svg> (its own light quiet zone, so it scans on dark screens too), built only from our URL */}
      <div className="h-20 w-20 shrink-0 [&>svg]:h-full [&>svg]:w-full" aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="min-w-0">
        <p className="font-semibold text-[var(--doc-ink)]">Verify this quotation</p>
        <p>Scan the code or open the link to confirm this quotation is genuine and current.</p>
        <p className="break-all font-mono">{url}</p>
      </div>
    </section>
  );
}
