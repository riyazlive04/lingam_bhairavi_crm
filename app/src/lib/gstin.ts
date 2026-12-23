/**
 * GSTIN checks that run as the user types (customer and vendor forms, the "+ New customer" and "+ New supplier"
 * panels). Pure module, safe in the browser. Maintainer: Sirah Digital.
 *
 * A GSTIN is 15 characters: 2-digit state code, the 10-character PAN, the entity number (1 to 9 or A to Z), a "Z",
 * and a check character. The check character is worked out from the first 14 with the GSTN's mod-36 rule
 * (gstinCheckChar), so a single mistyped character is always caught.
 *
 * lib/tally/xml isValidGstin only checks the format (Tally sync and imports keep using it); the forms use
 * checkGstin, which also checks the check character.
 */
import { GST_STATE_CODES } from "./tally/xml";

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const FORMAT = /^(\d{2})([A-Z]{5}\d{4}[A-Z])([1-9A-Z])Z([0-9A-Z])$/;

/** Upper case, no spaces or separators. */
export const normalizeGstin = (raw: string | null | undefined) => String(raw ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");

/**
 * The check character for the first 14 characters of a GSTIN: each character's value (0 to 35) is multiplied by 1
 * and 2 alternately, the product is split into quotient and remainder of 36 and both are added; the check character
 * is (36 - sum mod 36) mod 36. Returns null when the 14 characters are not all 0-9 or A-Z.
 */
export function gstinCheckChar(first14: string): string | null {
  const g = String(first14 ?? "").toUpperCase();
  if (g.length < 14) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARS.indexOf(g[i]);
    if (v < 0) return null;
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export type GstinCheck =
  | { ok: true; gstin: string; stateCode: string; state: string; pan: string }
  | { ok: false; gstin: string; problem: string; stateCode?: string; state?: string; pan?: string };

/**
 * Format, state code and check character. On success gives the state (as Tally spells it) and the PAN.
 * An empty value is not ok but has the problem "" (nothing typed yet), so forms can stay quiet.
 * @example checkGstin("33boaps0323d1zm") // { ok: true, gstin: "33BOAPS0323D1ZM", state: "Tamil Nadu", stateCode: "33", pan: "BOAPS0323D" }
 */
export function checkGstin(raw: string | null | undefined): GstinCheck {
  const gstin = normalizeGstin(raw);
  if (!gstin) return { ok: false, gstin, problem: "" };
  const stateCode = /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : undefined;
  const state = stateCode ? GST_STATE_CODES[stateCode] : undefined;
  if (gstin.length !== 15) {
    return { ok: false, gstin, stateCode, state, problem: `A GSTIN has 15 characters. This one has ${gstin.length}.` };
  }
  const m = FORMAT.exec(gstin);
  if (!m) return { ok: false, gstin, stateCode, state, problem: "This does not look like a GSTIN. It should be like 33ABCDE1234F1Z7: state code, PAN, a digit or letter, Z, and a check character." };
  const pan = m[2];
  if (!state) return { ok: false, gstin, stateCode, pan, problem: `${m[1]} is not a GST state code. Check the first two digits.` };
  const want = gstinCheckChar(gstin.slice(0, 14));
  if (want !== gstin[14]) {
    return { ok: false, gstin, stateCode, state, pan, problem: `The last character should be ${want}, so one of the characters is mistyped. Check the GSTIN with the party.` };
  }
  return { ok: true, gstin, stateCode: m[1], state, pan };
}

/** True when the GSTIN passes format, state code and check character. */
export const isGstinChecksumValid = (raw: string | null | undefined) => checkGstin(raw).ok;
