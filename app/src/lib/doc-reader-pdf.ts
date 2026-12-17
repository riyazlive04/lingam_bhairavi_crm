/** PDF text layer reader for ./doc-reader.ts (unpdf, a server build of pdf.js; no worker, no canvas). Maintainer: Sirah Digital. */
import "server-only";
import { DocReadError, type PdfTextItem } from "./doc-reader-core";

export const MAX_PDF_PAGES = 300;

export type PdfText = { items: PdfTextItem[]; pages: number };

/** Positioned text of every page (viewport coordinates, so rotated pages read the right way up). */
export async function pdfTextItems(bytes: Uint8Array): Promise<PdfText> {
  const { getDocumentProxy } = await import("unpdf");
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    // pdf.js may take over the buffer it is given, so it gets its own copy
    pdf = await getDocumentProxy(new Uint8Array(bytes), { useSystemFonts: false, verbosity: 0 });
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    if (name === "PasswordException") throw new DocReadError("password", "This PDF is password protected. Save a copy without the password and upload that.");
    throw new DocReadError("damaged", "This PDF could not be opened. It may be damaged. Open it, print or save it again as PDF and upload that.");
  }
  try {
    const items: PdfTextItem[] = [];
    const pages = Math.min(pdf.numPages, MAX_PDF_PAGES);
    for (let p = 1; p <= pages; p++) {
      const page = await pdf.getPage(p);
      const [a, b, c, d, e, f] = page.getViewport({ scale: 1 }).transform as number[];
      const tc = await page.getTextContent();
      for (const it of tc.items) {
        if (!("str" in it) || !it.str) continue;
        const [, , , th, tx, ty] = it.transform as number[];
        // viewport y grows downwards; PdfTextItem y grows upwards
        items.push({ page: p, str: it.str, x: a * tx + c * ty + e, y: -(b * tx + d * ty + f), width: it.width, height: it.height || Math.abs(th) });
      }
      page.cleanup();
    }
    return { items, pages: pdf.numPages };
  } finally {
    // frees pdf.js memory for this file (the document itself has no destroy in this pdf.js version)
    await Promise.resolve().then(() => pdf.loadingTask.destroy()).catch(() => undefined);
  }
}
