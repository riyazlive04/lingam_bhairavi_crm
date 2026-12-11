/** Reads a bulk credit limit file (.csv, or .xlsx with exceljs like the BOQ import) into a grid. Server only. Maintainer: Sirah Digital. */
import "server-only";
import ExcelJS from "exceljs";
import { BOQ_MAX_UNZIPPED_BYTES, parseCsv, workbookBytesProblem, worksheetToGrid, type Grid, type WorksheetLike } from "@/lib/boq-import";
import { CREDIT_IMPORT_MAX_BYTES } from "@/lib/credit-import";
import { zipInflatesWithin } from "../../boq-import/_lib/workbook";

/** A problem with the file itself; the message is safe to show. */
export class CreditFileError extends Error {}

export async function readCreditFile(name: string, bytes: Uint8Array): Promise<Grid> {
  if (!/\.(csv|xlsx)$/i.test(name)) throw new CreditFileError("Upload a .csv or .xlsx file.");
  if (bytes.length === 0) throw new CreditFileError("The file is empty.");
  if (bytes.length > CREDIT_IMPORT_MAX_BYTES) throw new CreditFileError("The file is larger than 2 MB.");
  if (/\.csv$/i.test(name)) return parseCsv(new TextDecoder("utf-8", { fatal: false }).decode(bytes));

  const problem = workbookBytesProblem(bytes);
  if (problem) throw new CreditFileError(problem);
  if (!zipInflatesWithin(bytes, BOQ_MAX_UNZIPPED_BYTES)) throw new CreditFileError("This workbook is too large once opened. Save only the customer sheet and try again.");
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
