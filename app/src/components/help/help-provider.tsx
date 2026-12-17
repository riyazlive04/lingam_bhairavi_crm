"use client";
/**
 * HelpProvider: owns the contextual help state for the app shell. It lazy-loads the help content
 * (a separate chunk), works out the current screen's help, counts visits for the "?" pulse,
 * listens for the "?" shortcut, and mounts the help panel and live tour only when needed (both
 * are code split). Consumers: HelpButton (top bar), CommandPalette (help search), HelpPanel.
 * Maintainer: Sirah Digital.
 */
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Role } from "@/lib/constants";
import type { HelpScreen, HelpTopic } from "@/content/help/types";
import { localizeScreen } from "@/content/help/i18n";
import { useHelpLang, useHelpTranslations } from "./lang";
import { isTypingTarget, parseSeen, recordOpened, recordVisit, shouldPulse, type HelpSeenState } from "./logic";

const HelpPanel = dynamic(() => import("./help-panel").then((m) => m.HelpPanel), { ssr: false });
const LiveTour = dynamic(() => import("./live-tour").then((m) => m.LiveTour), { ssr: false });

export type HelpData = { screens: HelpScreen[]; match: (path: string) => HelpScreen | null };

export type HelpContextValue = {
  role: Role;
  /** Help content, null until the help chunk has loaded. */
  data: HelpData | null;
  /** Load the help chunk now (it also loads by itself shortly after the page settles). */
  load: () => Promise<HelpData>;
  /** Help for the current pathname in the chosen help language (null when none, or not loaded yet). */
  screen: HelpScreen | null;
  /** Show the attention dot on the "?" button. */
  pulse: boolean;
  panelOpen: boolean;
  /** Open the panel; `watch` expands and plays that topic. */
  openPanel: (opts?: { watch?: string }) => void;
  closePanel: () => void;
  tour: HelpTopic | null;
  startTour: (topic: HelpTopic) => void;
  stopTour: () => void;
};

const HelpContext = createContext<HelpContextValue | null>(null);

/** Null outside the app shell (for example on the login page). */
export const useHelp = () => useContext(HelpContext);

const SEEN_KEY = "lbe-help-seen";
let dataPromise: Promise<HelpData> | null = null;
function loadHelpData(): Promise<HelpData> {
  dataPromise ??= import("@/content/help").then((m) => ({ screens: m.HELP_SCREENS, match: m.helpForPath }));
  return dataPromise;
}

export function HelpProvider({ role, children }: { role: Role; children: ReactNode }) {
  const path = usePathname() || "/";
  const [data, setData] = useState<HelpData | null>(null);
  const [seen, setSeen] = useState<HelpSeenState>({});
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelMounted, setPanelMounted] = useState(false);
  const [watch, setWatch] = useState<string | undefined>();
  const [tour, setTour] = useState<HelpTopic | null>(null);

  const load = useCallback(() => loadHelpData().then((d) => { setData(d); return d; }), []);

  // Load help content once the page is idle, so first paint never waits for it.
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => { void load(); }, { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => { void load(); }, 800);
    return () => window.clearTimeout(id);
  }, [load]);

  useEffect(() => {
    try { setSeen(parseSeen(localStorage.getItem(SEEN_KEY))); } catch { /* storage blocked */ }
  }, []);

  const [lang] = useHelpLang();
  const tr = useHelpTranslations(lang);
  const screen = useMemo(() => {
    const s = data ? data.match(path) : null;
    return s ? localizeScreen(s, tr) : null;
  }, [data, path, tr]);
  const route = screen?.route ?? null;
  const hasHelp = !!screen && screen.topics.length > 0;

  const save = (next: HelpSeenState) => {
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  };

  // Count a visit each time a screen with help is opened (until its help has been opened once).
  useEffect(() => {
    if (!route || !hasHelp) return;
    setSeen((s) => save(recordVisit(s, route)));
  }, [route, hasHelp, path]);

  // A new page closes the panel and ends a tour (its targets are gone).
  useEffect(() => { setPanelOpen(false); setTour(null); }, [path]);

  const openPanel = useCallback((opts?: { watch?: string }) => {
    void load();
    setWatch(opts?.watch);
    setPanelMounted(true);
    setPanelOpen(true);
  }, [load]);
  const closePanel = useCallback(() => setPanelOpen(false), []);

  // Mark this screen's help as opened (stops the pulse).
  useEffect(() => {
    if (panelOpen && route) setSeen((s) => (s[route]?.o ? s : save(recordOpened(s, route))));
  }, [panelOpen, route]);

  const openRef = useRef(panelOpen);
  openRef.current = panelOpen;

  const startTour = useCallback((t: HelpTopic) => { setPanelOpen(false); setTour(t); }, []);
  const stopTour = useCallback(() => setTour(null), []);

  // "?" opens help for this screen (not while typing, not with Ctrl/Cmd/Alt).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (isTypingTarget(e.target as HTMLElement | null) || isTypingTarget(document.activeElement as HTMLElement | null)) return;
      e.preventDefault();
      if (openRef.current) closePanel(); else openPanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPanel, closePanel]);

  const pulse = !!route && shouldPulse(seen, route, hasHelp);

  const value = useMemo<HelpContextValue>(() => ({
    role, data, load, screen, pulse, panelOpen, openPanel, closePanel, tour, startTour, stopTour,
  }), [role, data, load, screen, pulse, panelOpen, openPanel, closePanel, tour, startTour, stopTour]);

  return (
    <HelpContext.Provider value={value}>
      {children}
      <div className="help-root">
        {panelMounted && (
          <HelpPanel
            open={panelOpen}
            onClose={closePanel}
            role={role}
            path={path}
            screen={screen}
            loaded={!!data}
            watch={watch}
            onStartTour={startTour}
          />
        )}
        {tour && <LiveTour key={tour.id} topic={tour} onExit={stopTour} onBackToHelp={() => { setTour(null); openPanel(); }} />}
      </div>
    </HelpContext.Provider>
  );
}
