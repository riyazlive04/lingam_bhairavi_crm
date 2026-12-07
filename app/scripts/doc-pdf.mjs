// Turns a client-facing Markdown document into an A4 PDF next to it (same name, .pdf), with page numbers.
// Usage: node scripts/doc-pdf.mjs ../docs/client/LB-Tally-integration-requirements.md
// Needs Chrome or Edge (set CHROME_PATH if neither default path exists). Maintainer: Sirah Digital.
import fs from "node:fs";
import path from "node:path";
import { marked } from "marked";
import puppeteer from "puppeteer-core";

const src = process.argv[2];
if (!src || !src.endsWith(".md") || !fs.existsSync(src)) { console.error("Usage: node scripts/doc-pdf.mjs <file.md>"); process.exit(1); }
const browserPath = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
  .find((p) => p && fs.existsSync(p));
if (!browserPath) { console.error("Chrome or Edge not found. Set CHROME_PATH."); process.exit(1); }

const md = fs.readFileSync(src, "utf8");
const title = /^#\s+(.+)$/m.exec(md)?.[1] ?? path.basename(src, ".md");
const css = `
  @page { size: A4; margin: 16mm 15mm 18mm; }
  body { font: 10.5pt/1.5 "Segoe UI", Arial, sans-serif; color: #111827; }
  h1 { font-size: 20pt; color: #b91c1c; margin: 0 0 6pt; }
  h2 { font-size: 13.5pt; color: #b91c1c; border-bottom: 1.5pt solid #b91c1c; padding-bottom: 2pt; margin: 16pt 0 6pt; break-after: avoid; }
  h3 { font-size: 11.5pt; margin: 12pt 0 4pt; break-after: avoid; }
  p, li { margin: 4pt 0; }
  table { width: 100%; border-collapse: collapse; margin: 6pt 0; font-size: 9.5pt; }
  th, td { border: 0.75pt solid #9ca3af; padding: 4pt 6pt; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; }
  tr { break-inside: avoid; }
  code { font: 9.5pt Consolas, monospace; background: #f3f4f6; padding: 0 2pt; }
  hr { border: 0; border-top: 0.75pt solid #9ca3af; margin: 14pt 0 6pt; }
`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head><body>${marked.parse(md, { gfm: true })}</body></html>`;

const out = src.replace(/\.md$/, ".pdf");
const browser = await puppeteer.launch({ executablePath: browserPath, headless: true });
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.pdf({
    path: out, format: "A4", printBackground: true, displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: `<div style="width:100%;font:8pt Arial;color:#6b7280;padding:0 15mm;display:flex;justify-content:space-between"><span>${title}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  });
} finally {
  await browser.close();
}
console.log(`Wrote ${out}`);
