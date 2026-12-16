"use client";
/**
 * Unsaved changes guard (v6). Maintainer: Sirah Digital.
 *
 * Once a person types or picks something in a form (invoice, site survey, payment, quotation, any form that saves),
 * leaving the page asks first: "Leave and lose the changes, or stay and keep editing?". Covers:
 *   - the browser back arrow (a guard history entry is added while the form has changes)
 *   - links and menu items inside the CRM
 *   - closing the tab, reloading, typing another address (the browser's own "Leave site?" box)
 * Saving the form clears the guard. Search and filter forms (method="get" or role="search") are never guarded;
 * a form can opt out with data-no-guard.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const MESSAGE = "You have changes that are not saved.\n\nPress OK to leave this page and lose them, or Cancel to stay and keep editing.";

function guardedForm(el: EventTarget | null): HTMLFormElement | null {
  if (!(el instanceof HTMLElement)) return null;
  if (el instanceof HTMLInputElement && el.type === "hidden") return null;
  if (el.closest("[data-no-guard]")) return null;
  const form = el.closest("form");
  if (!form) return null;
  if ((form.getAttribute("method") ?? "").toLowerCase() === "get" || form.getAttribute("role") === "search") return null;
  return form;
}

export function UnsavedChangesGuard() {
  const pathname = usePathname();
  const dirty = useRef(false);
  const guardPushed = useRef(false);

  // a new page starts clean
  useEffect(() => { dirty.current = false; guardPushed.current = false; }, [pathname]);

  useEffect(() => {
    const markDirty = (e: Event) => {
      if (!e.isTrusted || !guardedForm(e.target)) return;
      dirty.current = true;
      if (!guardPushed.current) {
        // an extra history entry at the same address: the back arrow lands here first, so we can ask
        window.history.pushState({ ...(window.history.state ?? {}), lbeGuard: true }, "", window.location.href);
        guardPushed.current = true;
      }
    };
    // saving (any form that is not a search) clears the guard
    const onSubmit = (e: Event) => {
      const f = e.target instanceof HTMLFormElement ? e.target : null;
      if (f && (f.getAttribute("method") ?? "").toLowerCase() !== "get") dirty.current = false;
    };
    const onPopState = () => {
      if (!guardPushed.current) return;
      // saved in the meantime: finish the back step the person asked for
      if (!dirty.current) { guardPushed.current = false; window.history.back(); return; }
      if (window.confirm(MESSAGE)) {
        dirty.current = false;
        guardPushed.current = false;
        window.history.back(); // past the guard entry, to where the person was going
      } else {
        window.history.pushState({ ...(window.history.state ?? {}), lbeGuard: true }, "", window.location.href);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!dirty.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href") ?? "";
      if (href.startsWith("#") || href.startsWith("tel:") || href.startsWith("mailto:")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin === window.location.origin && url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (window.confirm(MESSAGE)) { dirty.current = false; return; }
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    document.addEventListener("input", markDirty, true);
    document.addEventListener("change", markDirty, true);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("input", markDirty, true);
      document.removeEventListener("change", markDirty, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  return null;
}
