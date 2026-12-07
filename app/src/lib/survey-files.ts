/** Survey drawings and photos: limits and type check shared by the browser and the server. Maintainer: Sirah Digital. */

/** Vercel caps a request body at 4.5 MB, so one file must stay under 4 MB. */
export const SURVEY_FILE_MAX_BYTES = 4 * 1024 * 1024;
export const SURVEY_FILES_PER_SURVEY = 15;
/** Photos are resized in the browser to this longest side before upload. */
export const SURVEY_PHOTO_MAX_SIDE = 2000;
export const SURVEY_FILE_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

export type SurveyFileMime = "application/pdf" | "image/jpeg" | "image/png" | "image/webp";

const starts = (b: Uint8Array, sig: number[], at = 0) => b.length >= at + sig.length && sig.every((x, i) => b[at + i] === x);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** The file type from its first bytes, never from the name. Null = not a PDF / JPEG / PNG / WebP. */
export function sniffSurveyFile(b: Uint8Array): SurveyFileMime | null {
  if (starts(b, ascii("%PDF-"))) return "application/pdf";
  if (starts(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(b, ascii("RIFF")) && starts(b, ascii("WEBP"), 8)) return "image/webp";
  return null;
}

export const isImage = (mime: string) => mime.startsWith("image/");

export function fileSizeText(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
