/**
 * Read a table from a document: text PDFs, scanned PDFs and phone photos. Maintainer: Sirah Digital.
 *
 * USE
 *   const { rows, source, pages, warnings } = await readTable({ bytes, mime: file.type, name: file.name }, { hint: "fire extinguisher register" });
 *   rows[0] is the document's header row (when it has one); every row has the same number of cells, all strings.
 *   Hand the rows to your own column matching and preview; nothing here saves anything.
 *
 * HOW IT READS
 *   1. PDFs with selectable text (exported from Excel or AutoCAD) are read here on the server from the PDF text
 *      layer (unpdf), with no key and no cost. Rows come from y positions, cells from x gaps (doc-reader-core.ts).
 *   2. Scanned PDFs (little or no text) and photos (JPG, PNG, WebP, HEIC) are sent to Google Gemini when an admin
 *      has saved a key under Settings, System, "Document reading (scans and photos)". Without a key a scan throws
 *      DocReadError("scan_no_key") with a message that says so.
 *   Pass { mode: "ai" } to skip the text layer (for example when the text-layer table was not usable).
 *
 * ERRORS
 *   Every problem the user can act on is a DocReadError with a safe, plain message (`code` tells which).
 *
 * SETTINGS
 *   settings key "docreader.config" = { enabled, model, apiKey (sealed with AES-256-GCM, see tally/config sealSecret) }.
 *   The key is never returned to the browser: pages show `hint` (last 4 characters) only.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { getDb, type DB } from "@/db";
import { settings } from "@/db/schema";
import { openSecret, sealSecret } from "@/lib/tally/config";
import {
  DEFAULT_GEMINI_MODEL, DOC_MAX_BYTES, DocReadError, GEMINI_BASE, PHOTO_NO_KEY_MESSAGE, SCAN_NO_KEY_MESSAGE, buildGeminiRequest, cleanModel,
  docKind, geminiErrorMessage, groupTextItems, keyHint, looksLikePdf, looksScanned, parseGeminiResponse,
} from "./doc-reader-core";
import { MAX_PDF_PAGES, pdfTextItems } from "./doc-reader-pdf";

export { DocReadError, DOC_MAX_BYTES } from "./doc-reader-core";

export const DOC_READER_KEY = "docreader.config";

export type DocFile = { bytes: Uint8Array; mime: string; name: string };
export type ReadTableResult = { rows: string[][]; source: "text-pdf" | "ai"; pages?: number; warnings?: string[] };
export type ReadTableOptions = {
  /** a few words about the table, passed to the reader for scans and photos ("consultant BOQ", "extinguisher register") */
  hint?: string;
  /** "auto" (default): text PDFs are read locally, scans and photos by the AI reader. "ai": always the AI reader. */
  mode?: "auto" | "ai";
  db?: DB;
};

/** What the settings page may show. Never includes the key itself. */
export type DocReaderStatus = { enabled: boolean; model: string; hasKey: boolean; keyReadable: boolean; hint: string; updatedAt: string | null };

type Stored = { enabled?: unknown; model?: unknown; apiKey?: unknown; updatedAt?: unknown };

/** Above this the file goes up through Google's file upload instead of inside the request (requests are capped near 20 MB). */
const INLINE_LIMIT = 14 * 1024 * 1024;
const AI_TIMEOUT_MS = 170_000;

async function loadStored(db: DB): Promise<Stored> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, DOC_READER_KEY)).limit(1);
  return row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? (row.value as Stored) : {};
}

export async function docReaderStatus(db: DB): Promise<DocReaderStatus> {
  const s = await loadStored(db);
  const sealed = typeof s.apiKey === "string" ? s.apiKey : "";
  const key = openSecret(sealed);
  return {
    enabled: s.enabled !== false,
    model: cleanModel(typeof s.model === "string" ? s.model : DEFAULT_GEMINI_MODEL),
    hasKey: !!sealed,
    keyReadable: !!key,
    hint: keyHint(key),
    updatedAt: typeof s.updatedAt === "string" ? s.updatedAt : null,
  };
}

/** The key and model to use, or null when the reader is off or has no usable key. Server only. */
async function activeConfig(db: DB): Promise<{ key: string; model: string } | null> {
  const s = await loadStored(db);
  if (s.enabled === false) return null;
  const key = openSecret(typeof s.apiKey === "string" ? s.apiKey : "");
  return key ? { key, model: cleanModel(typeof s.model === "string" ? s.model : DEFAULT_GEMINI_MODEL) } : null;
}

/** True when scans and photos can be read (switched on and a key is saved). */
export async function docReaderConfigured(db: DB): Promise<boolean> {
  return (await activeConfig(db)) != null;
}

/**
 * Saves the settings. `apiKey` undefined keeps the stored key, "" removes it. Returns what changed (no secrets),
 * for the audit entry. Callers check permissions first (requireWrite("settings")).
 */
export async function saveDocReaderConfig(db: DB, input: { enabled: boolean; model: string; apiKey?: string }) {
  const before = await loadStored(db);
  const sealedBefore = typeof before.apiKey === "string" ? before.apiKey : "";
  const apiKey = input.apiKey === undefined ? sealedBefore : input.apiKey ? sealSecret(input.apiKey) : "";
  const value = { enabled: input.enabled, model: cleanModel(input.model), apiKey, updatedAt: new Date().toISOString() };
  await db.insert(settings).values({ key: DOC_READER_KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  return {
    enabled: [before.enabled !== false, value.enabled] as const,
    model: [typeof before.model === "string" ? before.model : DEFAULT_GEMINI_MODEL, value.model] as const,
    key: input.apiKey === undefined ? "kept" : input.apiKey ? (sealedBefore ? "replaced" : "added") : "removed",
  };
}

/** The stored key (server only), for the settings page's Test button when no new key was typed. */
export async function storedDocReaderKey(db: DB): Promise<string> {
  const s = await loadStored(db);
  return openSecret(typeof s.apiKey === "string" ? s.apiKey : "");
}

/** Checks a key and model with Google without reading any document (no cost). */
export async function testDocReaderKey(key: string, model: string): Promise<{ ok: true; model: string } | { ok: false; message: string }> {
  const m = cleanModel(model);
  try {
    const res = await fetch(`${GEMINI_BASE}/v1beta/models/${encodeURIComponent(m)}`, {
      headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(15_000), cache: "no-store",
    });
    if (res.ok) {
      const body = (await res.json().catch(() => ({}))) as { displayName?: string };
      return { ok: true, model: body.displayName || m };
    }
    return { ok: false, message: geminiErrorMessage(res.status, await res.json().catch(() => null)).message };
  } catch (e) {
    return { ok: false, message: isTimeout(e) ? "Google did not answer in time. Check the server's internet connection and try again." : "Could not reach Google from the server. Check its internet connection and try again." };
  }
}

const isTimeout = (e: unknown) => e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");

// ---------------------------------------------------------------- Gemini

async function geminiFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store" });
  } catch (e) {
    if (isTimeout(e)) throw new DocReadError("timeout", "Reading the document took too long. Try fewer pages at a time, or a smaller photo.");
    throw new DocReadError("busy", "Could not reach Google's reading service from the server. Please try again in a minute.");
  }
}

async function failFrom(res: Response): Promise<never> {
  const { code, message } = geminiErrorMessage(res.status, await res.json().catch(() => null));
  throw new DocReadError(code, message);
}

/** Uploads a large file through Google's file upload and waits until it is ready. Returns its name and uri. */
async function uploadFile(key: string, bytes: Uint8Array, mime: string, signal: AbortSignal): Promise<{ name: string; uri: string }> {
  const start = await geminiFetch(`${GEMINI_BASE}/upload/v1beta/files`, {
    method: "POST", signal,
    headers: {
      "x-goog-api-key": key, "Content-Type": "application/json",
      "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(bytes.length), "X-Goog-Upload-Header-Content-Type": mime,
    },
    body: JSON.stringify({ file: { display_name: "document" } }),
  });
  if (!start.ok) await failFrom(start);
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new DocReadError("busy", "Google did not accept the upload. Please try again.");
  const up = await geminiFetch(uploadUrl, {
    method: "POST", signal,
    headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body: new Blob([new Uint8Array(bytes)], { type: mime }),
  });
  if (!up.ok) await failFrom(up);
  let file = ((await up.json().catch(() => ({}))) as { file?: { name?: string; uri?: string; state?: string } }).file;
  for (let i = 0; i < 30 && file?.state === "PROCESSING" && file.name; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const res = await geminiFetch(`${GEMINI_BASE}/v1beta/${file.name}`, { headers: { "x-goog-api-key": key }, signal });
    if (!res.ok) await failFrom(res);
    file = (await res.json().catch(() => ({}))) as typeof file;
  }
  if (!file?.name || !file.uri || file.state === "FAILED") throw new DocReadError("unreadable", "Google could not open this file. Try a smaller PDF or a photo.");
  return { name: file.name, uri: file.uri };
}

/** Sends the document to Gemini and returns its table rows. */
export async function readWithGemini(cfg: { key: string; model: string }, bytes: Uint8Array, mime: string, hint?: string): Promise<{ rows: string[][]; truncated: boolean }> {
  const signal = AbortSignal.timeout(AI_TIMEOUT_MS);
  let uploaded: { name: string; uri: string } | null = null;
  try {
    if (bytes.length > INLINE_LIMIT) uploaded = await uploadFile(cfg.key, bytes, mime, signal);
    const body = buildGeminiRequest(uploaded ? { mime, fileUri: uploaded.uri } : { mime, base64: Buffer.from(bytes).toString("base64") }, hint);
    const res = await geminiFetch(`${GEMINI_BASE}/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
      method: "POST", signal,
      headers: { "x-goog-api-key": cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) await failFrom(res);
    return parseGeminiResponse(await res.json().catch(() => null));
  } finally {
    if (uploaded) {
      // tidy up: Google would delete it after 48 hours anyway
      void fetch(`${GEMINI_BASE}/v1beta/${uploaded.name}`, { method: "DELETE", headers: { "x-goog-api-key": cfg.key }, signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
    }
  }
}

// ---------------------------------------------------------------- the helper

/**
 * Reads the main table of a PDF or photo. See the top of this file.
 * @throws DocReadError with a message safe to show the user
 */
export async function readTable(file: DocFile, opts: ReadTableOptions = {}): Promise<ReadTableResult> {
  if (!file.bytes.length) throw new DocReadError("empty", "The file is empty.");
  if (file.bytes.length > DOC_MAX_BYTES) throw new DocReadError("too_large", "The file is larger than 20 MB. Split the PDF or take a smaller photo and try again.");
  const kind = docKind(file.mime, file.name);
  if (kind.kind === "other") throw new DocReadError("unsupported", "Please upload a PDF or a photo (JPG, PNG, WebP or HEIC).");
  const db = opts.db ?? (await getDb());
  const aiConfig = () => activeConfig(db);
  const warnings: string[] = [];

  if (kind.kind === "pdf") {
    if (!looksLikePdf(file.bytes)) throw new DocReadError("damaged", "This file is not a real PDF. Open it and save it again as PDF.");
    let pages: number | undefined;
    if (opts.mode !== "ai") {
      const text = await pdfTextItems(file.bytes);
      pages = text.pages;
      if (text.pages > MAX_PDF_PAGES) warnings.push(`Only the first ${MAX_PDF_PAGES} pages were read.`);
      if (!looksScanned(text.items, text.pages)) {
        const rows = groupTextItems(text.items);
        if (rows.length >= 2) return { rows, source: "text-pdf", pages, warnings };
      }
    }
    const cfg = await aiConfig();
    if (!cfg) throw new DocReadError("scan_no_key", SCAN_NO_KEY_MESSAGE);
    const r = await readWithGemini(cfg, file.bytes, kind.mime, opts.hint);
    if (r.truncated) warnings.push("The document was long, so only the first part of the table could be read. Check the last rows, or split the file and import the rest.");
    return { rows: r.rows, source: "ai", pages, warnings };
  }

  const cfg = await aiConfig();
  if (!cfg) throw new DocReadError("scan_no_key", PHOTO_NO_KEY_MESSAGE);
  const r = await readWithGemini(cfg, file.bytes, kind.mime, opts.hint);
  if (r.truncated) warnings.push("Only the first part of the table could be read. Check the last rows.");
  return { rows: r.rows, source: "ai", pages: 1, warnings };
}
