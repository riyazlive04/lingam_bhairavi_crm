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

let md = fs.readFileSync(src, "utf8");
const title = /^#\s+(.+)$/m.exec(md)?.[1] ?? path.basename(src, ".md");

// <!-- help: topic-id --> becomes that help topic's screenshots with numbered step markers; <!-- videos --> the role-video posters.
const img = (rel) => `data:image/${rel.endsWith(".jpg") ? "jpeg" : "webp"};base64,${fs.readFileSync(path.join("public", rel)).toString("base64")}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
if (md.includes("<!-- help:")) {
  const { execSync } = await import("node:child_process");
  const topics = new Map(JSON.parse(execSync("npx tsx scripts/export-help.ts", { encoding: "utf8", maxBuffer: 64 << 20, shell: true })).topics.map((t) => [t.id, t]));
  const gen = fs.readFileSync("src/content/help/captures.generated.ts", "utf8");
  const caps = JSON.parse(gen.slice(gen.indexOf("= {") + 2, gen.lastIndexOf("}") + 1));
  md = md.replace(/<!-- help: ([\w-]+) -->/g, (_, id) => {
    const t = topics.get(id), c = caps[id];
    if (!t || !c || c.frames.length !== t.steps.length) throw new Error(`help topic "${id}" missing or not captured`);
    const shots = new Map(); // one card per distinct screenshot, holding every step shown on it
    c.frames.forEach((f, i) => { if (!shots.has(f.src)) shots.set(f.src, []); shots.get(f.src).push({ n: i + 1, box: f.box, text: t.steps[i].text }); });
    // Captures are cropped to different heights, so place markers in units of the image's width (cqw), never %.
    const u = (v) => `${((v / c.width) * 100).toFixed(2)}cqw`;
    const cards = [...shots].map(([s, steps]) => `<figure class="card"><div class="shot"><img src="${img(s.replace(/^\//, ""))}" alt="">${steps.filter((x) => x.box).map(({ n, box: b }) =>
      `<i style="left:${u(b.x - 4)};top:${u(b.y - 4)};width:${u(b.w + 8)};height:${u(b.h + 8)}"></i><b style="left:${u(b.x - 4)};top:${u(b.y - 4)}">${n}</b>`).join("")}</div>` +
      `<figcaption>${steps.map((x) => `<p><b>${x.n}</b>${esc(x.text)}</p>`).join("")}</figcaption></figure>`);
    // the heading and the first row of screenshots stay on one page
    return `<div class="lead"><h4>${esc(t.title)}</h4><p class="sum">${esc(t.summary)}</p><div class="cards">${cards.slice(0, 2).join("")}</div></div>` +
      (cards.length > 2 ? `<div class="cards">${cards.slice(2).join("")}</div>` : "");
  });
}
// <!-- shots: dir/a.jpg = caption | dir/b.jpg = caption --> becomes a two-column grid of screenshots (one entry: a single wide shot), paths relative to the .md file.
md = md.replace(/<!-- shots:\s+([\s\S]+?)\s*-->/g, (_, list) => `<div class="cards shots${list.includes("|") ? "" : " one"}">${list.split("|").map((entry) => {
  const [file, ...cap] = entry.split("=");
  const data = fs.readFileSync(path.resolve(path.dirname(src), file.trim())).toString("base64");
  return `<figure class="card"><div class="shot"><img src="data:image/jpeg;base64,${data}" alt=""></div><figcaption>${esc(cap.join("=").trim())}</figcaption></figure>`;
}).join("")}</div>`);
md = md.replace("<!-- videos -->",() => `<div class="vids">${["admin", "sales", "purchase", "accounts", "engineer", "store"].map((r) =>
  `<figure><img src="${img(`help/videos/${r}.jpg`)}" alt=""><figcaption>${{ admin: "Owner / Admin", engineer: "Site Engineer" }[r] ?? r[0].toUpperCase() + r.slice(1)}</figcaption></figure>`).join("")}</div>`);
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
  .sum { color: #4b5563; margin-top: 0; }
  h4 { font-size: 10.5pt; margin: 10pt 0 2pt; break-after: avoid; }
  blockquote { margin: 4pt 0 8pt; padding: 6pt 10pt; background: #fef2f2; border-left: 3pt solid #dc2626; break-inside: avoid; }
  blockquote p, blockquote li { margin: 2pt 0; }
  blockquote ul { margin: 2pt 0; padding-left: 14pt; }
  .lead { break-inside: avoid; }
  .lead .cards { margin-bottom: 4pt; }
  .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8pt 10pt; margin: 4pt 0 10pt; }
  .cards.one { grid-template-columns: 1fr; width: 80%; margin: 6pt auto 12pt; }
  .test { break-inside: avoid; }
  .card, .vids figure { margin: 0; break-inside: avoid; }
  .shot { position: relative; border: 0.75pt solid #d1d5db; line-height: 0; container-type: inline-size; }
  .shot img, .vids img { width: 100%; }
  .shot i { position: absolute; border: 1.5pt solid #dc2626; border-radius: 2pt; }
  .shot b { position: absolute; transform: translate(-55%, -55%); background: #dc2626; color: #fff; font: 700 7.5pt/13pt Arial; width: 13pt; text-align: center; border-radius: 50%; }
  figcaption { font-size: 9pt; margin-top: 3pt; }
  figcaption p { margin: 2pt 0; padding-left: 16pt; text-indent: -16pt; }
  figcaption p b { display: inline-block; width: 12pt; text-indent: 0; margin-right: 4pt; background: #dc2626; color: #fff; border-radius: 50%; text-align: center; font-size: 7.5pt; line-height: 12pt; }
  .vids { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8pt; }
  .vids figcaption { text-align: center; }
  .page { break-before: page; }
`;
// In a document with shots blocks, each ### section stays on one page, so every screenshot sits under its own heading.
const parsed = marked.parse(md, { gfm: true });
const body = !parsed.includes("cards shots") ? parsed : parsed.split(/(?=<h[23][ >])/)
  .map((c) => (c.startsWith("<h3") ? `<section class="test">${c}</section>` : c)).join("");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head><body>${body}</body></html>`;

const out = src.replace(/\.md$/, ".pdf");
const browser = await puppeteer.launch({ executablePath: browserPath, headless: true });
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  // Chrome stores WebP in a PDF as lossless pixels (~250 KB a screenshot); JPEG is kept as JPEG.
  await page.evaluate(() => Promise.all([...document.images].filter((i) => i.src.startsWith("data:image/webp")).map((i) => {
    const c = document.createElement("canvas");
    c.width = i.naturalWidth; c.height = i.naturalHeight;
    c.getContext("2d").drawImage(i, 0, 0);
    i.src = c.toDataURL("image/jpeg", 0.85);
    return i.decode();
  })));
  await page.pdf({
    path: out, format: "A4", printBackground: true, displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: `<div style="width:100%;font:8pt Arial;color:#6b7280;padding:0 15mm;display:flex;justify-content:space-between"><span>${title}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  });
} finally {
  await browser.close();
}
console.log(`Wrote ${out}`);
