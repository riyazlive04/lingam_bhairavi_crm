/** Reads an uploaded sheet (.csv, or .xlsx with exceljs like the BOQ import) into a grid: the bulk credit limit update and the masters import. Server only. Maintainer: Sirah Digital. */
import "server-only";
import ExcelJS from "exceljs";
import { BOQ_MAX_UNZIPPED_BYTES, parseCsv, workbookBytesProblem, worksheetToGrid, type Grid, type WorksheetLike } from "@/lib/boq-import";
import { CREDIT_IMPORT_MAX_BYTES } from "@/lib/credit-import";
import { zipInflatesWithin } from "../../boq-import/_lib/workbook";

/** A problem with the file itself; the message is safe to show. */
export class CreditFileError extends Error {}

export const readCreditFile = (name: string, bytes: Uint8Array) => readSheetFile(name, bytes, CREDIT_IMPORT_MAX_BYTES);

/** First visible sheet of a .csv or .xlsx file as a grid. Throws CreditFileError (safe to show) for a bad file. */
export async function readSheetFile(name: string, bytes: Uint8Array, maxBytes: number): Promise<Grid> {
  if (!/\.(csv|xlsx)$/i.test(name)) throw new CreditFileError("Upload a .csv or .xlsx file.");
  if (bytes.length === 0) throw new CreditFileError("The file is empty.");
  if (bytes.length > maxBytes) throw new CreditFileError(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  if (/\.csv$/i.test(name)) return parseCsv(new TextDecoder("utf-8", { fatal: false }).decode(bytes));

  const problem = workbookBytesProblem(bytes);
  if (problem) throw new CreditFileError(problem);
  if (!zipInflatesWithin(bytes, BOQ_MAX_UNZIPPED_BYTES)) throw new CreditFileError("This workbook is too large once opened. Save only the sheet you need and try again.");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) as unknown as ArrayBuffer);
  } catch {
    throw new CreditFileError("We could not open this workbook. Save it again as .xlsx, or as CSV, and upload it.");
  }
  let grid: Grid | null = null;
  wb.eachSheet((ws) => {
    const w = ws as unknown as WorksheetLike;
    if (grid || w.state === "hidden" || w.state === "veryHidden") return;
    grid = worksheetToGrid(w);
  });
  if (!grid) throw new CreditFileError("This workbook has no visible sheet.");
  return grid;
}
