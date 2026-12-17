/**
 * Help language: English (the source in screens/*.ts) or Tamil (translations in ta/*.ts).
 * Translations are keyed by screen route and topic id and only replace text: ids, targets, paths,
 * roles and typed sample text stay the same, so captures and live tours keep working. Any text
 * without a translation falls back to English. Maintainer: Sirah Digital.
 */
import type { HelpScreen, HelpTopic } from "./types";

export type HelpLang = "en" | "ta";
export const HELP_LANGS: { id: HelpLang; label: string; lang: string }[] = [
  { id: "en", label: "English", lang: "en" },
  { id: "ta", label: "தமிழ்", lang: "ta" },
];
/** localStorage key and cookie name (the cookie lets the server render the guide in the same language). */
export const HELP_LANG_KEY = "lbe-help-lang";
export const isHelpLang = (v: unknown): v is HelpLang => v === "en" || v === "ta";

export type HelpScreenText = { title?: string; intro?: string };
export type HelpTopicText = { title?: string; summary?: string; steps?: (string | null | undefined)[]; tips?: string[] };
export type HelpTranslations = { screens: Record<string, HelpScreenText>; topics: Record<string, HelpTopicText> };

export function mergeTranslations(parts: HelpTranslations[]): HelpTranslations {
  const out: HelpTranslations = { screens: {}, topics: {} };
  for (const p of parts) {
    Object.assign(out.screens, p.screens);
    Object.assign(out.topics, p.topics);
  }
  return out;
}

const pick = (t: string | null | undefined, en: string) => (t && t.trim() ? t : en);

export function localizeTopic(topic: HelpTopic, tr: HelpTranslations | null): HelpTopic {
  const t = tr?.topics[topic.id];
  if (!t) return topic;
  return {
    ...topic,
    title: pick(t.title, topic.title),
    summary: pick(t.summary, topic.summary),
    steps: topic.steps.map((s, i) => ({ ...s, text: pick(t.steps?.[i], s.text) })),
    // Tips are replaced only as a full set, so a half-translated list never mixes languages.
    tips: topic.tips && t.tips?.length === topic.tips.length ? topic.tips.map((en, i) => pick(t.tips?.[i], en)) : topic.tips,
  };
}

export function localizeScreen(screen: HelpScreen, tr: HelpTranslations | null): HelpScreen {
  if (!tr) return screen;
  const s = tr.screens[screen.route];
  return {
    ...screen,
    title: pick(s?.title, screen.title),
    intro: pick(s?.intro, screen.intro),
    topics: screen.topics.map((t) => localizeTopic(t, tr)),
  };
}

export const localizeScreens = (screens: HelpScreen[], tr: HelpTranslations | null): HelpScreen[] =>
  tr ? screens.map((s) => localizeScreen(s, tr)) : screens;
