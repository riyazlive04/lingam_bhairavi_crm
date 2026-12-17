/**
 * Reads an uploaded extinguisher list (.xlsx or .csv) into tables of cells for parseExtinguisherSheets.
 * Every visible sheet is read, because customers often keep one sheet per site. Server only.
 * A photo or PDF source plugs in beside this: lib/doc-reader readTable(file) gives { rows: string[][] },
 * which goes to the same parser through rowsAsSheet. Maintainer: Sirah Digital.
 */
import "server-only";
import ExcelJS from "exceljs";
import { BOQ_MAX_SHEETS, BOQ_MAX_UNZIPPED_BYTES, parseCsv, workbookBytesProblem, worksheetToGrid, type WorksheetLike } from "@/lib/boq-import";
import type { SheetRows } from "@/lib/amc-extinguishers";
import { zipInflatesWithin } from "../../boq-import/_lib/workbook";

export const EXT_IMPORT_MAX_BYTES = 5 * 1024 * 1024;

/** A problem with the file itself; the message is safe to show. */
export class ExtinguisherFileError extends Error {}

export async function readExtinguisherFile(name: string, bytes: Uint8Array): Promise<SheetRows[]> {
  if (!/\.(csv|xlsx)$/i.test(name)) throw new ExtinguisherFileError("Upload an Excel (.xlsx) or CSV file. For an old .xls file, open it in Excel and save it as .xlsx.");
  if (bytes.length === 0) throw new ExtinguisherFileError("The file is empty.");
  if (bytes.length > EXT_IMPORT_MAX_BYTES) throw new ExtinguisherFileError("The file is larger than 5 MB.");
  if (/\.csv$/i.test(name)) {
    return [{ name: name.replace(/\.csv$/i, "").slice(0, 60) || "CSV", rows: parseCsv(new TextDecoder("utf-8", { fatal: false }).decode(bytes)) }];
  }
  const problem = workbookBytesProblem(bytes);
  if (problem) throw new ExtinguisherFileError(problem);
  if (!zipInflatesWithin(bytes, BOQ_MAX_UNZIPPED_BYTES)) throw new ExtinguisherFileError("This workbook is too large once opened. Save only the sheets you need and try again.");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) as unknown as ArrayBuffer);
  } catch {
    throw new ExtinguisherFileError("We could not open this workbook. Save it again as .xlsx, or as CSV, and upload it.");
  }
  const out: SheetRows[] = [];
  wb.eachSheet((ws) => {
    const w = ws as unknown as WorksheetLike;
    if (out.length >= BOQ_MAX_SHEETS || w.state === "hidden" || w.state === "veryHidden") return;
    out.push({ name: ws.name.slice(0, 60), rows: worksheetToGrid(w) });
  });
  if (!out.length) throw new ExtinguisherFileError("This workbook has no visible sheet.");
  return out;
}
