/**
 * Reads a vendor price list (.xlsx or .csv) into rows (lib/purchasing parsePriceListGrid). The first visible sheet with
 * a heading row (Item code or Description, and Rate) is used. Server only. Maintainer: Sirah Digital.
 */
import "server-only";
import ExcelJS from "exceljs";
import { BOQ_MAX_SHEETS, BOQ_MAX_UNZIPPED_BYTES, parseCsv, workbookBytesProblem, worksheetToGrid, type Grid, type WorksheetLike } from "@/lib/boq-import";
import { parsePriceListGrid, type PriceListParse } from "@/lib/purchasing";
import { zipInflatesWithin } from "../../boq-import/_lib/workbook";

export const PRICE_LIST_MAX_BYTES = 5 * 1024 * 1024;

/** A problem with the file itself; the message is safe to show. */
export class PriceListFileError extends Error {}

export async function readPriceListFile(name: string, bytes: Uint8Array): Promise<PriceListParse & { sheet: string }> {
  if (!/\.(csv|xlsx)$/i.test(name)) throw new PriceListFileError("Upload an Excel (.xlsx) or CSV file. For an old .xls file, open it in Excel and save it as .xlsx.");
  if (bytes.length === 0) throw new PriceListFileError("The file is empty.");
  if (bytes.length > PRICE_LIST_MAX_BYTES) throw new PriceListFileError("The file is larger than 5 MB.");
  const sheets: { name: string; grid: Grid }[] = [];
  if (/\.csv$/i.test(name)) {
    sheets.push({ name: name.replace(/\.csv$/i, "").slice(0, 60) || "CSV", grid: parseCsv(new TextDecoder("utf-8", { fatal: false }).decode(bytes)) });
  } else {
    const problem = workbookBytesProblem(bytes);
    if (problem) throw new PriceListFileError(problem);
    if (!zipInflatesWithin(bytes, BOQ_MAX_UNZIPPED_BYTES)) throw new PriceListFileError("This workbook is too large once opened. Save only the price list sheet and try again.");
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) as unknown as ArrayBuffer);
    } catch {
      throw new PriceListFileError("We could not open this workbook. Save it again as .xlsx, or as CSV, and upload it.");
    }
    wb.eachSheet((ws) => {
      const w = ws as unknown as WorksheetLike;
      if (sheets.length >= BOQ_MAX_SHEETS || w.state === "hidden" || w.state === "veryHidden") return;
      sheets.push({ name: ws.name.slice(0, 60), grid: worksheetToGrid(w) });
    });
  }
  if (!sheets.length) throw new PriceListFileError("This workbook has no visible sheet.");
  let first: (PriceListParse & { sheet: string }) | null = null;
  for (const s of sheets) {
    const p = { ...parsePriceListGrid(s.grid), sheet: s.name };
    if (p.headerRow != null) return p;
    first ??= p;
  }
  return first!;
}
