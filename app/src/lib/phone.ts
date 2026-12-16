/**
 * Phone number format check shared by every form that takes a phone (leads, customers, vendors, quick customer
 * on quotations and surveys). Pure module. Maintainer: Sirah Digital.
 *
 * Accepts Indian mobiles and landlines as people type them: "9442000102", "+91 94420 00102", "04344-222333".
 * Several numbers may be given, separated by "/", "," or ";" (the duplicate check in leads-rules uses the first).
 * Each number needs 10 to 15 digits; letters are refused so Call and WhatsApp links always work.
 */
export const PHONE_MESSAGE = "Enter a valid phone number, at least 10 digits (for example 94420 00102)";

export function isValidPhone(value: string | null | undefined): boolean {
  const parts = String(value ?? "").split(/[,/;]/).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return false;
  return parts.every((p) => {
    if (!/^[0-9+\-\s().]+$/.test(p)) return false;
    const digits = p.replace(/\D/g, "").length;
    return digits >= 10 && digits <= 15;
  });
}
