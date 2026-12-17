import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DocReadError, buildGeminiRequest, cleanModel, docKind, geminiErrorMessage, groupTextItems, keyHint, looksLikePdf, looksScanned,
  parseGeminiResponse, parseRowsJson, tidyRows, type PdfTextItem,
} from "@/lib/doc-reader-core";
import { pdfTextItems } from "@/lib/doc-reader-pdf";
import { parseBoqSheets } from "@/lib/boq-import";

/** A text item as pdf.js reports it: x, y from the bottom left, Helvetica-ish width of 0.5 em per character. */
const t = (str: string, x: number, y: number, page = 1, size = 10): PdfTextItem => ({ page, str, x, y, width: str.length * size * 0.5, height: size });

/** Builds a one-or-more-page PDF with uncompressed text (Helvetica) at the given positions. */
function buildPdf(pages: { str: string; x: number; y: number }[][]): Uint8Array {
  const objs: string[] = [];
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((items, i) => {
    const stream = items.map((it) => `BT /F1 10 Tf ${it.x} ${it.y} Td (${esc(it.str)}) Tj ET`).join("\n");
    objs[pageIds[i]] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[i] + 1} 0 R >>`;
    objs[pageIds[i] + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = out.length;
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

const BOQ_LINES = [
  { str: "S.No", x: 40, y: 540 }, { str: "Description", x: 90, y: 540 }, { str: "Qty", x: 420, y: 540 }, { str: "Unit", x: 470, y: 540 }, { str: "Rate", x: 530, y: 540 },
  { str: "1", x: 40, y: 520 }, { str: "MS pipe 25 NB heavy class", x: 90, y: 520 }, { str: "120", x: 420, y: 520 }, { str: "Mtr", x: 470, y: 520 }, { str: "350.00", x: 530, y: 520 },
  { str: "2", x: 40, y: 505 }, { str: "Landing valve single headed with", x: 90, y: 505 }, { str: "4", x: 420, y: 505 }, { str: "Nos", x: 470, y: 505 }, { str: "6,500.00", x: 530, y: 505 },
  { str: "instantaneous outlet", x: 90, y: 493 },
  { str: "3", x: 40, y: 478 }, { str: "ABC fire extinguisher 6 kg", x: 90, y: 478 }, { str: "10", x: 420, y: 478 }, { str: "Nos", x: 470, y: 478 }, { str: "2,100.00", x: 530, y: 478 },
];

describe("groupTextItems (PDF text to rows and columns)", () => {
  it("makes rows by y and columns by x, keeping the header first", () => {
    const rows = groupTextItems(BOQ_LINES.map((l) => t(l.str, l.x, l.y)));
    expect(rows[0]).toEqual(["S.No", "Description", "Qty", "Unit", "Rate"]);
    expect(rows[1]).toEqual(["1", "MS pipe 25 NB heavy class", "120", "Mtr", "350.00"]);
    expect(rows).toHaveLength(4);
  });

  it("joins a wrapped description line to the row above", () => {
    const rows = groupTextItems(BOQ_LINES.map((l) => t(l.str, l.x, l.y)));
    expect(rows[2]).toEqual(["2", "Landing valve single headed with instantaneous outlet", "4", "Nos", "6,500.00"]);
  });

  it("merges pieces of one phrase and lines up right-aligned numbers", () => {
    const rows = groupTextItems([
      t("Item", 40, 500), t("Qty", 300, 500), t("Amount", 400, 500),
      t("Fire", 40, 480), t("alarm", 62, 480), t("panel", 90, 480), t("2", 310, 480), t("1,20,000", 400, 480),
      t("Hooter", 40, 465), t("12", 305, 465), t("36,000", 410, 465),
    ]);
    expect(rows).toEqual([
      ["Item", "Qty", "Amount"],
      ["Fire alarm panel", "2", "1,20,000"],
      ["Hooter", "12", "36,000"],
    ]);
  });

  it("keeps a heading on its own row and reads pages in order", () => {
    const rows = groupTextItems([
      t("Description", 90, 500, 2), t("Qty", 400, 500, 2), t("Smoke detector", 90, 480, 2), t("40", 400, 480, 2),
      t("Description", 90, 500, 1), t("Qty", 400, 500, 1), t("SPRINKLER SYSTEM", 90, 480, 1), t("Sprinkler head", 90, 465, 1), t("200", 400, 465, 1),
    ]);
    expect(rows.map((r) => r.join("|"))).toEqual([
      "Description|Qty", "SPRINKLER SYSTEM|", "Sprinkler head|200", "Description|Qty", "Smoke detector|40",
    ]);
  });

  it("tells a scan from a text PDF", () => {
    expect(looksScanned([], 3)).toBe(true);
    expect(looksScanned([t("Page 1", 10, 10)], 1)).toBe(true);
    expect(looksScanned(BOQ_LINES.map((l) => t(l.str, l.x, l.y)), 1)).toBe(false);
  });
});

describe("pdfTextItems (real PDF through the text layer)", () => {
  it("reads a generated PDF into the same rows, ready for the BOQ parser", async () => {
    const bytes = buildPdf([BOQ_LINES]);
    expect(looksLikePdf(bytes)).toBe(true);
    const { items, pages } = await pdfTextItems(bytes);
    expect(pages).toBe(1);
    const rows = groupTextItems(items);
    expect(rows[0]).toEqual(["S.No", "Description", "Qty", "Unit", "Rate"]);
    expect(rows[2][1]).toBe("Landing valve single headed with instantaneous outlet");
    const parsed = parseBoqSheets([{ name: "BOQ", grid: rows }]);
    const its = parsed.sheets[0].rows.filter((r) => r.kind === "item");
    expect(its.map((r) => [r.description, r.qty, r.unit])).toEqual([
      ["MS pipe 25 NB heavy class", 120, "Mtr"],
      ["Landing valve single headed with instantaneous outlet", 4, "Nos"],
      ["ABC fire extinguisher 6 kg", 10, "Nos"],
    ]);
  });

  it("finds no text in a PDF without any", async () => {
    const { items, pages } = await pdfTextItems(buildPdf([[]]));
    expect(looksScanned(items, pages)).toBe(true);
  });

  it("says a damaged PDF cannot be opened", async () => {
    await expect(pdfTextItems(new TextEncoder().encode("%PDF-1.4\nnot really"))).rejects.toBeInstanceOf(DocReadError);
  });
});

describe("file kinds and tidy rows", () => {
  it("recognises PDFs and photos from type or name", () => {
    expect(docKind("application/pdf", "x")).toEqual({ kind: "pdf", mime: "application/pdf" });
    expect(docKind("", "BOQ.PDF").kind).toBe("pdf");
    expect(docKind("", "IMG_0042.HEIC")).toEqual({ kind: "image", mime: "image/heic" });
    expect(docKind("image/jpg", "a.jpg")).toEqual({ kind: "image", mime: "image/jpeg" });
    expect(docKind("image/webp", "photo")).toEqual({ kind: "image", mime: "image/webp" });
    expect(docKind("text/csv", "a.csv").kind).toBe("other");
  });

  it("pads rows, drops empty rows and empty columns", () => {
    expect(tidyRows([["A", "", "B"], [], ["", "", ""], ["1", "", "2", "3"], [null, undefined, 5]])).toEqual([
      ["A", "B", ""], ["1", "2", "3"], ["", "5", ""],
    ]);
  });

  it("keeps model names tidy and shows only the last 4 characters of a key", () => {
    expect(cleanModel("models/gemini-2.5-pro")).toBe("gemini-2.5-pro");
    expect(cleanModel("bad model; drop")).toBe("gemini-2.5-flash");
    expect(cleanModel("")).toBe("gemini-2.5-flash");
    expect(keyHint("AIzaSyABCDEFG1234")).toBe("····1234");
    expect(keyHint("")).toBe("");
  });
});

describe("Gemini request and response", () => {
  it("asks for strict JSON rows with the file inline", () => {
    const b = buildGeminiRequest({ mime: "image/png", base64: "QUJD" }, "fire extinguisher register");
    expect(b.generationConfig.responseMimeType).toBe("application/json");
    expect(b.generationConfig.responseSchema).toEqual({ type: "ARRAY", items: { type: "ARRAY", items: { type: "STRING" } } });
    expect(b.contents[0].parts[0]).toEqual({ inline_data: { mime_type: "image/png", data: "QUJD" } });
    expect(JSON.stringify(b.contents[0].parts[1])).toMatch(/header row first/);
    expect(JSON.stringify(b.contents[0].parts[1])).toMatch(/fire extinguisher register/);
    expect(buildGeminiRequest({ mime: "application/pdf", fileUri: "https://x/files/1" }).contents[0].parts[0])
      .toEqual({ file_data: { mime_type: "application/pdf", file_uri: "https://x/files/1" } });
  });

  const answer = (text: string, finishReason = "STOP") => ({ candidates: [{ content: { parts: [{ text }] }, finishReason }] });

  it("parses the rows and tidies them", () => {
    const r = parseGeminiResponse(answer(JSON.stringify([["Sl", "Description", "Qty"], ["1", " Hose reel ", "2"], ["", "", ""], ["2", "Hydrant valve"]])));
    expect(r).toEqual({ rows: [["Sl", "Description", "Qty"], ["1", "Hose reel", "2"], ["2", "Hydrant valve", ""]], truncated: false });
  });

  it("keeps the complete rows of an answer that was cut off", () => {
    const r = parseGeminiResponse(answer('[["A","B"],["1","2"],["3","4"],["5","', "MAX_TOKENS"));
    expect(r.rows).toEqual([["A", "B"], ["1", "2"], ["3", "4"]]);
    expect(r.truncated).toBe(true);
    expect(parseRowsJson('```json\n[["x"]]\n```')).toEqual({ rows: [["x"]], truncated: false });
    expect(parseRowsJson('{"rows":[["x","y"]]}')).toEqual({ rows: [["x", "y"]], truncated: false });
  });

  it("explains empty, blocked and unusable answers", () => {
    expect(() => parseGeminiResponse({ promptFeedback: { blockReason: "SAFETY" } })).toThrow(/declined/);
    expect(() => parseGeminiResponse(answer(""))).toThrow(/No table could be read/);
    expect(() => parseGeminiResponse(answer("[]"))).toThrow(/No table was found/);
    expect(() => parseGeminiResponse(answer("sorry, I cannot"))).toThrow(/could not use/);
  });

  it("maps Google errors to plain messages", () => {
    expect(geminiErrorMessage(400, { error: { status: "INVALID_ARGUMENT", message: "API key not valid. Please pass a valid API key." } }).code).toBe("bad_key");
    expect(geminiErrorMessage(403, { error: { status: "PERMISSION_DENIED", message: "denied" } }).code).toBe("bad_key");
    expect(geminiErrorMessage(429, { error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } }).code).toBe("quota");
    expect(geminiErrorMessage(404, { error: { status: "NOT_FOUND", message: "models/x is not found" } }).code).toBe("model");
    expect(geminiErrorMessage(503, null).code).toBe("busy");
    expect(geminiErrorMessage(400, null).message).not.toMatch(/[–—]/);
  });
});

describe("readWithGemini (fetch mocked)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("posts the file inline with the key in a header and returns rows", async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: '[["Description","Qty"],["Smoke detector","24"]]' }] }, finishReason: "STOP" }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const { readWithGemini } = await import("@/lib/doc-reader");
    const r = await readWithGemini({ key: "test-key-1234", model: "gemini-2.5-flash" }, new Uint8Array([1, 2, 3]), "image/jpeg", "BOQ");
    expect(r.rows).toEqual([["Description", "Qty"], ["Smoke detector", "24"]]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect(url).not.toMatch(/key=/);
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key-1234");
    const body = JSON.parse(String(init?.body));
    expect(body.contents[0].parts[0].inline_data).toEqual({ mime_type: "image/jpeg", data: "AQID" });
  });

  it("turns a refused key into a DocReadError", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { status: "INVALID_ARGUMENT", message: "API key not valid." } }), { status: 400 })));
    const { readWithGemini } = await import("@/lib/doc-reader");
    await expect(readWithGemini({ key: "bad", model: "gemini-2.5-flash" }, new Uint8Array([1]), "image/png")).rejects.toMatchObject({ code: "bad_key" });
  });
});
