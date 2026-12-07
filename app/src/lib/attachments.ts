/** File attachments (survey drawings, expense bills): limits and type check shared by the browser and the server. Maintainer: Sirah Digital. */

/** Vercel caps a request body at 4.5 MB, so one file must stay under 4 MB. */
export const FILE_MAX_BYTES = 4 * 1024 * 1024;
/** Photos are resized in the browser to this longest side before upload. */
export const PHOTO_MAX_SIDE = 2000;
export const FILE_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

/** A stored file without its bytes, for lists. */
export type AttachmentRow = { id: number; name: string; mime: string; size: number; createdAt: Date; by: string | null };

export type AttachmentMime = "application/pdf" | "image/jpeg" | "image/png" | "image/webp";

/** A message safe to show the user. */
export class AttachmentError extends Error {}

const starts = (b: Uint8Array, sig: number[], at = 0) => b.length >= at + sig.length && sig.every((x, i) => b[at + i] === x);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** The file type from its first bytes, never from the name. Null = not a PDF / JPEG / PNG / WebP. */
export function sniffFile(b: Uint8Array): AttachmentMime | null {
  if (starts(b, ascii("%PDF-"))) return "application/pdf";
  if (starts(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(b, ascii("RIFF")) && starts(b, ascii("WEBP"), 8)) return "image/webp";
  return null;
}

/** Size and type checks for an upload; returns the sniffed type or throws AttachmentError. */
export function checkUpload(bytes: Uint8Array): AttachmentMime {
  if (bytes.length === 0) throw new AttachmentError("The file is empty.");
  if (bytes.length > FILE_MAX_BYTES) throw new AttachmentError("Over 4 MB. Use a smaller PDF, or send the pages as photos.");
  const mime = sniffFile(bytes);
  if (!mime) throw new AttachmentError("Only PDF, JPEG, PNG or WebP files can be added.");
  return mime;
}

/** File name safe to store and to put in a Content-Disposition header. */
export const cleanFileName = (name: string) => (name.replace(/\s+/g, " ").trim().slice(0, 160) || "file").replace(/[\\/"\u0000-\u001f]/g, "_");

export const isImage = (mime: string) => mime.startsWith("image/");

export function fileSizeText(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Content-Disposition for a stored file: images open in the tab, PDFs download. */
function fileDisposition(name: string, mime: string): string {
  const fallback = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${isImage(mime) ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** The HTTP response for a stored file (route handlers only check access, then call this). */
export function fileResponse(f: { name: string; mime: string; data: Uint8Array }): Response {
  return new Response(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mime,
      "Content-Length": String(f.data.length),
      "Content-Disposition": fileDisposition(f.name, f.mime),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
