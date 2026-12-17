"use client";
/**
 * Help language choice (English / Tamil), remembered per browser in localStorage plus a cookie of
 * the same name so the server renders the full guide on /help in the chosen language. Default
 * English. The app itself stays in English; only help text changes.
 * - useHelpLang(): [lang, setLang], shared by every component on the page
 * - useHelpTranslations(lang): the Tamil help text (loaded on demand), null for English
 * - HelpLangToggle: the English / தமிழ் switch shown on /help and in the help panel
 * Maintainer: Sirah Digital.
 */
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import { Languages } from "lucide-react";
import { HELP_LANGS, HELP_LANG_KEY, isHelpLang, type HelpLang, type HelpTranslations } from "@/content/help/i18n";

const EVENT = "lbe-help-lang-change";

function read(): HelpLang {
  try {
    const v = localStorage.getItem(HELP_LANG_KEY);
    if (isHelpLang(v)) return v;
  } catch { /* storage blocked */ }
  const c = typeof document !== "undefined" ? new RegExp(`(?:^|; )${HELP_LANG_KEY}=(en|ta)`).exec(document.cookie) : null;
  return c ? (c[1] as HelpLang) : "en";
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}

export function setHelpLang(lang: HelpLang) {
  try { localStorage.setItem(HELP_LANG_KEY, lang); } catch { /* ignore */ }
  document.cookie = `${HELP_LANG_KEY}=${lang}; path=/; max-age=${60 * 60 * 24 * 365 * 2}; samesite=lax`;
  window.dispatchEvent(new Event(EVENT));
}

/** The server snapshot is the cookie value the page was rendered with (English when unknown). */
export function useHelpLang(serverLang: HelpLang = "en"): [HelpLang, (l: HelpLang) => void] {
  const lang = useSyncExternalStore(subscribe, read, () => serverLang);
  return [lang, setHelpLang];
}

let taPromise: Promise<HelpTranslations> | null = null;
const loadTa = () => (taPromise ??= import("@/content/help/ta").then((m) => m.HELP_TA));

export function useHelpTranslations(lang: HelpLang): HelpTranslations | null {
  const [ta, setTa] = useState<HelpTranslations | null>(null);
  useEffect(() => {
    if (lang !== "ta" || ta) return;
    let live = true;
    void loadTa().then((t) => { if (live) setTa(t); });
    return () => { live = false; };
  }, [lang, ta]);
  return lang === "ta" ? ta : null;
}

export function HelpLangToggle({ serverLang, refresh, className }: {
  serverLang?: HelpLang;
  /** Re-render server content (the full guide on /help) after a change. */
  refresh?: boolean;
  className?: string;
}) {
  const [lang, setLang] = useHelpLang(serverLang);
  const router = useRouter();
  return (
    <div role="group" aria-label="Help language" data-help="help-lang"
      className={clsx("inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 p-1 text-[13px]", className)}>
      <Languages className="ml-1.5 icon-sm text-ink-faint" aria-hidden />
      {HELP_LANGS.map((l) => (
        <button key={l.id} type="button" lang={l.lang} aria-pressed={lang === l.id}
          onClick={() => {
            if (l.id === lang) return;
            setLang(l.id);
            if (refresh) router.refresh();
          }}
          className={clsx("h-9 min-w-11 rounded-full px-3 font-semibold transition-colors",
            lang === l.id ? "bg-brand-600 text-white shadow-sm" : "text-ink-soft hover:bg-muted hover:text-ink")}>
          {l.label}
        </button>
      ))}
    </div>
  );
}
