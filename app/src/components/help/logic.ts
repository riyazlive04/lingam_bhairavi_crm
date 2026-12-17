/**
 * Pure helpers for the contextual help system (no React, no DOM): role filtering, search,
 * "Start here" picks, path tokens, step timing, camera (Ken Burns) maths, the illustrated
 * wireframe layout and the "?" pulse counter. Unit tested in tests/unit/help.test.ts.
 * Maintainer: Sirah Digital.
 */
import type { Role } from "@/lib/constants";
import type { HelpScreen, HelpStep, HelpTopic } from "@/content/help/types";

/** "all" shows every role's tasks (the default for admin). */
export type HelpRoleFilter = Role | "all";

export const HELP_ROLE_ORDER: Role[] = ["admin", "sales", "purchase", "accounts", "engineer", "store"];

/** Admin sees everything; everyone else sees the tasks tagged with their role. */
export function topicsForRole(topics: HelpTopic[], filter: HelpRoleFilter): HelpTopic[] {
  if (filter === "all" || filter === "admin") return topics;
  return topics.filter((t) => t.roles.includes(filter));
}

export const defaultRoleFilter = (role: Role): HelpRoleFilter => (role === "admin" ? "all" : role);

export type TopicHit = { screen: HelpScreen; topic: HelpTopic };

/** Every topic with its screen, de-duplicated by topic id (first wins), in registry order. */
export function allTopics(screens: HelpScreen[]): TopicHit[] {
  const seen = new Set<string>();
  const out: TopicHit[] = [];
  for (const screen of screens) for (const topic of screen.topics) {
    if (seen.has(topic.id)) continue;
    seen.add(topic.id);
    out.push({ screen, topic });
  }
  return out;
}

// \p{M} keeps combining vowel signs, so Tamil words stay whole.
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/**
 * Search topics by title, summary, screen title and step text. Every word must match somewhere;
 * title hits rank above summary hits, which rank above step text hits.
 */
export function searchTopics(screens: HelpScreen[], query: string, filter: HelpRoleFilter = "all", limit = 50): TopicHit[] {
  const words = norm(query).split(" ").filter(Boolean);
  const pool = allTopics(screens).filter((h) => topicsForRole([h.topic], filter).length > 0);
  if (!words.length) return pool.slice(0, limit);
  const scored: { h: TopicHit; score: number; i: number }[] = [];
  pool.forEach((h, i) => {
    const title = norm(h.topic.title), summary = norm(h.topic.summary), screen = norm(h.screen.title);
    const steps = norm(h.topic.steps.map((s) => s.text).join(" "));
    let score = 0;
    for (const w of words) {
      if (title.includes(w)) score += title.split(" ").some((t) => t.startsWith(w)) ? 6 : 4;
      else if (summary.includes(w) || screen.includes(w)) score += 2;
      else if (steps.includes(w)) score += 1;
      else return;
    }
    scored.push({ h, score, i });
  });
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit).map((x) => x.h);
}

/**
 * "Start here" picks for a role: the first topic of each of the role's phone tab screens (in tab
 * order), then the first topic of other screens, until `max` (3 to 5) topics are picked.
 */
export function featuredTopics(screens: HelpScreen[], role: Role, tabHrefs: string[], match: (path: string) => HelpScreen | null, max = 5): TopicHit[] {
  const out: TopicHit[] = [];
  const used = new Set<string>();
  const take = (screen: HelpScreen | null) => {
    if (!screen || out.length >= max) return;
    const t = topicsForRole(screen.topics, role).find((x) => !used.has(x.id));
    if (!t) return;
    used.add(t.id);
    out.push({ screen, topic: t });
  };
  for (const href of tabHrefs) take(match(href));
  for (const s of screens) { if (out.length >= Math.min(3, max)) break; take(s); }
  return out;
}

// ------------------------------------------------------------------ path tokens

/** One {first:<listPath>|<hrefRegex>} token: open listPath, take the first link matching hrefRegex. */
export type HelpPathToken = { list: string; pattern: string };

/** A help path: plain ("/quotations/new") or literal text mixed with {first:...} tokens. */
export type ParsedHelpPath =
  | { kind: "static"; path: string }
  | { kind: "first"; parts: (string | HelpPathToken)[] };

const TOKEN_OPEN = "{first:";

/**
 * Parse every {first:<listPath>|<hrefRegex>} token in a path, keeping the text around them, e.g.
 * "{first:/purchase-orders|/purchase-orders/\d+}/edit" or "{first:/orders|/orders/\d{1,5}}?tab=lines".
 * The list path ends at the first "|". The regex ends at the brace that closes the token: nested
 * braces (quantifiers like \d{2}) are counted and backslash escapes are skipped.
 * An unterminated token is kept as literal text.
 */
export function parseHelpPath(raw: string): ParsedHelpPath {
  const parts: (string | HelpPathToken)[] = [];
  let lit = "", i = 0, tokens = 0;
  while (i < raw.length) {
    if (!raw.startsWith(TOKEN_OPEN, i)) { lit += raw[i++]; continue; }
    const bar = raw.indexOf("|", i + TOKEN_OPEN.length);
    if (bar < 0) { lit += raw.slice(i); break; }
    let j = bar + 1, depth = 1;
    for (; j < raw.length; j++) {
      const c = raw[j];
      if (c === "\\") { j++; continue; }
      if (c === "{") depth++;
      else if (c === "}" && --depth === 0) break;
    }
    if (depth !== 0) { lit += raw.slice(i); break; }
    if (lit) { parts.push(lit); lit = ""; }
    parts.push({ list: raw.slice(i + TOKEN_OPEN.length, bar).trim(), pattern: raw.slice(bar + 1, j) });
    tokens++;
    i = j + 1;
  }
  if (lit) parts.push(lit);
  return tokens ? { kind: "first", parts } : { kind: "static", path: raw };
}

/**
 * First href (in document order) whose path matches the token regex. The regex is anchored at the
 * start and must cover the whole path; a query string or hash after it is allowed.
 * Mirrored in scripts/capture-help.mjs (which runs it inside the browser page).
 */
export function pickFirstHref(hrefs: string[], pattern: string): string | null {
  let re: RegExp;
  try { re = new RegExp(`^(?:${pattern})(?:[?#].*)?$`); } catch { return null; }
  for (const h of hrefs) {
    if (!h.startsWith("/") || h.startsWith("//")) continue;
    if (re.test(h)) return h;
  }
  return null;
}

/** Build the final path from the hrefs picked for each token, in order (null when any token found nothing). */
export function resolveHelpPath(p: ParsedHelpPath, hrefs: (string | null)[]): string | null {
  if (p.kind === "static") return p.path;
  let out = "", n = 0;
  for (const part of p.parts) {
    if (typeof part === "string") { out += part; continue; }
    const h = hrefs[n++];
    if (!h) return null;
    out += h;
  }
  return out;
}

/** The tokens of a parsed path, in order. */
export const helpPathTokens = (p: ParsedHelpPath): HelpPathToken[] =>
  p.kind === "static" ? [] : p.parts.filter((x): x is HelpPathToken => typeof x !== "string");

// ------------------------------------------------------------------ step timing

export type PlayerSpeed = 1 | 1.5;

/** Millisecond schedule of one step. All marks are relative to the step start, already divided by speed. */
export type StepTiming = {
  /** camera pan/zoom and cross-fade */
  camera: number;
  /** cursor glide [start, end] */
  move: [number, number];
  /** click ripple, typing or pulse [start, end] */
  action: [number, number];
  /** total step length; auto-advance happens here */
  total: number;
};

export const TYPE_MS_PER_CHAR = 90;

/** How long a step plays: travel, then the action, then enough reading time for the caption. */
export function stepTiming(step: Pick<HelpStep, "text" | "action" | "target">, speed: PlayerSpeed = 1): StepTiming {
  const kind = step.action?.kind ?? (step.target ? "look" : "none");
  const moveStart = 350, moveLen = kind === "none" ? 0 : 900;
  const actionLen =
    kind === "click" ? 700
      : kind === "type" ? Math.min(2600, Math.max(700, (step.action as { text: string }).text.length * TYPE_MS_PER_CHAR))
        : kind === "look" ? 1300 : 0;
  const words = step.text.trim().split(/\s+/).filter(Boolean).length;
  const read = Math.min(4200, Math.max(1800, 900 + words * 260));
  const actionStart = moveStart + moveLen;
  const total = actionStart + actionLen + read;
  const k = 1 / speed;
  return {
    camera: Math.round(1100 * k),
    move: [Math.round(moveStart * k), Math.round(actionStart * k)],
    action: [Math.round(actionStart * k), Math.round((actionStart + actionLen) * k)],
    total: Math.round(total * k),
  };
}

/** What the player may do. Reduced motion: nothing moves, no auto-advance, static highlight boxes. */
export function playerBehaviour(reducedMotion: boolean) {
  return reducedMotion
    ? { autoAdvance: false, animateCursor: false, camera: "static" as const, transitions: false, loop: false }
    : { autoAdvance: true, animateCursor: true, camera: "animated" as const, transitions: true, loop: true };
}

/** Index after `i` when a step finishes: next step, or "end" after the last one. */
export function nextStep(i: number, count: number): number | "end" {
  return i + 1 < count ? i + 1 : "end";
}

/** Progress (0..1) of the current step for the story bars. */
export const stepProgress = (elapsed: number, total: number) => (total <= 0 ? 1 : Math.min(1, Math.max(0, elapsed / total)));

/** Smooth ease in and out (cubic). */
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Characters of the typed text visible at `elapsed` ms into the step. */
export function typedChars(text: string, elapsed: number, timing: StepTiming): number {
  const [a, b] = timing.action;
  if (elapsed <= a) return 0;
  if (elapsed >= b || b <= a) return text.length;
  return Math.round(((elapsed - a) / (b - a)) * text.length);
}

// ------------------------------------------------------------------ camera

export type Box = { x: number; y: number; w: number; h: number };
export type Camera = { scale: number; tx: number; ty: number };

/**
 * Ken Burns framing: zoom toward the target so small buttons are readable, while the image always
 * covers the frame. Returns scale and translate (in image pixels) for `transform-origin: 0 0`.
 */
export function cameraFor(box: Box | null, w: number, h: number, maxZoom = 1.6): Camera {
  if (!box || w <= 0 || h <= 0) return { scale: 1, tx: 0, ty: 0 };
  const want = Math.min((w * 0.42) / Math.max(box.w, 1), (h * 0.42) / Math.max(box.h, 1));
  const scale = Math.max(1, Math.min(maxZoom, want));
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    scale,
    tx: clamp(w / 2 - scale * cx, w - scale * w, 0),
    ty: clamp(h / 2 - scale * cy, h - scale * h, 0),
  };
}

/** Where an image point lands in the frame after the camera, as a fraction (0..1) of the frame. */
export function projectPoint(x: number, y: number, cam: Camera, w: number, h: number) {
  return { x: (cam.tx + cam.scale * x) / w, y: (cam.ty + cam.scale * y) / h };
}

// ------------------------------------------------------------------ illustrated fallback

/** Virtual canvas of the illustrated fallback, same shape as the captures. */
export const WIRE_W = 1280, WIRE_H = 800;

export type WireKind = "list" | "form" | "detail" | "dashboard";

/** Guess the screen layout from its route: "/x/new" is a form, "/x/[id]" a detail, "/" the dashboard. */
export function wireKind(route: string): WireKind {
  const r = route.split("?")[0].replace(/\/+$/, "");
  if (r === "" || r === "/") return "dashboard";
  if (/\/(new|edit|import)$/.test(r) || /boq-import$/.test(r)) return "form";
  if (/\[[^\]]+\]$/.test(r) || /\/\d+$/.test(r)) return "detail";
  return "list";
}

export const WIRE_SLOTS = {
  menu: { x: 24, y: 120, w: 172, h: 260 },
  search: { x: 260, y: 224, w: 420, h: 44 },
  filter: { x: 696, y: 224, w: 170, h: 44 },
  primary: { x: 1060, y: 104, w: 180, h: 44 },
  secondary: { x: 900, y: 104, w: 144, h: 44 },
  tabs: { x: 260, y: 168, w: 520, h: 40 },
  row: { x: 260, y: 296, w: 980, h: 52 },
  status: { x: 1000, y: 308, w: 110, h: 28 },
  rowMenu: { x: 1180, y: 306, w: 40, h: 32 },
  save: { x: 1060, y: 712, w: 180, h: 48 },
  summary: { x: 900, y: 224, w: 340, h: 210 },
  topHelp: { x: 1178, y: 14, w: 40, h: 40 },
  topSearch: { x: 820, y: 14, w: 300, h: 40 },
  bell: { x: 1226, y: 14, w: 40, h: 40 },
  title: { x: 260, y: 100, w: 380, h: 40 },
} satisfies Record<string, Box>;

export const formField = (i: number): Box => ({ x: i % 2 ? 760 : 260, y: 232 + Math.floor(i / 2) * 96, w: 460, h: 48 });
export const tile = (i: number): Box => ({ x: 260 + (i % 4) * 248, y: 168, w: 232, h: 110 });

/**
 * Where a step's target sits on the illustrated screen, guessed from its data-help name
 * ("quote-new" is the primary button, "quotes-search" the search box, and so on).
 * Unknown names spread over the content area by step index so the cursor still travels.
 */
export function wireSlot(target: string | null, index: number, kind: WireKind): Box | null {
  if (!target) return null;
  const t = target.toLowerCase();
  const has = (...w: string[]) => w.some((x) => new RegExp(`(^|[-_])${x}([-_]|$)`).test(t));
  if (has("help")) return WIRE_SLOTS.topHelp;
  if (has("alerts", "bell")) return WIRE_SLOTS.bell;
  if (has("topbar", "palette") && has("search")) return WIRE_SLOTS.topSearch;
  if (has("sidebar", "nav", "menu-button")) return WIRE_SLOTS.menu;
  if (has("save", "submit", "create", "send", "confirm", "approve", "finish", "upload", "post")) return kind === "form" ? WIRE_SLOTS.save : WIRE_SLOTS.primary;
  if (has("new", "add", "record", "import", "primary")) return kind === "form" ? formField(index) : WIRE_SLOTS.primary;
  if (has("search", "q", "find")) return WIRE_SLOTS.search;
  if (has("filter", "filters", "pills", "status-filter", "sort", "period", "date", "month")) return WIRE_SLOTS.filter;
  if (has("tab", "tabs")) return WIRE_SLOTS.tabs;
  if (has("print", "pdf", "download", "export", "edit", "share", "email", "more", "actions")) return WIRE_SLOTS.secondary;
  if (has("status", "pill", "badge")) return WIRE_SLOTS.status;
  if (has("row", "list", "table", "first", "item", "card", "results")) return WIRE_SLOTS.row;
  if (has("total", "totals", "summary", "margin", "outstanding", "balance", "kpi")) return kind === "dashboard" ? tile(index) : WIRE_SLOTS.summary;
  if (kind === "form") return formField(index);
  if (kind === "dashboard") return tile(index);
  const spread: Box[] = [WIRE_SLOTS.row, WIRE_SLOTS.summary, WIRE_SLOTS.tabs, WIRE_SLOTS.secondary, WIRE_SLOTS.search];
  return spread[index % spread.length];
}

/** Short label for the highlighted wireframe element: "Click New quotation" gives "New quotation". */
export function actionLabel(text: string): string | null {
  const quoted = /["“']([^"”']{2,28})["”']/.exec(text);
  if (quoted) return quoted[1];
  const m = /^(?:click|tap|press|open|choose|pick|select|use|press on|tick)\s+(?:the\s+|on\s+)?(.+?)(?:\s+(?:button|tab|link|box|menu|field)\b|[.,:;!]|\s+(?:to|and|then|for|so)\s|$)/i.exec(text.trim());
  if (!m) return null;
  const words = m[1].split(/\s+/).slice(0, 3).join(" ");
  return words.length > 26 ? words.slice(0, 26) : words;
}

// ------------------------------------------------------------------ "?" pulse

/** Per screen route: visits counted while help was never opened, and whether it has been opened. */
export type HelpSeenState = Record<string, { v: number; o?: 1 }>;
export const PULSE_VISITS = 3;

export function recordVisit(state: HelpSeenState, route: string): HelpSeenState {
  const cur = state[route] ?? { v: 0 };
  if (cur.o) return state;
  return { ...state, [route]: { v: Math.min(cur.v + 1, 99) } };
}

export function recordOpened(state: HelpSeenState, route: string): HelpSeenState {
  return { ...state, [route]: { v: state[route]?.v ?? 0, o: 1 } };
}

/** Pulse on the first 3 visits of a screen that has help the user has not opened yet. */
export function shouldPulse(state: HelpSeenState, route: string, hasHelp: boolean): boolean {
  if (!hasHelp) return false;
  const cur = state[route];
  if (!cur) return true;
  return !cur.o && cur.v <= PULSE_VISITS;
}

export function parseSeen(raw: string | null): HelpSeenState {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: HelpSeenState = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (x && typeof x === "object" && typeof (x as { v?: unknown }).v === "number") out[k] = { v: (x as { v: number }).v, ...((x as { o?: unknown }).o ? { o: 1 as const } : {}) };
    }
    return out;
  } catch { return {}; }
}

/** True while the user is typing somewhere, so single-key shortcuts like "?" must not fire. */
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean; getAttribute?: (n: string) => string | null } | null): boolean {
  if (!el) return false;
  const tag = (el.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable) return true;
  const role = el.getAttribute?.("role");
  return role === "textbox" || role === "combobox" || role === "searchbox";
}

/** Routes with no [param] can be linked to directly from the help centre. */
export const isStaticRoute = (route: string) => !route.includes("[");
