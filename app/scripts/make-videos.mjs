// Builds one training MP4 per role from the help captures (public/help/<topic>/<n>.webp), with ffmpeg:
// a title card per task, then each step's screenshot with its target outlined and the step text as a caption
// in a band under the screen (so it never hides the screen). Videos can be shared outside the app (WhatsApp).
// Usage: node scripts/make-videos.mjs [role]   (needs ffmpeg on PATH; run capture-help.mjs first if screens changed)
// Output: public/help/videos/<role>.mp4 + <role>.jpg (poster) and src/content/help/videos.generated.ts.
// Fails loudly when a topic or a capture is missing, instead of making a video with holes. Maintainer: Sirah Digital.
import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(APP, "public", "help", "videos");
const GEN = path.join(APP, "src", "content", "help", "videos.generated.ts");
const CAPS = path.join(APP, "src", "content", "help", "captures.generated.ts");
const W = 1280, H = 800, BAND = 176, FPS = 5; // band fits 3 caption lines

/** The main daily tasks per role, in the order a new joiner meets them. Topic ids from src/content/help/screens. */
const VIDEOS = [
  { role: "sales", title: "Sales", topics: ["leads-capture-walk-in", "site-surveys-fill", "site-surveys-send", "quotations-create", "boq-import-upload", "quotations-send", "followups-log-call", "quotations-mark-won", "orders-new-from-quote"] },
  { role: "admin", title: "Owner", topics: ["home-morning-summary", "home-approve-quotes", "site-surveys-approve", "site-surveys-rules", "projects-check-profit", "reports-monthly-profit", "agents-tune", "settings-add-user"] },
  { role: "purchase", title: "Purchase", topics: ["advisor-short-now", "advisor-raise-po", "purchase-orders-create", "purchase-orders-send", "purchase-orders-receive", "purchases-enter-bill", "purchases-post-bill", "vendors-compare-prices"] },
  { role: "accounts", title: "Accounts", topics: ["billing-morning-check", "billing-create-invoice", "billing-record-payment", "billing-record-advance", "billing-apply-advance", "purchases-pay-vendor", "expenses-approve", "tally-sync-now"] },
  { role: "engineer", title: "Site engineer", topics: ["home-site-work", "projects-my-sites", "expenses-submit-voucher", "amc-visit-checklist", "amc-visit-signoff", "refills-record-one", "sc-resolve-call"] },
  { role: "store", title: "Store", topics: ["orders-pending-lines", "orders-record-delivery", "orders-print-challan", "stock-issue", "stock-return", "returns-new-items", "stock-low"] },
];

const FONTS = [process.env.VIDEO_FONT, "C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/System/Library/Fonts/Supplemental/Arial.ttf"];
const BOLD = [process.env.VIDEO_FONT_BOLD, "C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"];
const pick = (list) => list.find((f) => f && fs.existsSync(f)) ?? fail(`No font found. Set VIDEO_FONT to a .ttf file.`);

function fail(msg) { console.error(`[videos] ${msg}`); process.exit(1); }

/** Same reading time as stepTiming in src/components/help/logic.ts, plus a pause to look at the screen. */
export function stepSeconds(text) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.min(4.2, Math.max(1.8, 0.9 + words * 0.26)) + 1.6;
}

/** Greedy word wrap for drawtext, which does not wrap by itself. */
export function wrap(text, max) {
  const lines = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    if (line && (line + " " + w).length > max) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

function main() {
  try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { fail("ffmpeg is not on PATH."); }
  const only = process.argv[2];
  const topics = new Map(JSON.parse(execSync("npx tsx scripts/export-help.ts", { cwd: APP, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "inherit"], shell: true })).topics.map((t) => [t.id, t]));
  const capSrc = fs.readFileSync(CAPS, "utf8");
  const captures = JSON.parse(/HELP_CAPTURES[^=]*=\s*([\s\S]*?);\s*$/.exec(capSrc)[1]);

  // Check everything before rendering anything.
  for (const v of VIDEOS) for (const id of v.topics) {
    const t = topics.get(id), c = captures[id];
    if (!t) fail(`${v.role}: topic "${id}" does not exist`);
    if (!c || c.frames.length !== t.steps.length) fail(`${v.role}: topic "${id}" has ${c?.frames.length ?? 0} captures for ${t.steps.length} steps. Run capture-help.mjs for it.`);
    for (const f of c.frames) if (!fs.existsSync(path.join(APP, "public", f.src))) fail(`missing ${f.src}`);
  }

  const work = fs.mkdtempSync(path.join(os.tmpdir(), "lbe-videos-"));
  // drawtext paths are relative to the work folder: no drive-letter escaping on Windows
  fs.copyFileSync(pick(FONTS), path.join(work, "r.ttf"));
  fs.copyFileSync(pick(BOLD), path.join(work, "b.ttf"));
  fs.mkdirSync(OUT, { recursive: true });
  const ff = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { cwd: work, stdio: ["ignore", "inherit", "inherit"] });
  const enc = ["-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-tune", "stillimage", "-crf", "27", "-pix_fmt", "yuv420p", "-an"];
  const txt = (name, s) => { fs.writeFileSync(path.join(work, name), s); return name; };
  const text = (file, font, size, color, x, y) => `drawtext=fontfile=${font}:textfile=${file}:expansion=none:fontsize=${size}:fontcolor=${color}:line_spacing=8:x=${x}:y=${y}`;

  const manifest = [];
  for (const v of VIDEOS.filter((x) => !only || x.role === only)) {
    const segs = [];
    v.topics.forEach((id, ti) => {
      const t = topics.get(id);
      const n = segs.length;
      const card = [
        text(txt(`${n}a.txt`, `Linga Bhairavi CRM training: ${v.title}`), "r.ttf", 26, "0xFECACA", 80, 300),
        text(txt(`${n}b.txt`, wrap(t.title, 40)), "b.ttf", 54, "white", 80, 350),
        text(txt(`${n}c.txt`, `Task ${ti + 1} of ${v.topics.length}. ${wrap(t.summary, 70)}`), "r.ttf", 28, "0xFEE2E2", 80, 520),
      ].join(",");
      ff(["-f", "lavfi", "-i", `color=c=0xB91C1C:s=${W}x${H + BAND}:d=3:r=${FPS}`, "-vf", card, ...enc, `${n}.mp4`]);
      segs.push(`${n}.mp4`);
      captures[id].frames.forEach((f, si) => {
        const step = t.steps[si], m = segs.length, d = stepSeconds(step.text);
        const vf = [`scale=${W}:${H}`, `pad=${W}:${H + BAND}:0:0:color=0x111827`];
        if (f.box) {
          const p = 6, x = Math.max(0, f.box.x - p), y = Math.max(0, f.box.y - p);
          vf.push(`drawbox=x=${x}:y=${y}:w=${Math.min(W - x, f.box.w + 2 * p)}:h=${Math.min(H - y, f.box.h + 2 * p)}:color=0xDC2626:t=5`);
        }
        vf.push(text(txt(`${m}a.txt`, `${t.title}  ·  step ${si + 1} of ${t.steps.length}`), "r.ttf", 20, "0xFCA5A5", 40, H + 16));
        const example = step.action?.kind === "type" ? `\nExample: ${step.action.text}` : "";
        vf.push(text(txt(`${m}b.txt`, wrap(step.text, 78) + example), "b.ttf", 28, "white", 40, H + 50));
        ff(["-loop", "1", "-t", d.toFixed(2), "-i", path.join(APP, "public", f.src), "-vf", vf.join(","), ...enc, `${m}.mp4`]);
        segs.push(`${m}.mp4`);
      });
    });
    txt("list.txt", segs.map((s) => `file '${s}'`).join("\n"));
    const mp4 = path.join(OUT, `${v.role}.mp4`), jpg = path.join(OUT, `${v.role}.jpg`);
    ff(["-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "-movflags", "+faststart", mp4]);
    ff(["-ss", "1", "-i", mp4, "-frames:v", "1", "-q:v", "4", jpg]);
    segs.forEach((s) => fs.rmSync(path.join(work, s)));
    const bytes = fs.statSync(mp4).size;
    const seconds = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4], { encoding: "utf8" }));
    manifest.push({ role: v.role, title: v.title, src: `/help/videos/${v.role}.mp4`, poster: `/help/videos/${v.role}.jpg`, seconds: Math.round(seconds), bytes, tasks: v.topics.map((id) => topics.get(id).title) });
    console.log(`[videos] ${v.role}: ${Math.round(seconds)} s, ${(bytes / 1048576).toFixed(1)} MB`);
  }
  fs.rmSync(work, { recursive: true, force: true });

  // Keep entries of roles not rebuilt this run.
  let old = [];
  try { old = JSON.parse(/TRAINING_VIDEOS[^=]*=\s*([\s\S]*?);\s*$/.exec(fs.readFileSync(GEN, "utf8"))[1]); } catch { /* first run */ }
  const all = VIDEOS.map((v) => manifest.find((m) => m.role === v.role) ?? old.find((m) => m.role === v.role)).filter(Boolean);
  fs.writeFileSync(GEN, [
    "// AUTO-GENERATED by scripts/make-videos.mjs. Do not edit; run `node scripts/make-videos.mjs`.",
    'import type { Role } from "@/lib/constants";',
    "",
    "export type TrainingVideo = { role: Role; title: string; src: string; poster: string; seconds: number; bytes: number; tasks: string[] };",
    "",
    `export const TRAINING_VIDEOS: TrainingVideo[] = ${JSON.stringify(all, null, 2)};`,
    "",
  ].join("\n"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
