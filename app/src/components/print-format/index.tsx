/**
 * Building blocks for the client-format prints (Tally-style tax invoice, purchase order, delivery challan,
 * quotation letterhead). Styles are the .pf-* rules in globals.css: one A4 sheet, 190 mm of content, black on
 * white, fixed table layouts so borders line up. Server components (the UPI QR is drawn on the server).
 * Not exported from components/patterns so the QR library never reaches a client bundle. Maintainer: Sirah Digital.
 */
import "server-only";
import type { ReactNode } from "react";
import QRCode from "qrcode";
import { Globe, Mail, MapPin, Phone } from "lucide-react";
import { DocToolbar, type DocumentSheetProps } from "@/components/patterns";
import type { DocSignatory } from "@/lib/document-settings";
import { phones, stateLabel, upiPayUrl, type PrintCompany } from "@/lib/print-company";
import { emails } from "@/lib/print-company";
import { PrintFooterLogo } from "./print-footer";

/** Screen toolbar plus one A4 sheet in the given format; only the sheet prints. */
export function PrintFormat({ variant, title, watermark, toolbar, screenControls, copies, children }: {
  variant: "inv" | "po" | "q" | "cb" | "tr";
  /** one sheet per label, each on its own page, the label at the top right ("Original", "Duplicate", "Triplicate") */
  copies?: string[];
  /** printed centred above the sheet content ("Tax Invoice", "Purchase Order") */
  title?: ReactNode;
  watermark?: string;
  toolbar?: DocumentSheetProps["toolbar"];
  screenControls?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <DocToolbar toolbar={toolbar} screenControls={screenControls} />
      <div className="pf-scroll">
        {(copies?.length ? copies : [null]).map((copy, i) => (
          <article key={copy ?? "one"} className={`pf-sheet pf-${variant}${i > 0 ? " pf-copy-next" : ""}`} data-print-format={variant}>
            {copy && <p className="pf-copy">{copy}</p>}
            {watermark && <div className="pf-watermark" aria-hidden><span>{watermark}</span></div>}
            {title && <h1 className="pf-title">{title}</h1>}
            {watermark && <p className="pf-title" style={{ fontSize: "9pt", letterSpacing: "0.2em" }}>{watermark.toUpperCase()}</p>}
            {children}
            {variant === "q" && <PrintFooterLogo />}
          </article>
        ))}
      </div>
    </>
  );
}

/** Signature and stamp images, only when the owner switched printing them on (docSignatory decides). */
export function SignatureImages({ signatory, height = "18mm" }: { signatory?: DocSignatory; height?: string }) {
  const sig = signatory?.signature ?? null, stamp = signatory?.stamp ?? null;
  if (!sig && !stamp) return <div style={{ height }} />;
  return (
    <div className="pf-sign-img" style={{ height }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- validated data URLs from settings */}
      {stamp && <img src={stamp} alt="Company stamp" />}
      {/* eslint-disable-next-line @next/next/no-img-element -- validated data URLs from settings */}
      {sig && <img src={sig} alt="Signature" />}
    </div>
  );
}

/** SVG markup of a QR code (server side, no client JS). */
export async function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}

/** "Scan to pay" UPI QR for the amount; renders nothing unless a valid UPI ID is set in the company profile. */
export async function UpiQr({ upiId, payee, amount, size = "24mm" }: { upiId: string; payee: string; amount?: number; size?: string }) {
  const url = upiPayUrl(upiId, payee, amount);
  if (!url) return null;
  const svg = await qrSvg(url);
  // qrcode emits a self-contained <svg> built only from our own UPI link
  return <div className="pf-qr" style={{ width: size, height: size }} data-upi={url} aria-label="UPI payment QR code" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/**
 * The QR printed on bills: the UPI "Scan to pay" QR when the company profile has a valid UPI ID, otherwise a QR that
 * opens the document's public verification page when there is one, otherwise nothing (no empty box).
 */
export async function PayQr({ upiId, payee, amount, verifyUrl, size = "24mm", label = "Scan to pay", verifyLabel = "Scan to verify" }: {
  upiId?: string | null; payee: string; amount?: number; verifyUrl?: string | null; size?: string; label?: string; verifyLabel?: string;
}) {
  const pay = upiId ? upiPayUrl(upiId, payee, amount) : null;
  const url = pay ?? (verifyUrl || null);
  if (!url) return null;
  const svg = await qrSvg(url);
  return (
    <div className="pf-payqr" data-qr={pay ? "upi" : "verify"} data-qr-url={url}>
      {/* qrcode emits a self-contained <svg> built only from our own UPI or verification link */}
      <div className="pf-qr" style={{ width: size, height: size }} aria-label={pay ? "UPI payment QR code" : "Verification QR code"} dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="pf-qr-label">{pay ? label : verifyLabel}</div>
    </div>
  );
}

/** dd-mm-yyyy, as the client's purchase order and challan print dates (cash bill: dd/mm/yyyy, training report: dd.mm.yyyy). */
export function dmy(d: string | null | undefined, sep: "-" | "/" | "." = "-"): string {
  if (!d) return "-";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? `${m[3]}${sep}${m[2]}${sep}${m[1]}` : d;
}

/** dd-Mon-yy, as Tally prints invoice dates ("10-Dec-26"). */
export function tallyDate(d: string | null | undefined): string {
  if (!d) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (!m) return d;
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1] ?? m[2];
  return `${Number(m[3])}-${mon}-${m[1].slice(2)}`;
}

/** Purchase order and challan header: logo at the left, company name, address and registration at the right. */
export function FormatHeader({ company, logo }: { company: PrintCompany; logo: string | null }) {
  const contact = [company.phone && `Phone no.: ${company.phone}`, company.email && `Email: ${emails(company)}`].filter(Boolean).join(" ");
  const reg = [company.gstin && `GSTIN: ${company.gstin}`, company.state && `State: ${stateLabel({ code: company.stateCode, name: company.state })}`].filter(Boolean).join(", ");
  return (
    <div className="head">
      {/* eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings or a bundled brand file */}
      {logo ? <img src={logo} alt="" /> : <span />}
      <div className="co">
        <div className="nm">{company.name}</div>
        {company.address && <div className="pre">{company.address}</div>}
        {contact && <div>{contact}</div>}
        {reg && <div>{reg}</div>}
      </div>
    </div>
  );
}

/** Grey bar ("Order To" / "Order Details") over the party block (left) and the document facts (right). */
export function FormatParty({ left, right, party, facts }: {
  left: string; right: string;
  party: { name: ReactNode; address?: string | null; gstin?: string | null; state?: string | null };
  facts: [string, ReactNode][];
}) {
  return (
    <table className="pf-keep">
      <colgroup><col style={{ width: "50%" }} /><col style={{ width: "50%" }} /></colgroup>
      <tbody>
        <tr><td className="bar">{left}</td><td className="bar r">{right}</td></tr>
        <tr>
          <td className="party" style={{ padding: "2mm 3mm 2.5mm" }}>
            <div className="nm">{party.name}</div>
            {party.address && <div className="pre">{party.address}</div>}
            {party.gstin && <div>GSTIN : {party.gstin}</div>}
            {party.state && <div>State: {party.state}</div>}
          </td>
          <td className="vl facts" style={{ padding: "2mm 3mm 2.5mm" }}>
            {facts.map(([k, v]) => <div key={k}>{k} : {v}</div>)}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/**
 * The quotation letterhead (red band, large logo, company name, address and contacts, GSTIN) for other LBE documents
 * such as the training report. Needs the "pf-lh" class on an ancestor (PrintFormat variant "q" or "tr").
 */
export function FormatLetterhead({ company, logo, partners, band }: { company: PrintCompany; logo: string; partners?: string | null; band?: string }) {
  return (
    <>
      <div className="lh-top">
        <div className="lh-band" title={band || undefined}>{band && <span style={{ display: "block", color: "#fff", fontSize: "6.5pt", fontWeight: 700, lineHeight: "2.6mm", paddingLeft: "2mm", whiteSpace: "nowrap", overflow: "hidden" }}>{band}</span>}</div>
        {/* eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings */}
        {partners && <img className="lh-partners" src={partners} alt="Partner brands" />}
      </div>
      <header className="lh">
        {/* eslint-disable-next-line @next/next/no-img-element -- validated data URL from settings or a bundled brand file */}
        <img className="lh-logo" src={logo} alt="" />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="lh-name">{company.name}</div>
          <div className="lh-grid">
            <div className="it">{company.address && <><MapPin aria-hidden /><span className="pre">{company.address}</span></>}</div>
            <div className="it">{phones(company) && <><Phone aria-hidden /><span>{phones(company)}</span></>}</div>
            <div className="it">{company.email && <><Mail aria-hidden /><span>{emails(company)}</span></>}</div>
            <div className="it">{company.website && <><Globe aria-hidden /><span>{company.website.replace(/^https?:\/\//, "")}</span></>}</div>
          </div>
          {company.gstin && <div style={{ fontSize: "8.5pt", marginTop: "1mm", color: "#333" }}>GSTIN: <b>{company.gstin}</b></div>}
        </div>
      </header>
    </>
  );
}
